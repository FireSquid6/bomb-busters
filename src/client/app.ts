import type { Command } from "../game/types";
import type { RoomAction, RoomView, ServerEvent, SessionView, LobbySummary, Visibility } from "../server/protocol";
import { Snapshots, buildCommand, cutModifiers, escape as e, freshDraft, isCutModifier, pickWire, remainingTime, toggleCutModifier } from "./model";
import { board, rules } from "./view";
import { directory, identity, image, lobby } from "./rooms";

const root = document.querySelector<HTMLElement>("#app")!;
const snapshots = new Snapshots();
let name = "";
let nameDraft: string | undefined;
let registered = false;
let rooms: LobbySummary[] = [];
let invitedRoom = new URLSearchParams(location.search).get("room");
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
  const elapsed = performance.now() - countdownObserved;
  const text = remainingTime(timer, elapsed);
  if (element.textContent !== text) element.textContent = text;
  element.parentElement?.toggleAttribute("data-urgent", timer.deadline - timer.serverNow - elapsed <= 60_000);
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
  const page = room ? (room.game ? board(room,draft) : lobby(room)) : directory(rooms,registered ? "" : profile,invitedRoom !== null);
  root.innerHTML = `<header><div class="brand">${image("characters/character-cool-rabbit.webp")} BOMB BUSTERS</div>
    <span class="connection" role="status">${e(connection)}</span>
    ${registered ? `<details id="profile-details"><summary>${e(name)}</summary>${profile}</details>` : ""}</header>
    <main><div id="error" role="alert" tabindex="-1">${e(error)}</div>${page}${rules}</main><footer><a href="/privacy.html" target="_blank">Privacy</a></footer>`;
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
function refreshDraft(previous: RoomView | null): void {
  const room = snapshots.room;
  if (previous?.id !== room?.id || previous?.attempt !== room?.attempt || previous?.game?.revision !== room?.game?.revision) draft = freshDraft(room?.game);
}
function accept(view: SessionView, observed: number, enter = false): void {
  name = view.name;
  registered = true;
  const previous = snapshots.room;
  if (enter && view.room ? snapshots.enter(view.room) : snapshots.accept(view.room,observed)) refreshDraft(previous);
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
      const previous = snapshots.room;
      if (message.type === "left") {
        if (previous?.id !== message.roomId) return;
        snapshots.leave();
        draft = freshDraft();
        if (message.kicked) error = "The host removed you from the room.";
        render();
        void listRooms().then(render, () => {});
      } else if (snapshots.accept(message.room)) { refreshDraft(previous); render(); }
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
    if (invitedRoom !== null && !busy) return run(joinInvite);
  } catch (cause) {
    if (observed !== snapshots.version) return;
    if ((cause as Error).message === "unauthorized") {
      registered = false;
      snapshots.leave();
      connection = "Choose a display name to connect";
      if (name) error = "Your browser seat expired. Register again; the old seat cannot be recovered.";
    } else {
      connection = "Server unavailable · retrying";
      reconnectTimer = setTimeout(() => { void recover(); },1500);
    }
  }
  render();
}
let audio: AudioContext | undefined;
function unlockAudio() {
  if (!window.AudioContext) return;
  try { audio ??= new AudioContext(); } catch { return; }
  if (audio.state !== "running") void audio.resume().catch(() => {});
}
function illegalFeedback() {
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    root.querySelector(".board-grid")?.animate([0, -6, 6, -4, 4, 0].map(x => ({ transform: `translateX(${x}px)` })), 220);
  }
  const context = audio;
  if (!context) return;
  const play = () => {
    const buzz = context.createOscillator();
    const volume = context.createGain();
    const now = context.currentTime;
    buzz.type = "triangle";
    buzz.frequency.value = 110;
    volume.gain.setValueAtTime(0.18, now);
    volume.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    buzz.connect(volume).connect(context.destination);
    buzz.start(now);
    buzz.stop(now + 0.14);
  };
  if (context.state === "running") play();
  else void context.resume().then(play, () => {});
}
function illegalMove(message: string) {
  error = `Illegal move. ${message}`;
  render();
  unlockAudio();
  illegalFeedback();
}
async function run(work: () => Promise<void>, gameplay = false): Promise<void> {
  if (busy) return;
  let rejected = false;
  busy = true; error = ""; render();
  try { await work(); }
  catch (cause) {
    const message = (cause as Error).message;
    if (message === "conflict") {
      await recover();
      draft = freshDraft(snapshots.room?.game);
      error = "The table changed. Review the latest state and select your action again; nothing was replayed.";
    } else if (message === "invalid-request") {
      rejected = gameplay;
      if (gameplay) draft = { ...draft, own: [], selected: [] };
      error = "Action not legal. Check the turn, wire selection and equipment. Nothing was consumed.";
    }
    else if (message === "unauthorized") { await recover(); error = "Seat unavailable. If your seat expired, register again."; }
    else error = message === "not-found" ? "That room is no longer open. Refresh the list." : message === "capacity" ? "Server capacity reached. Try again later." : message === "rate-limited" ? "Too many requests. Wait a minute, then try again." : message === "internal" ? "Something went wrong on the server. Try again." : message;
  } finally {
    busy = false; render();
    if (error) document.getElementById("error")?.focus({ preventScroll: true });
    if (rejected) illegalFeedback();
  }
}
function sendCommand(command: Command) {
  unlockAudio();
  void run(() => action({ type: "command", command }), true);
}
async function action(action: RoomAction): Promise<void> {
  const room = snapshots.room;
  if (!room) return;
  const observed = snapshots.version;
  const view = await api<SessionView>(`/api/rooms/${encodeURIComponent(room.id)}/action`,{ revision: room.revision, attempt: room.attempt, action });
  if (action.type === "leave") { snapshots.leave(); draft = freshDraft(); await listRooms(); }
  else accept(view,observed);
}
async function joinRoom(id: string) {
  const observed = snapshots.version;
  accept(await api<SessionView>(`/api/rooms/${encodeURIComponent(id)}/join`,{}),observed,true);
}
async function createRoom(visibility: Visibility) {
  const observed = snapshots.version;
  accept(await api<SessionView>("/api/rooms",{ visibility }),observed,true);
}
async function joinInvite(): Promise<void> {
  const id = invitedRoom?.toUpperCase();
  if (id === undefined) return;
  invitedRoom = null;
  const url = new URL(location.href);
  url.searchParams.delete("room");
  history.replaceState(history.state, "", url);
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error("This invite link is invalid.");
  if (snapshots.room?.id === id) return;
  if (snapshots.room) throw new Error("Leave your current room, then reopen the invite link to join.");
  try { await joinRoom(id); }
  catch (cause) {
    if ((cause as Error).message === "conflict") throw new Error("Could not join from this invite. The room may be full or the mission may have started.");
    throw cause;
  }
}
root.addEventListener("submit",event => {
  event.preventDefault();
  const form = event.target as HTMLFormElement;
  const enteredName = (form.elements.namedItem("name") as HTMLInputElement | null)?.value;
  if (form.id === "command" && snapshots.room?.game && !busy) {
    try { sendCommand(buildCommand(snapshots.room.game,draft)); }
    catch (cause) { illegalMove((cause as Error).message); }
    return;
  }
  void run(async () => {
    if (form.id === "join") {
      const code = form.querySelector<HTMLInputElement>("#code")!.value.trim().toUpperCase();
      try { await joinRoom(code); }
      catch (cause) {
        const message = (cause as Error).message;
        if (message === "not-found") throw new Error("No room has that code. Check it and try again.");
        if (message === "conflict") throw new Error("Could not join that room. It may be full or the mission may have started.");
        throw cause;
      }
    } else if (form.id === "identity") {
      const observed = snapshots.version;
      const view = await api<SessionView>("/api/session", { name: enteredName });
      accept(view,observed);
      nameDraft = undefined;
      connect();
      if (!snapshots.room) await listRooms();
      await joinInvite();
    }
  });
});
root.addEventListener("click",event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!button || button.disabled || busy) return;
  if ((button.id === "copy" || button.id === "copy-link") && snapshots.room) {
    const link = button.id === "copy-link";
    const url = new URL("/", location.href);
    url.searchParams.set("room", snapshots.room.id);
    const value = link ? url.href : snapshots.room.id;
    const fallback = () => window.prompt(link ? "Copy the invite link" : "Copy the room code", value);
    if (!navigator.clipboard) fallback();
    else void navigator.clipboard.writeText(value).then(() => {
      const status = document.getElementById("invite-status");
      if (status) status.textContent = link ? "Invite link copied." : "Room code copied.";
    }, fallback);
    return;
  }
  if (button.dataset.mission) {
    const mission = Number(button.dataset.mission);
    if (mission !== snapshots.room?.mission) void run(() => action({type:"mission", mission})).then(() => {
      if (document.activeElement === document.body) document.getElementById(button.id)?.focus({ preventScroll: true });
    });
    return;
  }
  if (button.dataset.visibility) {
    const visibility = button.dataset.visibility as Visibility;
    void run(() => action({ type: "visibility", visibility }));
    return;
  }
  if (button.dataset.mode) {
    draft = { ...freshDraft(snapshots.room?.game), mode: button.dataset.mode, key: draft.key };
    render(); return;
  }
  if (button.dataset.double) {
    draft = toggleCutModifier(draft,"double");
    error = ""; render(); return;
  }
  if (button.dataset.handDirection) {
    const hands = root.querySelector<HTMLElement>(".private-stands");
    hands?.scrollBy({ left: Number(button.dataset.handDirection) * hands.clientWidth });
    return;
  }
  if (button.dataset.wire && snapshots.room?.game) {
    try {
      const next = pickWire(snapshots.room.game,draft,button.dataset.wire);
      draft = next.draft;
      if (next.command) sendCommand(next.command);
      else { error = ""; render(); }
    } catch (cause) { illegalMove((cause as Error).message); }
    return;
  }
  if (button.dataset.number) {
    const value = Number(button.dataset.number);
    const slot = button.dataset.clueSlot;
    if (slot === "0" || slot === "1") {
      draft.fakeValues = [...draft.fakeValues];
      draft.fakeValues[Number(slot)] = value;
    } else draft.key = value;
    render(); return;
  }
  if (button.dataset.command || button.dataset.nominee) {
    const command = button.dataset.nominee ? { type: "nominate" as const, playerId: button.dataset.nominee } : { type: button.dataset.command as "claimTurn" | "radarDraw" };
    sendCommand(command);
    return;
  }
  if (button.dataset.card) {
    const card = Number(button.dataset.card);
    draft = isCutModifier(card) ? toggleCutModifier(draft,cutModifiers[card]) : { ...freshDraft(snapshots.room?.game), mode: "equipment", card };
    error = ""; render(); return;
  }
  if (button.id === "clear") { draft.own = []; draft.selected = []; draft.players = []; error = ""; render(); return; }
  const seatId = button.dataset.kick;
  if (seatId) {
    const room = snapshots.room;
    const seatName = room?.seats.find(seat => seat.id === seatId)?.name;
    if (confirm(`Remove ${seatName}?${room?.game ? " This ends the current attempt and returns everyone to the lobby." : ""}`)) void run(() => action({ type: "kick", seatId }));
    return;
  }
  const id = button.id;
  if (!["refresh","start","leave","reset","retry"].includes(id) && !button.dataset.join && !button.dataset.create) return;
  const join = button.dataset.join;
  const create = button.dataset.create as Visibility | undefined;
  if (id === "leave" && snapshots.room?.game && !confirm("Leave the room? This ends the attempt and returns everyone else to the lobby.")) return;
  if (id === "reset" && !confirm("Abort this attempt and return everyone to the lobby?")) return;
  void run(async () => {
    if (id === "refresh") await listRooms();
    else if (create) await createRoom(create);
    else if (join) await joinRoom(join);
    else await action({ type: id as "start" | "leave" | "reset" | "retry" });
  });
});
root.addEventListener("input",event => {
  const input = event.target as HTMLInputElement;
  if (input.id === "name") nameDraft = input.value;
});
root.addEventListener("change",event => {
  const input = event.target as HTMLInputElement;
  if (input.dataset.player) {
    draft.players = input.checked ? [...draft.players,input.dataset.player] : draft.players.filter(id => id !== input.dataset.player);
  } else return;
  render();
});
window.addEventListener("online",() => { void recover(); });
// Browsers may keep a departed page cached with its socket open, which would show an absent player as online.
window.addEventListener("pagehide",() => { socket?.close(); });
window.addEventListener("pageshow",event => { if (event.persisted) void recover(); });
render();
void recover();
