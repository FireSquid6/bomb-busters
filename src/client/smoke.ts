// Run against an isolated Chromium launched through adm with remote debugging enabled.
import { writeFile } from "node:fs/promises";

class CDP {
  private next = 0;
  private pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void }>();
  readonly errors: string[] = [];
  acceptNextDialog = false;
  constructor(private socket: WebSocket) {
    socket.onmessage = event => {
      const message = JSON.parse(String(event.data));
      if (message.method === "Runtime.exceptionThrown") this.errors.push(JSON.stringify(message.params));
      if (message.method === "Page.javascriptDialogOpening" && this.acceptNextDialog) {
        this.acceptNextDialog = false;
        void this.send("Page.handleJavaScriptDialog",{accept:true});
      }
      if (!message.id) return;
      const pending = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) pending?.reject(new Error(JSON.stringify(message.error)));
      else pending?.resolve(message.result);
    };
  }
  static async open(url: string): Promise<CDP> {
    const socket = new WebSocket(url);
    await new Promise<void>((resolve,reject) => { socket.onopen = () => resolve(); socket.onerror = () => reject(new Error("CDP connection failed")); });
    return new CDP(socket);
  }
  send(method: string,params: Record<string,unknown> = {}): Promise<any> {
    const id = ++this.next;
    return new Promise((resolve,reject) => { this.pending.set(id,{resolve,reject}); this.socket.send(JSON.stringify({id,method,params})); });
  }
  async evaluate(expression: string): Promise<any> {
    const result = await this.send("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  async wait(expression: string): Promise<void> {
    await this.evaluate(`new Promise(resolve => { const check = () => { if (${expression}) { observer.disconnect(); resolve(true); } }; const observer = new MutationObserver(check); observer.observe(document,{subtree:true,childList:true,attributes:true}); check(); })`);
  }
  async click(selector: string,touch = false): Promise<void> {
    await this.wait(`document.querySelector(${JSON.stringify(selector)}) && !document.querySelector(${JSON.stringify(selector)}).disabled`);
    const point = await this.evaluate(`(() => { const element=document.querySelector(${JSON.stringify(selector)}); element.scrollIntoView({block:element.closest('.teammates')?'start':'nearest'}); const rect=element.getBoundingClientRect(); const x=rect.x+rect.width/2,y=rect.y+rect.height/2; if(!element.contains(document.elementFromPoint(x,y))) throw Error('Control is occluded: '+${JSON.stringify(selector)}); return {x,y}; })()`);
    if (touch) {
      await this.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});
      await this.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    } else {
      await this.send("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...point});
      await this.send("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...point});
    }
  }
  async screenshot(path: string): Promise<void> {
    const result = await this.send("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});
    await writeFile(path,Buffer.from(result.data,"base64"));
  }
  close(): void { this.socket.close(); }
}
function assert(value: unknown,message: string): asserts value { if (!value) throw new Error(message); }

// All writes use browser input. Read-only snapshots verify identity and redaction.
export async function smoke(endpoint = "http://127.0.0.1:19338", origin = "http://127.0.0.1:3137"): Promise<void> {
  const version = await (await fetch(`${endpoint}/json/version`)).json() as {webSocketDebuggerUrl:string};
  const browser = await CDP.open(version.webSocketDebuggerUrl);
  const clients: CDP[] = [];
  const contexts: string[] = [];
  let privacyChecks = 0;
  const snapshot = (client: CDP) => client.evaluate("fetch('/api/session').then(response=>response.json()).then(value=>value.room)");
  async function privateFaces(): Promise<void> {
    for (const client of clients) {
      const room = await snapshot(client);
      assert(room.game.stands.filter((stand: any) => stand.ownerId !== room.seatId).every((stand: any) => stand.wires.every((wire: any) => wire.status !== "uncut" || (!Object.hasOwn(wire,"face") && !Object.hasOwn(wire,"sortKey") && !Object.hasOwn(wire,"color")))),"Teammate face transmitted in HTTP projection");
      assert(await client.evaluate("Array.from(document.querySelectorAll('.teammates .wire.uncut')).every(wire => wire.querySelector('img').src.endsWith('wire-back.svg') && !wire.getAttribute('aria-label').includes('Known') && wire.querySelector('.wire-value').textContent === '?')"),"Teammate face leaked in DOM/artwork");
      privacyChecks++;
    }
  }
  async function keyboardSelect(client: CDP, selector: string, value: string): Promise<void> {
    await client.click(selector,true);
    await client.send("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape"});
    await client.send("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape"});
    await client.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
    await client.send("Input.dispatchKeyEvent",{type:"keyDown",key:"Home",code:"Home",windowsVirtualKeyCode:36});
    await client.send("Input.dispatchKeyEvent",{type:"keyUp",key:"Home",code:"Home",windowsVirtualKeyCode:36});
    for (let index = 1; index < Number(value); index++) {
      await client.send("Input.dispatchKeyEvent",{type:"keyDown",key:"ArrowDown",code:"ArrowDown",windowsVirtualKeyCode:40});
      await client.send("Input.dispatchKeyEvent",{type:"keyUp",key:"ArrowDown",code:"ArrowDown",windowsVirtualKeyCode:40});
    }
    assert(await client.evaluate(`document.querySelector(${JSON.stringify(selector)}).value === ${JSON.stringify(value)}`),"Keyboard declaration did not update");
  }
  try {
    for (const name of ["Desktop Ada","Portrait Bee"]) {
      const {browserContextId} = await browser.send("Target.createBrowserContext"); contexts.push(browserContextId);
      const {targetId} = await browser.send("Target.createTarget",{url:origin,browserContextId});
      const targets = await (await fetch(`${endpoint}/json/list`)).json() as {id:string;webSocketDebuggerUrl:string}[];
      const client = await CDP.open(targets.find(target => target.id === targetId)!.webSocketDebuggerUrl); clients.push(client);
      await client.send("Runtime.enable"); await client.send("Page.enable"); await client.send("Page.bringToFront");
      const portrait = name.startsWith("Portrait");
      await client.send("Emulation.setDeviceMetricsOverride",{width:portrait ? 390 : 1280,height:portrait ? 844 : 720,deviceScaleFactor:1,mobile:portrait});
      await client.send("Emulation.setTouchEmulationEnabled",{enabled:portrait});
      await client.wait("document.querySelector('#name') && !document.querySelector('#name').disabled && document.querySelector('.connection')?.textContent.includes('Choose a display name')");
      await client.evaluate("document.querySelector('#name').focus()");
      await client.send("Input.insertText",{text:name});
      await client.send("Input.dispatchKeyEvent",{type:"keyDown",key:"Enter",code:"Enter",windowsVirtualKeyCode:13,text:"\r"});
      await client.send("Input.dispatchKeyEvent",{type:"keyUp",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});
      await client.wait("document.querySelector('#create') && !document.querySelector('#create').disabled");
    }
    const [host,guest] = clients;
    await host.click("#create"); await host.wait("document.querySelector('#start')");
    const roomId = (await snapshot(host)).id;
    await guest.click("#refresh",true); await guest.click(`[data-join="${roomId}"]`,true);
    await host.wait("document.querySelector('#start') && !document.querySelector('#start').disabled");
    await host.screenshot("/tmp/bb-g4-lobby.png");
    await host.click("#start");
    for (let count = 0;count < 2;count++) {
      await Promise.all(clients.map(client => client.wait(`document.querySelector('.own-zone') && Number(document.querySelector('[data-game-revision]')?.dataset.gameRevision) >= ${count}`)));
      let active: CDP | undefined;
      for (const client of clients) if (await client.evaluate("!!document.querySelector('#command')")) active = client;
      assert(active,"Missing initial clue input");
      await active.click('.own-zone [data-wire]:not(:disabled)',true);
      await active.click('#command button:not([type="button"])',true);
      await active.wait("!document.querySelector('#command') || !!document.querySelector('#mode')");
    }
    await Promise.all(clients.map(client => client.wait("!!document.querySelector('#mode')")));
    await privateFaces();
    await host.screenshot("/tmp/bb-g4-desktop.png");
    await guest.screenshot("/tmp/bb-g4-portrait.png");
    await guest.click('[data-hand-direction="1"]',true);
    assert(await guest.evaluate("document.querySelector('.private-stands').scrollLeft > 0"),"Tap arrow did not expose second own stand");
    await guest.click('[data-hand-direction="-1"]',true);
    assert(await guest.evaluate("document.documentElement.scrollWidth <= innerWidth"),"Portrait horizontal overflow");
    const initial = await snapshot(host);
    // Both initial clues are public. Declare a different owned number to reach skull without reading hidden faces.
    for (let failures = 1; failures <= 2; failures++) {
      let actor: CDP | undefined;
      for (const client of clients) if (await client.evaluate("document.querySelector('#command strong')?.textContent.startsWith('Your turn')")) actor = client;
      assert(actor,"Missing active turn");
      const room = await snapshot(actor);
      const target = room.game.stands.filter((stand: any) => stand.ownerId !== room.seatId).flatMap((stand: any) => stand.wires).find((wire: any) => wire.info !== null);
      assert(target,"Seed fixture lacks a public clue");
      const own = room.game.stands.filter((stand: any) => stand.ownerId === room.seatId).flatMap((stand: any) => stand.wires).find((wire: any) => wire.face.color === "blue" && wire.face.sortKey / 10 !== target.info);
      assert(own,"Seed fixture lacks an owned mismatch");
      await keyboardSelect(actor,"#key",String(own.face.sortKey / 10));
      await actor.click(`.teammates [data-wire="${target.id}"]`,true);
      await actor.click('#command button:not([type="button"])',true);
      await Promise.all(clients.map(client => client.wait(`document.querySelector('.public-board')?.textContent.includes('${failures}/2 failures')`)));
      await privateFaces();
    }
    await Promise.all(clients.map(client => client.wait("!!document.querySelector('.result.lost')")));
    const ended = await snapshot(host);
    assert(ended.game.outcome === "skull" && ended.game.history.filter((entry: any) => entry.event === "dual").length === 2 && ended.game.history.filter((entry: any) => entry.event === "failed").length === 2,"Unexpected terminal state/history");
    await guest.evaluate("document.querySelector('.result').scrollIntoView({block:'start'})");
    await guest.screenshot("/tmp/bb-g4-result.png");
    await host.click("#retry");
    await Promise.all(clients.map(client => client.wait("document.querySelector('.table-header')?.textContent.includes('Attempt 2')")));
    const retried = await snapshot(host);
    assert(retried.attempt === initial.attempt + 1 && retried.game.captainId !== initial.game.captainId,"Retry did not rotate Captain/new attempt");
    assert(retried.game.phase === "initialClues" && retried.game.history.length === 0 && retried.game.failures === 0 && retried.game.stands.every((stand: any) => stand.wires.every((wire: any) => wire.status === "uncut" && wire.info === null)),"Retry did not clear attempt state");
    await privateFaces();
    const identity = (room: any) => JSON.stringify({id:room.id,seat:room.seatId,attempt:room.attempt,captain:room.game.captainId,revision:room.game.revision});
    const before = identity(await snapshot(guest));
    await guest.send("Page.navigate",{url:"about:blank"});
    await host.wait("document.querySelector('.roster')?.textContent.includes('offline — seat reserved')");
    await guest.send("Page.navigate",{url:origin});
    await guest.wait("document.querySelector('.own-zone') && document.querySelector('.connection')?.textContent.includes('Live')");
    assert(identity(await snapshot(guest)) === before,"Disconnect/reconnect lost seat or changed gameplay");
    await host.send("Page.reload");
    await host.wait("document.querySelector('.own-zone') && document.querySelector('.connection')?.textContent.includes('Live')");
    assert(identity(await snapshot(host)) === identity(retried),"Reload lost host seat or changed gameplay");
    await privateFaces();
    // Accept the real browser reset confirmation rather than replacing window.confirm.
    host.acceptNextDialog = true;
    await host.click("#reset");
    await Promise.all(clients.map(client => client.wait("!!document.querySelector('#mission')")));
    const lobby = await snapshot(host);
    assert(lobby.game === null && lobby.attempt === 2 && lobby.seats.length === 2,"Reset did not preserve lobby seats");
    await host.click("#start");
    await Promise.all(clients.map(client => client.wait("document.querySelector('.table-header')?.textContent.includes('Attempt 3')")));
    const restarted = await snapshot(host);
    assert(restarted.game.captainId === initial.game.captainId && restarted.game.phase === "initialClues" && restarted.game.history.length === 0,"Reset/start did not rotate Captain and clear state");
    await privateFaces();
    await guest.screenshot("/tmp/bb-g4-reconnected.png");
    assert(clients.every(client => client.errors.length === 0),"Browser exception: "+clients.flatMap(client => client.errors).join("\n"));
    console.log(`PASS: 2 separate browser contexts; desktop 1280×720 + portrait 390×844; keyboard registration/declaration; create/list/join/start; 2 clues; 2 touch Dual misses → skull result; retry/Captain rotation/clean attempt 2; disconnect/reconnect + reload identity; confirmed reset/start/Captain rotation/clean attempt 3; ${privacyChecks} per-seat HTTP+DOM privacy checks; portrait stand arrows/no horizontal overflow; 0 JS exceptions. Screenshots /tmp/bb-g4-{lobby,desktop,portrait,result,reconnected}.png`);
  } finally {
    for (const client of clients) client.close();
    for (const browserContextId of contexts) await browser.send("Target.disposeBrowserContext",{browserContextId});
    browser.close();
  }
}
if (import.meta.main) await smoke(Bun.argv[2],Bun.argv[3]);
