import { missionCatalog } from "../game/mission-catalog";
import { missionConfig } from "../game/mission-config";
import type { LobbySummary, RoomView } from "../server/protocol";
import { escape as e } from "./model";

export const image = (path: string, className = "") =>
  `<img class="${className}" src="/assets/${path}" alt="">`;
export const mission = (id: number) =>
  missionCatalog.find((item) => item.id === id);
const characters = ["cool-rabbit", "captain", "dog", "brown-rabbit", "rabbit"];
export function avatar(room: RoomView, id: string) {
  const index = room.seats.findIndex((seat) => seat.id === id);
  return image(`characters/character-${characters[index]}.webp`, "avatar");
}

function boxes(group: string, selected?: number) {
  return `<div class="box-list">${([[1, 9], [10, 19], null, null, null] as const).map((range, index) => {
    const id = `${group}-box-${index + 1}`;
    const items = range ? missionCatalog.filter((item) => item.id >= range[0] && item.id <= range[1]) : [];
    return `<details id="${id}" name="${group}-boxes">
      <summary id="${id}-toggle" class="mission-box">${image("missions/surprise-box.webp", "box-art")}
        <span><strong>Box ${index + 1}</strong><br>${range ? `Missions ${range[0]}–${range[1]}` : "Empty"}</span></summary>
      <div class="mission-list" data-scroll="${id}">${items.map((item) => selected !== undefined
        ? `<button id="pick-mission-${item.id}" type="button" data-mission="${item.id}" aria-pressed="${selected === item.id}"><b>${item.id}</b> ${e(item.title)}</button>`
        : `<details id="${group}-brief-${item.id}"><summary>${item.id}. ${e(item.title)}</summary><p>${e(item.description)}</p></details>`,
      ).join("") || "<p>No missions in this box yet.</p>"}</div>
    </details>`;
  }).join("")}<p class="box-hint">Open a box to browse its missions.</p></div>`;
}

function missionCard(id: number, players: number) {
  const item = mission(id)!;
  const { blueMax, red, yellow, equipmentPool } = missionConfig(id, players);
  const wireCount = ({ included, candidates }: typeof red) => included === candidates ? `${included}` : `${included} of ${candidates} candidates`;
  const equipment = equipmentPool.length ? `${players} shared cards, drawn at random${equipmentPool.includes(13) ? "; False Bottom (#13) is in the pool" : ""}`
    : id === 18 ? "Reusable General Radar (#8) only" : "None";
  return `<article class="mission-card stack" aria-labelledby="mission-title">
    <h3 id="mission-title">${id}. ${e(item.title)}</h3><p>${e(item.description)}</p>
    <section><h4>Setup <small>for ${players} players</small></h4>
      <dl class="mission-setup">
        <div><dt>Blue wires</dt><dd>1–${blueMax}, four of each</dd></div>
        <div><dt>${image("wires/wire-red.svg")} Red wires</dt><dd>${wireCount(red)}</dd></div>
        <div><dt>${image("wires/wire-yellow.svg")} Yellow wires</dt><dd>${wireCount(yellow)}</dd></div>
        <div><dt>Equipment</dt><dd>${equipment}</dd></div>
      </dl>${item.specialSetup ? `<p>${e(item.specialSetup)}</p>` : ""}
    </section>
    <section><h4>Extra Rules</h4><p>${e(item.extraRules)}</p></section>
  </article>`;
}

export function identity(name: string, registered: boolean) {
  return `<form id="identity" class="stack"><label>Display name
    <input id="name" name="name" maxlength="32" required value="${e(name)}" autocomplete="nickname"></label>
    <button class="primary">${registered ? "Save name" : "Take a seat →"}</button></form>`;
}

