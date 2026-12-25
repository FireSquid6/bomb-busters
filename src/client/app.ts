import type { RoomAction, ServerEvent, SessionView, LobbySummary } from "../server/protocol";
import { Snapshots, buildCommand, escape as e, freshDraft, remainingTime } from "./model";
import { board, rules } from "./view";
import { directory, identity, image, lobby, roomCode } from "./rooms";

const root = document.querySelector<HTMLElement>("#app")!;
const snapshots = new Snapshots();
let name = "";
let nameDraft: string | undefined;
let registered = false;
let rooms: LobbySummary[] = [];
let draft = freshDraft();
let busy = false;
let error = "";
let connection = "Connecting…";
let socket: WebSocket | undefined;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let directoryRequest = 0;
let countdownTimer: { deadline: number; serverNow: number } | undefined;
let countdownObserved = 0;
function updateCountdown(): void {
  const game = snapshots.room?.game;
  const timer = game?.missionRules?.timer;
  if (timer !== countdownTimer) { countdownTimer = timer; countdownObserved = performance.now(); }
  const element = document.getElementById("countdown");
  if (!element || !timer) return;
  const text = remainingTime(timer, performance.now() - countdownObserved);
  if (element.textContent !== text) element.textContent = text;
}
// Update only the clock text: never reset a draft, move focus, or decide a loss locally.
setInterval(updateCountdown, 250);

