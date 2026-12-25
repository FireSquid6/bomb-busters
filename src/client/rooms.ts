import { missionCatalog } from "../game/mission-catalog";
import type { LobbySummary, RoomView } from "../server/protocol";
import { escape as e } from "./model";

export const image = (path: string, className = "") =>
  `<img class="${className}" src="/assets/${path}" alt="">`;
export const mission = (id: number) =>
  missionCatalog.find((item) => item.id === id);
export const roomCode = (id: string) => id.slice(0, 6).toUpperCase();
const characters = ["cool-rabbit", "captain", "dog", "brown-rabbit", "rabbit"];
export function avatar(room: RoomView, id: string) {
  const index = room.seats.findIndex((seat) => seat.id === id);
  return image(`characters/character-${characters[index]}.webp`, "avatar");
}

function boxes(selected?: number) {
  return `<div class="box-list">${[
    [1, 9],
    [10, 19],
  ]
    .map(
      ([first, last], index) => `
    <details id="box-${first}">
      <summary class="mission-box">${image("missions/surprise-box.webp", "box-art")}
        <span><strong>Box ${index + 1}</strong><br>Missions ${first}–${last}</span></summary>
      <div class="mission-list">${missionCatalog
        .filter((item) => item.id >= first && item.id <= last)
        .map((item) =>
          selected
            ? `<button class="${selected === item.id ? "active" : ""}" data-mission="${item.id}"><b>${item.id}</b> ${e(item.title)}</button>`
            : `<details id="brief-${item.id}"><summary>${item.id}. ${e(item.title)}</summary><p>${e(item.description)}</p></details>`,
        )
        .join("")}</div>
    </details>`,
    )
    .join("")}</div>`;
}

export function identity(name: string, registered: boolean) {
  return `<form id="identity" class="stack"><label>Display name
    <input id="name" name="name" maxlength="32" required value="${e(name)}" autocomplete="nickname"></label>
    <button class="primary">${registered ? "Save name" : "Take a seat →"}</button></form>`;
}

export function directory(rooms: LobbySummary[], registration = ""): string {
  const list = rooms
    .map(
      (room) => `<article class="row between">
    <div><strong>${e(room.hostName)}’s room · ${e(roomCode(room.id))}</strong>
      <p>Mission ${room.mission} · ${e(mission(room.mission)?.title ?? "")} · ${room.seats}/5 seats</p></div>
    <button data-join="${e(room.id)}">Join room</button></article>`,
    )
    .join("");
  return `<div class="home">
    <section class="hero"><div class="hero-copy stack"><div class="eyebrow">2–5 players · Cooperative deduction</div>
      <h1>Cut the wires.<br>Save the team.</h1><p>Match a wire in your hand with a hidden wire on a teammate’s stand.</p></div>
      ${image("illustrations/victory.webp", "hero-art")}</section>
    <div class="home-actions">
      ${
        registration
          ? `<section class="panel stack"><h2>Join the team</h2><p>Choose a name to create or join a room.</p>${registration}</section>`
          : `
      <section class="panel stack"><div class="eyebrow">Host</div><h2>Create room</h2>
        <p>Invite your team and choose a mission.</p><button id="create" class="primary">Create room →</button></section>
      <section class="panel stack"><div class="row between"><h2>Join room</h2><button id="refresh">Refresh list</button></div>
        <form class="join" id="join"><input id="code" aria-label="Room code" placeholder="Room code" required maxlength="6"><button class="primary">Join</button></form>
        ${list || "<p>No open rooms. Create one to start playing.</p>"}</section>`
      }
      <section class="panel stack"><div class="eyebrow">Training</div><h2>Explore the missions</h2>${boxes()}</section>
    </div></div>`;
}

export function roster(room: RoomView): string {
  return `<div class="roster">${room.seats
    .map(
      (seat) => `<div class="player">${avatar(room, seat.id)}
    <strong>${e(seat.name)}${seat.id === room.seatId ? " (you)" : ""}${seat.id === room.hostId ? " · host" : ""}</strong>
    <small class="tag ${seat.connected ? "good" : "bad"}">${seat.connected ? "online" : "offline — seat reserved"}</small></div>`,
    )
    .join("")}</div>`;
}

export function lobby(room: RoomView): string {
  const host = room.seatId === room.hostId;
  const code = e(roomCode(room.id));
  const selected = mission(room.mission);
  return `<div class="pagehead"><div><div class="eyebrow">Pre-mission briefing</div><h1>Assemble your team</h1></div><span class="tag">ROOM ${code}</span></div>
    <div class="lobby-grid">
      <section class="panel stack"><div class="row between"><h2>Team</h2><span class="tag">${room.seats.length} / 5</span></div>${roster(room)}
        ${'<div class="player muted"><span class="avatar">+</span> Open slot</div>'.repeat(5 - room.seats.length)}</section>
      <section class="panel stack"><h2>Mission selection</h2>${boxes(host ? room.mission : undefined)}
        <label>Mission <select id="mission" ${host ? "" : "disabled"}>${missionCatalog.map((item) => `<option value="${item.id}" ${item.id === room.mission ? "selected" : ""}>${item.id}. ${e(item.title)}</option>`).join("")}</select></label>
        <h3>${e(selected?.title ?? "")}</h3><p>${e(selected?.description ?? "")}</p></section>
      <section class="panel stack options"><h2>Room settings</h2><div><small>Invite code</small><div class="roomcode">${code}</div></div>
        <button id="copy">Copy code</button><p>Share this site’s address and code with teammates on your network.</p>
        ${host ? `<button class="primary" id="start" ${room.seats.length < 2 ? "disabled" : ""}>Start mission →</button>` : "<p>Waiting for the host to start.</p>"}
        <button id="leave">Leave room</button></section></div>`;
}