export function directory(rooms: LobbySummary[], registration = "", invited = false): string {
  const list = rooms
    .map(
      (room) => `<article class="row between">
    <div><strong>${e(room.hostName)}’s room · ${e(room.id)}</strong>
      <p>Mission ${room.mission} · ${e(mission(room.mission)?.title ?? "")} · ${room.seats}/5 seats</p></div>
    <button data-join="${e(room.id)}">Join room</button></article>`,
    )
    .join("");
  return `<div class="home">
    <section class="hero"><div class="hero-copy stack">
      <h1>Cut the wires.<br>Save the team.</h1><p>Match a wire in your hand with a hidden wire on a teammate’s stand.</p></div>
      ${image("illustrations/victory.webp", "hero-art")}</section>
    <div class="home-actions">
      ${
        registration
          ? `<section class="panel stack"><h2>Join the team</h2><p>${invited ? "Choose a name to join the invited room." : "Choose a name to create or join a room."}</p>${registration}</section>`
          : `
      <section class="panel stack"><h2>Create room</h2>
        <p>Invite your team and choose a mission.</p><button id="create" data-create="public" class="primary">Create public room →</button>
        <button id="create-private" data-create="private">Create private room</button>
        <small>Private rooms are not listed. Share the room code or invite link to let people in.</small></section>
      <section class="panel stack"><div class="row between"><h2>Join room</h2><button id="refresh">Refresh list</button></div>
        <form class="join" id="join"><input id="code" aria-label="Room code" placeholder="Room code" required maxlength="6"><button class="primary">Join</button></form>
        ${list || "<p>No open public rooms. Create one, or enter a code to join a private room.</p>"}</section>`
      }
      <section class="panel stack"><h2>Explore the missions</h2>${boxes("directory")}</section>
    </div></div>`;
}

export function roster(room: RoomView): string {
  return `<div class="roster">${room.seats
    .map(
      (seat) => `<div class="player">${avatar(room, seat.id)}
    <strong>${e(seat.name)}${seat.id === room.seatId ? " (you)" : ""}${seat.id === room.hostId ? " · host" : ""}</strong>
    <small class="tag ${seat.connected ? "good" : "bad"}">${seat.connected ? "online" : "offline — seat reserved"}</small>${room.hostId === room.seatId && seat.id !== room.seatId ? `<button type="button" data-kick="${e(seat.id)}" class="kick" title="Remove from room" aria-label="Remove ${e(seat.name)}">✕</button>` : ""}</div>`,
    )
    .join("")}</div>`;
}

export function lobby(room: RoomView): string {
  const host = room.seatId === room.hostId;
  const code = e(room.id);
  return `<div class="pagehead"><h1>Assemble your team</h1><span class="tag">ROOM ${code}</span></div>
    <div class="lobby-grid">
      <section class="panel stack"><div class="row between"><h2>Team</h2><span class="tag">${room.seats.length} / 5</span></div>${roster(room)}
        ${'<div class="player muted"><span class="avatar">+</span> Open slot</div>'.repeat(5 - room.seats.length)}</section>
      <section class="panel stack"><h2>Mission selection</h2>${boxes("lobby", host ? room.mission : undefined)}
        ${missionCard(room.mission, Math.max(2, room.seats.length))}</section>
      <section class="panel stack options"><h2>Room settings</h2><div><small>Invite code</small><div class="row room-invites"><div class="roomcode">${code}</div>
        <button type="button" id="copy" aria-label="Copy room code" title="Copy room code"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg></button>
        <button type="button" id="copy-link" aria-label="Copy invite link" title="Copy invite link"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13.5 14 9.5m-5 1.5-2 2a3.5 3.5 0 0 0 5 5l2-2m-4-8 2-2a3.5 3.5 0 0 1 5 5l-2 2"/></svg></button></div>
        <small id="invite-status" role="status"></small></div>
        <div class="row between"><div><strong>${room.visibility === "private" ? "Private room" : "Public room"}</strong>
          <p>${room.visibility === "private" ? "Not listed. Only people with the code or link can join." : "Listed in the room browser. Anyone can join."}</p></div>
          ${host ? `<button type="button" id="visibility" data-visibility="${room.visibility === "private" ? "public" : "private"}">Make ${room.visibility === "private" ? "public" : "private"}</button>` : ""}</div>
        ${host ? `<button class="primary" id="start" ${room.seats.length < 2 ? "disabled" : ""}>Start mission →</button>` : "<p>Waiting for the host to start.</p>"}
        <button id="leave">Leave room</button></section></div>`;
}
