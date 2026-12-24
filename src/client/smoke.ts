// Run against an isolated Chromium launched through adm with remote debugging enabled.
import { writeFile } from "node:fs/promises";

class CDP {
  private next = 0;
  private pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void }>();
  readonly errors: string[] = [];
  constructor(private socket: WebSocket) {
    socket.onmessage = event => {
      const message = JSON.parse(String(event.data));
      if (message.method === "Runtime.exceptionThrown") this.errors.push(JSON.stringify(message.params));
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

export async function smoke(endpoint = "http://127.0.0.1:19338", origin = "http://127.0.0.1:3137"): Promise<void> {
  const version = await (await fetch(`${endpoint}/json/version`)).json() as {webSocketDebuggerUrl:string};
  const browser = await CDP.open(version.webSocketDebuggerUrl);
  const clients: CDP[] = [];
  const contexts: string[] = [];
  try {
    for (const name of ["Desktop Ada","Portrait Bee"]) {
      const {browserContextId} = await browser.send("Target.createBrowserContext"); contexts.push(browserContextId);
      const {targetId} = await browser.send("Target.createTarget",{url:origin,browserContextId});
      const targets = await (await fetch(`${endpoint}/json/list`)).json() as {id:string;webSocketDebuggerUrl:string}[];
      const target = targets.find(target => target.id === targetId)!;
      const client = await CDP.open(target.webSocketDebuggerUrl); clients.push(client);
      await client.send("Runtime.enable"); await client.send("Page.enable"); await client.send("Page.bringToFront");
      await client.send("Emulation.setDeviceMetricsOverride",{width:1280,height:720,deviceScaleFactor:1,mobile:false});
      await client.wait("document.querySelector('#name') && !document.querySelector('#name').disabled && document.querySelector('.connection')?.textContent.includes('Choose a display name')");
      await client.evaluate("document.querySelector('#name').focus()");
      await client.send("Input.insertText",{text:name});
      // Submit through the keyboard, not a synthetic form event.
      await client.send("Input.dispatchKeyEvent",{type:"keyDown",key:"Enter",code:"Enter",windowsVirtualKeyCode:13,text:"\r"});
      await client.send("Input.dispatchKeyEvent",{type:"keyUp",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});
      await client.wait("document.querySelector('#create') && !document.querySelector('#create').disabled");
    }
    const [host,guest] = clients;
    await host.click("#create"); await host.wait("document.querySelector('#start')");
    const roomId = await host.evaluate("fetch('/api/session').then(response=>response.json()).then(value=>value.room.id)");
    await guest.click("#refresh"); await guest.click(`[data-join="${roomId}"]`);
    await host.wait("document.querySelector('#start') && !document.querySelector('#start').disabled");
    await host.screenshot("/tmp/bb-g3-lobby.png");
    await host.click("#start");
    for (let count = 0;count < 2;count++) {
      await Promise.all(clients.map(client => client.wait(`document.querySelector('.own-zone') && Number(document.querySelector('[data-game-revision]')?.dataset.gameRevision) >= ${count}`)));
      let active: CDP | undefined;
      for (const client of clients) if (await client.evaluate("!!document.querySelector('#command')")) active = client;
      assert(active,"Missing initial clue input");
      await active.click('.own-zone [data-wire]:not(:disabled)');
      await active.click('#command button:not([type="button"])');
      await active.wait("!document.querySelector('#command') || !!document.querySelector('#mode')");
    }
    await Promise.all(clients.map(client => client.wait("!!document.querySelector('#mode')")));
    for (const client of clients) {
      assert(await client.evaluate("Array.from(document.querySelectorAll('.teammates .wire')).every(wire => wire.querySelector('img').src.endsWith('wire-back.svg') && !wire.getAttribute('aria-label').includes('Known'))"),"Teammate faces leaked before cuts");
    }
    await host.send("Page.bringToFront"); await host.screenshot("/tmp/bb-g3-desktop.png");
    await host.send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await host.send("Emulation.setTouchEmulationEnabled",{enabled:true});
    await host.screenshot("/tmp/bb-g3-portrait.png");
    await host.click('[data-hand-direction="1"]',true);
    assert(await host.evaluate("document.querySelector('.private-stands').scrollLeft > 0"),"Tap arrow did not expose second own stand");
    await host.click('[data-hand-direction="-1"]',true);
    assert(await host.evaluate("document.documentElement.scrollWidth <= innerWidth"),"Portrait horizontal overflow");
    // Tap selection on the active seat and submit an ordinary Dual Cut through the visible controls.
    let actor: CDP = host;
    for (const client of clients) if (await client.evaluate("document.querySelector('#command strong')?.textContent.startsWith('Your turn')")) actor = client;
    await actor.send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await actor.send("Emulation.setTouchEmulationEnabled",{enabled:true});
    const ownKey = await actor.evaluate("Array.from(document.querySelectorAll('.own-zone .wire')).map(wire => wire.getAttribute('aria-label')).map(label => /Known blue (\\d+)/.exec(label)?.[1]).find(Boolean)");
    assert(ownKey,"No owned blue key");
    await actor.evaluate(`(() => { const input=document.querySelector('#key');input.value=${JSON.stringify(ownKey)};input.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await actor.click('.teammates [data-wire]:not(:disabled)',true);
    await actor.click('#command button:not([type="button"])',true);
    await actor.wait("!document.querySelector('#mode') || document.querySelector('.history')?.textContent.includes('dual')");
    if (await actor.evaluate("!!document.querySelector('#command.prompt')")) {
      await actor.click('.own-zone [data-wire]:not(:disabled)',true);
      await actor.click('#command button',true);
      await actor.wait("!!document.querySelector('#mode')");
    }
    // Refresh must recover the same room/attempt/seat.
    const before = await host.evaluate("fetch('/api/session').then(response=>response.json()).then(value=>({id:value.room.id,seat:value.room.seatId,attempt:value.room.attempt}))");
    await host.send("Page.reload"); await host.wait("document.querySelector('.own-zone') && document.querySelector('.connection')?.textContent.includes('Live')");
    const after = await host.evaluate("fetch('/api/session').then(response=>response.json()).then(value=>({id:value.room.id,seat:value.room.seatId,attempt:value.room.attempt}))");
    assert(JSON.stringify(before) === JSON.stringify(after),"Refresh lost seat");
    await host.screenshot("/tmp/bb-g3-portrait-after.png");
    assert(clients.every(client => client.errors.length === 0),"Browser exception: "+clients.flatMap(client => client.errors).join("\n"));
    console.log("PASS: two isolated browser seats; keyboard name submission; create/join/start; explicit initial clues; hidden teammate faces; desktop 1280×720 + portrait 390×844; portrait touch Dual selection/submission; refresh continuity; no JS exceptions. Screenshots /tmp/bb-g3-{lobby,desktop,portrait,portrait-after}.png");
  } finally {
    for (const client of clients) client.close();
    for (const browserContextId of contexts) await browser.send("Target.disposeBrowserContext",{browserContextId});
    browser.close();
  }
}
if (import.meta.main) await smoke(Bun.argv[2],Bun.argv[3]);