async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, { method: body === undefined ? "GET" : "POST", credentials: "same-origin", headers: body === undefined ? {} : { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const result = await response.json();
  if (!response.ok) throw new Error(response.status === 409 ? "conflict" : response.status === 401 ? "unauthorized" : result.error ?? "request-failed");
  return result as T;
}
function render(): void {
  const focus = document.activeElement as HTMLInputElement | null;
  const focusId = focus?.id;
  const focusWire = focus?.dataset.wire;
  const nameSelection = focusId === "name" ? [focus?.selectionStart, focus?.selectionEnd] : undefined;
  const scrollPositions = new Map(Array.from(root.querySelectorAll<HTMLElement>("[data-scroll]")).map(element => [element.dataset.scroll, { left: element.scrollLeft, top: element.scrollTop }]));
  const openDetails = new Map(Array.from(root.querySelectorAll<HTMLDetailsElement>("details[id]")).map(details => [details.id, details.open]));
  const room = snapshots.room;
  const profile = identity(nameDraft ?? name, registered);
  const code = root.querySelector<HTMLInputElement>("#code")?.value;
  const page = room ? (room.game ? board(room,draft) : lobby(room)) : directory(rooms,registered ? "" : profile);
  root.innerHTML = `<header><div class="brand">${image("characters/character-cool-rabbit.webp")} BOMB BUSTERS</div>
    <span class="connection" role="status">${e(connection)}</span>
    ${registered ? `<details id="profile-details"><summary>${e(name)}</summary>${profile}</details>` : ""}</header>
    <main><div id="error" role="alert" tabindex="-1">${e(error)}</div>${page}${rules}</main>`;
  const codeInput = root.querySelector<HTMLInputElement>("#code");
  if (code && codeInput) codeInput.value = code;
  updateCountdown();
  root.querySelectorAll<HTMLDetailsElement>("details[id]").forEach(details => { if (openDetails.has(details.id)) details.open = openDetails.get(details.id)!; });
  root.querySelectorAll<HTMLElement>("[data-scroll]").forEach(element => { const position = scrollPositions.get(element.dataset.scroll); element.scrollLeft = position?.left ?? 0; element.scrollTop = position?.top ?? 0; });
  if (busy) root.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>("button,input,select").forEach(control => { control.disabled = true; });
  const target = focusId ? document.getElementById(focusId) : focusWire ? Array.from(root.querySelectorAll<HTMLElement>("[data-wire]")).find(element => element.dataset.wire === focusWire) : null;
  target?.focus({ preventScroll: true });
  if (target instanceof HTMLInputElement && nameSelection) target.setSelectionRange(nameSelection[0] ?? null, nameSelection[1] ?? null);
}
function accept(view: SessionView, observed: number, enter = false): void {
  name = view.name;
  registered = true;
  if (enter && view.room ? snapshots.enter(view.room) : snapshots.accept(view.room,observed)) draft = freshDraft(snapshots.room?.game);
}
async function listRooms(): Promise<void> {
  const request = ++directoryRequest;
  const result = await api<LobbySummary[]>("/api/rooms");
  if (request === directoryRequest) rooms = result;
}
function connect(): void {
  if (!registered || socket?.readyState === WebSocket.OPEN || socket?.readyState === WebSocket.CONNECTING) return;
  clearTimeout(reconnectTimer);
  connection = "Connecting…";
  const current = new WebSocket(`${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/api/events`);
  socket = current;
  current.onopen = () => { if (socket === current) { connection = "Live · seat connected"; render(); } };
  current.onmessage = event => {
    if (socket !== current) return;
    try {
      const message = JSON.parse(event.data) as ServerEvent;
      if (message.type === "room" && snapshots.accept(message.room)) { draft = freshDraft(snapshots.room?.game); render(); }
    } catch { error = "Could not read a live update. Refresh to recover your seat."; render(); }
  };
  current.onclose = () => {
    if (socket !== current) return;
    socket = undefined;
    connection = "Offline · reconnecting; seat reserved";
    render();
    reconnectTimer = setTimeout(() => { void recover(); }, 1500);
  };
  current.onerror = () => current.close();
}
async function recover(): Promise<void> {
  const observed = snapshots.version;
  try {
    const view = await api<SessionView>("/api/session");
    accept(view,observed);
    if (!snapshots.room) await listRooms();
    connect();
  } catch (cause) {
    if (observed !== snapshots.version) return;
    if ((cause as Error).message === "unauthorized") {
      registered = false;
      snapshots.leave();
      connection = "Choose a display name to connect";
      if (name) error = "Your browser seat expired or the server restarted. Register again; the old seat cannot be recovered.";
    } else {
      connection = "Server unavailable · retrying";
      reconnectTimer = setTimeout(() => { void recover(); },1500);
    }
  }
  render();
}
async function run(work: () => Promise<void>): Promise<void> {
  if (busy) return;
  busy = true; error = ""; render();
  try { await work(); }
  catch (cause) {
    const message = (cause as Error).message;
    if (message === "conflict") {
      await recover();
      draft = freshDraft(snapshots.room?.game);
      error = "The table changed. Review the latest state and select your action again; nothing was replayed.";
    } else if (message === "invalid-request") error = "Action not legal. Check the turn, tile ownership, declarations and available equipment. Nothing was consumed.";
    else if (message === "unauthorized") { await recover(); error = "Seat unavailable. Register again if the server restarted."; }
    else error = message === "not-found" ? "That room is no longer open. Refresh the list." : message === "capacity" ? "Server capacity reached. Try again later." : message;
  } finally { busy = false; render(); if (error) document.getElementById("error")?.focus({ preventScroll: true }); }
}
async function action(action: RoomAction): Promise<void> {
  const room = snapshots.room;
  if (!room) return;
  const observed = snapshots.version;
  const view = await api<SessionView>(`/api/rooms/${encodeURIComponent(room.id)}/action`,{ revision: room.revision, attempt: room.attempt, action });
  if (action.type === "leave") { snapshots.leave(); draft = freshDraft(); await listRooms(); }
  else accept(view,observed);
}
async function enterRoom(id?: string) {
  const observed = snapshots.version;
  const path = id ? `/api/rooms/${encodeURIComponent(id)}/join` : "/api/rooms";
  accept(await api<SessionView>(path,{}),observed,true);
}
root.addEventListener("submit",event => {
  event.preventDefault();
  const form = event.target as HTMLFormElement;
  const enteredName = (form.elements.namedItem("name") as HTMLInputElement | null)?.value;
  void run(async () => {
    if (form.id === "join") {
      const code = form.querySelector<HTMLInputElement>("#code")!.value.trim().toUpperCase();
      await listRooms();
      const matches = rooms.filter(room => roomCode(room.id) === code);
      if (matches.length !== 1) throw new Error("Check the room code or choose a room from the list.");
      await enterRoom(matches[0].id);
    } else if (form.id === "identity") {
      const observed = snapshots.version;
      const view = await api<SessionView>("/api/session", { name: enteredName });
      accept(view,observed);
      nameDraft = undefined;
      connect();
      if (!snapshots.room) await listRooms();
    } else if (form.id === "command" && snapshots.room?.game) await action({ type: "command", command: buildCommand(snapshots.room.game,draft) });
  });
});
root.addEventListener("click",event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!button || button.disabled || busy) return;
  if (button.id === "copy" && snapshots.room) {
    const code = roomCode(snapshots.room.id);
    const fallback = () => window.prompt("Copy the room code", code);
    if (!navigator.clipboard) fallback();
    else void navigator.clipboard.writeText(code).then(() => { button.textContent = "Copied"; }, fallback);
    return;
  }
  if (button.dataset.mission) {
    const mission = Number(button.dataset.mission);
    if (mission !== snapshots.room?.mission) void run(() => action({type:"mission", mission}));
    return;
  }
  if (button.dataset.mode) {
    draft = { ...freshDraft(snapshots.room?.game), mode: button.dataset.mode, key: draft.key };
    render(); return;
  }
  if (button.dataset.double) {
    draft.mode = "dual";
    draft.detector = draft.detector === "double" ? "" : "double";
    draft.selected = [];
    render(); return;
  }
  if (button.dataset.handDirection) {
    const hands = root.querySelector<HTMLElement>(".private-stands");
    hands?.scrollBy({ left: Number(button.dataset.handDirection) * hands.clientWidth });
    return;
  }
  if (button.dataset.wire) {
    const wireId = button.dataset.wire;
    draft.selected = draft.selected.includes(wireId) ? draft.selected.filter(id => id !== wireId) : [...draft.selected, wireId];
    render(); return;
  }
  if (button.dataset.command || button.dataset.nominee) {
    const command = button.dataset.nominee ? { type: "nominate" as const, playerId: button.dataset.nominee } : { type: button.dataset.command as "claimTurn" | "radarDraw" | "revealRed" };
    void run(() => action({ type: "command", command }));
    return;
  }
  if (button.dataset.card) {
    const card = Number(button.dataset.card);
    draft = freshDraft(snapshots.room?.game);
    if ([3,5,10].includes(card)) {
      draft.detector = card === 3 ? "triple" : card === 5 ? "super" : "";
      draft.ray = card === 10;
    } else { draft.mode = "equipment"; draft.card = card; }
    render(); document.getElementById("mode")?.focus(); return;
  }
  if (button.id === "clear") { draft.selected = []; draft.players = []; render(); return; }
  const id = button.id;
  if (!["create","refresh","start","leave","reset","retry"].includes(id) && !button.dataset.join) return;
  const join = button.dataset.join;
  if (id === "reset" && !confirm("Abort this attempt and return everyone to the lobby?")) return;
  void run(async () => {
    if (id === "refresh") await listRooms();
    else if (id === "create" || join) await enterRoom(join);
    else await action({ type: id as "start" | "leave" | "reset" | "retry" });
  });
});
root.addEventListener("input",event => {
  const input = event.target as HTMLInputElement;
  if (input.id === "name") nameDraft = input.value;
});
root.addEventListener("change",event => {
  const input = event.target as HTMLInputElement;
  if (input.id === "mission") { const mission = Number(input.value); void run(() => action({ type: "mission", mission })); return; }
  if (input.dataset.player) {
    draft.players = input.checked ? [...draft.players,input.dataset.player] : draft.players.filter(id => id !== input.dataset.player);
  } else if (input.id === "detector") { draft = { ...draft, [input.id]: input.value, selected: [], players: [] }; }
  else if (input.id === "fakeValue0" || input.id === "fakeValue1") {
    draft.fakeValues = [...draft.fakeValues];
    draft.fakeValues[input.id === "fakeValue0" ? 0 : 1] = Number(input.value);
  }
  else if (["key","secondKey"].includes(input.id)) draft = { ...draft,[input.id]: input.value === "yellow" ? "yellow" : Number(input.value) };
  else if (input.id === "card") draft = { ...draft, card: Number(input.value), selected: [], players: [] };
  else if (["ray","stabilizer"].includes(input.id)) draft = { ...draft,[input.id]: input.checked };
  else return;
  render();
});
window.addEventListener("online",() => { void recover(); });
window.addEventListener("pageshow",event => { if (event.persisted) void recover(); });
render();
void recover();
