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
  async function keyboardPick(client: CDP, selector: string): Promise<void> {
    await client.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
    await client.send("Input.dispatchKeyEvent",{type:"keyDown",key:"Enter",code:"Enter",windowsVirtualKeyCode:13,text:"\r"});
    await client.send("Input.dispatchKeyEvent",{type:"keyUp",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});
  }
  async function register(client: CDP, name: string) {
    await client.wait("document.querySelector('#name') && !document.querySelector('#name').disabled && document.querySelector('.connection')?.textContent.includes('Choose a display name')");
    await client.evaluate("document.querySelector('#name').focus()");
    await client.send("Input.insertText",{text:name});
    await client.send("Input.dispatchKeyEvent",{type:"keyDown",key:"Enter",code:"Enter",windowsVirtualKeyCode:13,text:"\r"});
    await client.send("Input.dispatchKeyEvent",{type:"keyUp",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});
  }
  try {
    for (const portrait of [false, true]) {
      const {browserContextId} = await browser.send("Target.createBrowserContext"); contexts.push(browserContextId);
      const {targetId} = await browser.send("Target.createTarget",{url:origin,browserContextId});
      const targets = await (await fetch(`${endpoint}/json/list`)).json() as {id:string;webSocketDebuggerUrl:string}[];
      const client = await CDP.open(targets.find(target => target.id === targetId)!.webSocketDebuggerUrl); clients.push(client);
      await client.send("Runtime.enable"); await client.send("Page.enable"); await client.send("Page.bringToFront");
      await client.send("Emulation.setDeviceMetricsOverride",{width:portrait ? 390 : 1280,height:portrait ? 844 : 720,deviceScaleFactor:1,mobile:portrait});
      await client.send("Emulation.setTouchEmulationEnabled",{enabled:portrait});
      if (!portrait) {
        await register(client,"Desktop Ada");
        await client.wait("document.querySelector('#create') && !document.querySelector('#create').disabled");
      }
    }
    const [host,guest] = clients;
    await host.click("#create"); await host.wait("document.querySelector('#start')");
    const roomId = (await snapshot(host)).id;
    await browser.send("Browser.grantPermissions", {origin, browserContextId: contexts[0], permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"]});
    await host.send("Page.bringToFront");
    await host.click("#copy");
    await host.wait("document.querySelector('#invite-status').textContent === 'Room code copied.'");
    assert(await host.evaluate("navigator.clipboard.readText()") === roomId.slice(0, 6).toUpperCase(), "Copy code did not copy the displayed room code");
    await host.click("#copy-link");
    await host.wait("document.querySelector('#invite-status').textContent === 'Invite link copied.'");
    const invite = await host.evaluate("navigator.clipboard.readText()");
    assert(new URL(invite).origin === origin && new URL(invite).searchParams.get("room") === roomId, "Copy invite link did not copy a link for this room");
    await guest.send("Page.bringToFront");
    await guest.send("Page.navigate", {url: invite});
    await guest.wait("document.body.textContent.includes('Choose a name to join the invited room.')");
    await register(guest,"Portrait Bee");
    await guest.wait("document.querySelector('#leave') && !document.querySelector('#leave').disabled");
    assert((await snapshot(guest)).id === roomId, "Registration did not automatically join the invited room");
    assert(await guest.evaluate("!new URLSearchParams(location.search).has('room')"), "Invite was not consumed after joining");
    await guest.click("#leave",true);
    await guest.wait("document.querySelector('#create') && !document.querySelector('#create').disabled");
    await guest.send("Page.navigate", {url: invite});
    await guest.wait("document.querySelector('#leave') && !document.querySelector('#leave').disabled");
    assert((await snapshot(guest)).id === roomId, "Registered player did not automatically join the invited room");
    await host.wait("document.querySelector('#start') && !document.querySelector('#start').disabled");
    for (const [index, client] of clients.entries()) {
      const cardTop = "document.querySelector('.mission-card').offsetTop";
      await client.evaluate("document.fonts.ready.then(() => true)");
      const top = await client.evaluate(cardTop);
      for (const box of [1, 2, 3]) {
        await client.click(`#lobby-box-${box}-toggle`,index === 1);
        assert(await client.evaluate(`document.querySelectorAll('[name=lobby-boxes][open]').length === 1 && document.getElementById('lobby-box-${box}').open`),"Boxes did not open exclusively");
        assert(await client.evaluate(cardTop) === top,"Opening a box moved the mission card");
      }
      await client.click("#lobby-box-3-toggle",index === 1);
      assert(await client.evaluate(cardTop) === top,"Closing a box moved the mission card");
    }
    await host.click("#lobby-box-2-toggle");
    await host.click('[data-mission="18"]');
    await Promise.all(clients.map(client => client.wait("document.querySelector('.mission-card')?.textContent.includes('Reusable General Radar')")));
    assert(await host.evaluate("document.querySelector('#lobby-box-2').open"),"Mission selection closed its box");
    assert(await host.evaluate(`(() => {
      const number = document.querySelector('[data-mission="11"] b');
      const range = document.createRange(); range.selectNodeContents(number);
      return number.textContent === '11' && range.getClientRects().length === 1;
    })()`),"Two-digit mission number wrapped");
    await host.click("#lobby-box-1-toggle");
    await host.click('[data-mission="1"]');
    await Promise.all(clients.map(client => client.wait("document.querySelector('#mission-title')?.textContent.startsWith('1.')")));
    await host.screenshot("/tmp/bb-g4-lobby.png");
    await host.click("#start");
    for (let count = 0;count < 2;count++) {
      await Promise.all(clients.map(client => client.wait(`document.querySelector('.own-zone') && Number(document.querySelector('[data-game-revision]')?.dataset.gameRevision) >= ${count}`)));
      let active: CDP | undefined;
      for (const client of clients) if (await client.evaluate("!!document.querySelector('#command')")) active = client;
      assert(active,"Missing initial clue input");
      await active.click('.own-zone [data-wire]:not(:disabled)',true);
      await active.click('#command button:not([type="button"])',true);
      await active.wait(`Number(document.querySelector('[data-game-revision]')?.dataset.gameRevision) >= ${count + 1}`);
    }
    await Promise.all(clients.map(client => client.wait("!document.querySelector('#command')")));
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
      for (const client of clients) if (await client.evaluate("!!document.querySelector('.cut-guide')")) actor = client;
      assert(actor,"Missing active turn");
      const room = await snapshot(actor);
      const target = room.game.stands.filter((stand: any) => stand.ownerId !== room.seatId).flatMap((stand: any) => stand.wires).find((wire: any) => wire.info !== null);
      assert(target,"Seed fixture lacks a public clue");
      const own = room.game.stands.filter((stand: any) => stand.ownerId === room.seatId).flatMap((stand: any) => stand.wires).find((wire: any) => wire.face.color === "blue" && wire.face.sortKey / 10 !== target.info);
      assert(own,"Seed fixture lacks an owned mismatch");
      const targetButton = `.teammates [data-wire="${target.id}"]`;
      assert(await actor.evaluate("!!document.querySelector('.own.pick-stand') && !document.querySelector('.teammates .pick-stand')"),"Start of cut must highlight only the acting hand");
      if (failures === 1) {
        const detector = '.own [data-double]:not(:disabled)';
        await actor.click(detector,true);
        assert(await actor.evaluate(`document.querySelector('${detector}')?.getAttribute('aria-pressed') === 'true'`),"Double Detector did not activate");
        await actor.click(detector,true);
        assert(await actor.evaluate(`document.querySelector('${detector}')?.getAttribute('aria-pressed') === 'false'`),"Double Detector did not deactivate");
        await actor.evaluate(`(() => {
          const animate = Element.prototype.animate;
          Element.prototype.animate = function (...args) { if (this.matches('.board-grid')) window.boardShook = true; return animate.apply(this,args); };
          window.illegalBuzz = new Promise(resolve => {
            const start = OscillatorNode.prototype.start;
            OscillatorNode.prototype.start = function (...args) { resolve(true); return start.apply(this,args); };
          });
        })()`);
        await actor.click(targetButton,true);
        assert(await actor.evaluate("document.querySelector('#error')?.textContent.includes('Illegal move') && window.boardShook"),"Targets picked before an own wire must show an error and shake the board");
        assert(await actor.evaluate("window.illegalBuzz"),"Illegal move did not play the error sound");
        assert((await snapshot(actor)).game.revision === room.game.revision,"Illegal pick submitted a move");
      }
      const ownButton = `.own-zone [data-wire="${own.id}"]`;
      await keyboardPick(actor,ownButton);
      assert(await actor.evaluate(`document.querySelector('${ownButton}')?.getAttribute('aria-pressed') === 'true' && !!document.querySelector('.teammates .pick-stand')`),"Selecting your own wire did not highlight the targets");
      await actor.click(targetButton,true);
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
    await Promise.all(clients.map(client => client.wait("!!document.querySelector('#mission-title')")));
    const lobby = await snapshot(host);
    assert(lobby.game === null && lobby.attempt === 2 && lobby.seats.length === 2,"Reset did not preserve lobby seats");
    await host.click("#start");
    await Promise.all(clients.map(client => client.wait("document.querySelector('.table-header')?.textContent.includes('Attempt 3')")));
    const restarted = await snapshot(host);
    assert(restarted.game.captainId === initial.game.captainId && restarted.game.phase === "initialClues" && restarted.game.history.length === 0,"Reset/start did not rotate Captain and clear state");
    await privateFaces();
    await guest.screenshot("/tmp/bb-g4-reconnected.png");
    const startSpecial = async (mission: number) => {
      host.acceptNextDialog = true;
      await host.click("#reset");
      await Promise.all(clients.map(client => client.wait("!!document.querySelector('#mission-title')")));
      await host.click("#lobby-box-2-toggle");
      await host.click(`[data-mission="${mission}"]`);
      await host.wait(`document.querySelector('#mission-title')?.textContent.startsWith('${mission}.')`);
      await host.click("#start");
      await Promise.all(clients.map(client => client.wait(`document.querySelector('.table-header')?.textContent.includes('Mission ${mission} ·')`)));
    };
    await startSpecial(17);
    const rhett = await host.evaluate("!!document.querySelector('#command')") ? host : guest;
    const rhettRoom = await snapshot(rhett);
    const clues = rhettRoom.game.stands.find((stand: any) => stand.ownerId === rhettRoom.seatId).wires.filter((wire: any) => wire.face?.color === "blue").slice(0,2);
    assert(clues.length === 2,"The seeded Rhett hand must contain two blue wires");
    for (let index = 0; index < clues.length; index++) {
      const wire = clues[index];
      const offValue = wire.face.sortKey / 10 === 1 ? 2 : 1;
      await rhett.click(`[data-wire="${wire.id}"]`,rhett === guest);
      assert(await rhett.evaluate(`document.querySelector('#number-${index}-${wire.face.sortKey / 10}')?.disabled`),"Rhett must not be able to mark the actual number");
      await rhett.click(`#number-${index}-${offValue}`,rhett === guest);
    }
    assert(await rhett.evaluate("!document.querySelector('.wire .position') && !document.querySelector('#command select')"),"Wire indices or clue dropdowns are still visible");
    assert(await rhett.evaluate(`Array.from(document.querySelectorAll('.wire-value')).filter(node => node.textContent.includes('.')).every(node => {
      const range = document.createRange(); range.selectNodeContents(node); return range.getClientRects().length === 1;
    })`),"A decimal wire value wrapped");
    await rhett.screenshot("/tmp/bb-special-rhett.png");
    await rhett.click('#command button[type="submit"], #command button:not([type])',rhett === guest);
    await Promise.all(clients.map(client => client.wait("document.querySelectorAll('.clue.negative').length === 2")));
    await startSpecial(18);
    const scanner = await host.evaluate("!!document.querySelector('#radar-draw')") ? host : guest;
    await scanner.click("#radar-draw",scanner === guest);
    await Promise.all(clients.map(client => client.wait("!!document.querySelector('[data-scan=hit]')")));
    const nominee = await scanner.evaluate("document.querySelector('.nominees button:has(.good)').id");
    await guest.screenshot("/tmp/bb-special-radar.png");
    await scanner.click(`#${nominee}`,scanner === guest);
    await Promise.all(clients.map(client => client.wait("document.querySelector('.radar-steps [aria-current]')?.textContent === 'Cut'")));
    assert(clients.every(client => client.errors.length === 0),"Browser exception: "+clients.flatMap(client => client.errors).join("\n"));
    console.log(`PASS: 2 separate browser contexts; desktop 1280×720 + portrait 390×844; keyboard registration/wire selection; illegal pick buzz and shake; copy code and invite link; auto-join before and after registration; exclusive, stable lobby boxes and synchronized mission cards; 2 clues; 2 touch Dual misses → skull result; retry/Captain rotation/clean attempt 2; disconnect/reconnect + reload identity; confirmed reset/start/Captain rotation/clean attempt 3; ${privacyChecks} per-seat HTTP+DOM privacy checks; portrait stand arrows/no horizontal overflow; unwrapped mission and wire values; Rhett clue tokens and Radar nominations; 0 JS exceptions. Screenshots /tmp/bb-g4-{lobby,desktop,portrait,result,reconnected}.png`);
  } finally {
    for (const client of clients) client.close();
    for (const browserContextId of contexts) await browser.send("Target.disposeBrowserContext",{browserContextId});
    browser.close();
  }
}
if (import.meta.main) await smoke(Bun.argv[2],Bun.argv[3]);
