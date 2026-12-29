import type { GameView, RadarAnswer, WireView } from "../game/types";
import type { RoomView } from "../server/protocol";
import { avatar, image, mission, roster } from "./rooms";
export { directory, lobby } from "./rooms";
import { cards, cutModifiers, cutPrompt, cutterId, directCut, equipmentReady, escape as e, hazardHand, initialFakeClues, isCutModifier, remainingTime, selectable, type Draft } from "./model";

const numberTokens = (selected: string | number, slot?: number, excluded?: number) => `<div class="number-tokens">${Array.from({length:12}, (_,index) => index + 1).map(value =>
  `<button type="button" id="number-${slot ?? "scan"}-${value}" class="piece" data-number="${value}" ${slot === undefined ? "" : `data-clue-slot="${slot}" aria-label="Not ${value}"`} aria-pressed="${selected === value}" ${value === excluded ? "disabled" : ""}>${value}</button>`).join("")}</div>`;
const pips = (count: number, total: number) => `<span class="pips" role="img" aria-label="${Math.min(count,total)} of ${total}">${Array.from({length:total}, (_,index) => `<i aria-hidden="true"${index < count ? ' class="filled"' : ""}></i>`).join("")}</span>`;
const playerName = (room: RoomView, id: string) => e(room.seats.find(seat => seat.id === id)?.name ?? "Player");
export const rules = `<details id="rules" class="rules"><summary>Rules & controls</summary><p>Cooperate to clear every wire. Keep your own faces private. Stands are sorted separately. Follow the highlighted stands. Press a wire to select it; press it again to clear the selection. Keyboard: Tab to a wire and press Space or Enter. No dragging or hover required.</p><p>Captain starts: everyone places one blue clue unless the mission overrides setup. For a Dual Cut, select your own wire, then a teammate’s wire. A match cuts both; a miss advances the dial and clues the target. Unprotected red or skull loses. For a Solo Cut, select two matching own wires. All remaining wires of that value must be yours. Tap a hazard in an all-hazard hand to reveal it; mission 13 requires identifying all three reds instead.</p><p>Double Detector: two targets on one teammate stand, once per character. Equipment 3/5 replaces it with three/all targets (blue only). Activate cut equipment before choosing wires; press it again to deactivate. With the X or Y ray, pick two different values from your hand. Detector targets still require a private choice, even with one option. No one may interrupt pending choices.</p><p>First blue pair normally unlocks matching equipment; four copies validate that number. Mission rules can add cover requirements or replace unlock triggers. False Bottom adds equipment after its yellow trigger is satisfied. Stabilizer must be your first action; the rookie cannot use it. Rhett cannot activate shared equipment. A ≠ clue means only that the displayed value is absent at that position. Failed multivalue guesses on Rhett use the first declared key.</p><p>Mission 10: claim a turn with Snip! after the previous action resolves; no consecutive turns with three or more players while others remain. Mission 18: the turn owner scans, then nominates the actual cutter (including themselves). Only current Radar answers are shown; do not recall previous answers aloud. A deadlock warning is not permission to pass. Timers are server-authoritative; reaching zero locally does not declare an outcome.</p><p>Missions 1–19. No accounts or persistence: refresh preserves your browser seat; clearing cookies or server restart loses it. Another browser profile is a separate seat. No chat.</p></details>`;

function tile(wire: WireView, index: number, game: GameView, draft: Draft, linked?: boolean): string {
  const face = wire.face;
  const value = face ? `${face.sortKey / 10}` : "?";
  const state = wire.status === "uncut" ? face ? "Known" : "Hidden" : wire.status === "cut" ? "Cut" : "Safely revealed";
  const hazard = !!face && (face.color === "red" || wire.hazard === true);
  const label = `Position ${index + 1}: ${state}${face ? ` ${face.color} ${value}` : ""}${hazard ? "; hazardous" : ""}${wire.info !== null ? `; public clue ${wire.negative ? "not " : ""}${wire.info}` : ""}${linked === undefined ? "" : `; ${linked ? "same" : "different"} category as the preceding wire`}`;
  const allowed = selectable(game, wire.id, draft);
  const blocked = allowed ? "" : directCut(game, draft) ? 'aria-disabled="true" tabindex="-1"' : "disabled";
  return `<button type="button" class="wire ${wire.status} ${face ? "known" : "hidden"}${hazard ? " hazard" : ""}" data-wire="${e(wire.id)}" aria-label="${e(label)}" aria-pressed="${draft.own.includes(wire.id) || draft.selected.includes(wire.id)}" ${blocked}>${image(`wires/wire-${face?.color ?? "back"}.svg`)}<span class="wire-value">${e(value)}</span>${linked === undefined ? "" : `<span class="relation-token" aria-hidden="true">${linked ? "=" : "≠"}</span>`}${wire.hazard ? '<span class="hazard-label" aria-hidden="true">⚠</span>' : ""}${wire.info !== null ? `<span class="clue${wire.negative ? " negative" : ""}" title="Public clue: ${wire.negative ? "not equal to" : "equals"} ${e(wire.info)}">${wire.negative ? "≠" : ""}${e(wire.info === "yellow" ? "Y" : wire.info)}</span>` : ""}${wire.status !== "uncut" ? `<span class="cut-label">${wire.status === "cut" ? "CUT" : "SAFE"}</span>` : ""}</button>`;
}
function stands(room: RoomView, draft: Draft, own: boolean): string {
  const game = room.game!;
  return game.stands.filter(stand => (stand.ownerId === room.seatId) === own).map(stand => {
    const seat = room.seats.find(seat => seat.id === stand.ownerId)!;
    const player = game.players.find(player => player.id === stand.ownerId)!;
    const used = player.doubleDetectorUsed;
    const active = cutterId(game) === seat.id && game.phase === "playing";
    const radar = game.missionRules?.radar;
    const canToggle = own && active && !game.pending && !used && !hazardHand(game) && (!radar || radar.nominee);
    const highlight = stand.wires.some(wire => !draft.own.includes(wire.id) && !draft.selected.includes(wire.id) && selectable(game, wire.id, draft));
    const number = game.stands.filter(item => item.ownerId === seat.id).indexOf(stand) + 1;
    const left = stand.wires.filter(wire => wire.status === "uncut").length;
    const role = game.missionRules?.role;
    const scan = radar?.answers?.find(answer => answer.standId === stand.id);
    return `<section class="rack stand ${own ? "own" : ""}${highlight ? " pick-stand" : ""}">
      <div class="rack-head">${avatar(room,seat.id)}
        <button type="button" id="double-${e(stand.id)}" class="personal" data-double="${e(stand.id)}" aria-label="Double Detector ${used ? "used" : "ready"}" aria-pressed="${own && draft.mode === "dual" && draft.detector === "double"}" ${canToggle ? "" : "disabled"}>${used ? "Used" : image("characters/double-detector.svg") + "×2"}</button>
        <div><strong>${e(seat.name)} ${seat.id === game.captainId ? "♛ Captain" : ""}</strong>
        <small>Stand ${number} · ${own ? "private hand" : "public view"}${seat.connected ? "" : " · Offline"}</small></div>
        ${role?.playerId === seat.id ? `<span class="tag ${role.name === "Rookie" ? "bad" : "role-token"}" ${role.detail ? `title="${e(role.detail)}"` : ""}>${e(role.name)}</span>` : ""}
        ${scan ? `<span class="tag ${scan.present ? "good" : "scan-absent"}" data-scan="${scan.present ? "hit" : "miss"}">Radar ${e(radar?.value)} · ${scan.present ? "Present" : "Absent"}</span>` : ""}
        <span class="tag ${active ? "good" : ""}">${active ? "Turn · " : ""}${left} left</span></div>
      <div class="wires" data-scroll="${e(stand.id)}" aria-label="${e(seat.name)} stand">${stand.wires.map((wire,index) => {
        const previous = stand.wires[index - 1];
        const relation = previous && game.relations.find(item => item.wireIds.includes(previous.id) && item.wireIds.includes(wire.id));
        return tile(wire,index,game,draft,relation ? relation.equal : undefined);
      }).join("")}</div></section>`;
  }).join("");
}
function controls(room: RoomView, draft: Draft): string {
  const game = room.game!;
  const rule = game.missionRules;
  if (game.phase === "won" || game.phase === "lost") return "";
  if (game.pending && game.pending.ownerId !== room.seatId) return `<div class="prompt"><strong>Waiting for ${playerName(room,game.pending.ownerId)} to make a private choice.</strong><p>No other actions may interrupt. Their options remain private.</p></div>`;
  if (game.pending || game.phase === "initialClues") {
    const mine = game.pending?.ownerId === room.seatId || (!game.pending && game.activePlayerId === room.seatId);
    const fake = !game.pending && initialFakeClues(game);
    const ready = fake ? draft.selected.length === 2 && draft.fakeValues.every(Boolean) : draft.selected.length === 1;
    const choices = fake ? draft.selected.map((id,index) => {
      const wire = game.stands.flatMap(stand => stand.wires).find(item => item.id === id);
      return `<fieldset><legend>Clue ${index + 1} · Not …</legend>${numberTokens(draft.fakeValues[index],index,wire?.face ? wire.face.sortKey / 10 : undefined)}</fieldset>`;
    }).join("") : "";
    return mine ? `<form id="command" class="prompt"><strong>${game.pending ? "Private choice: select a highlighted wire" : fake ? `Rhett’s setup · ${draft.selected.length}/2 wires selected` : "Your setup: select one own blue tile for a public clue"}</strong>${fake && draft.selected.length < 2 ? "<p>Pick two blue wires in your hand.</p>" : ""}${choices}<button ${ready ? "" : "disabled"}>${fake ? "Place negative clues" : "Confirm selected tile"}</button></form>` : `<p class="prompt">Waiting for ${playerName(room,game.activePlayerId)} to place an initial clue.</p>`;
  }
  const radar = rule?.radar;
  if ((radar && !radar.nominee) || (rule?.freeOrder && !game.activePlayerId)) return "";
  const actor = cutterId(game) === room.seatId;
  const mustReveal = hazardHand(game);
  const canTriple = actor && rule?.revealAction === "tripleRed" && rule.redTriple !== false;
  const modeButtons = (actor && !mustReveal && (canTriple || draft.mode === "equipment")
    ? [["dual","Wire cuts"], ...(canTriple ? [["tripleRed","Identify all three reds"]] : [])] : [])
    .map(([value,label]) => `<button type="button" id="mode-${value}" data-mode="${value}" aria-pressed="${draft.mode === value}">${label}</button>`).join("");
  const turn = actor ? "Your turn" : game.activePlayerId ? `${playerName(room,cutterId(game))}’s turn` : "Awaiting claim";
  const clear = `<button type="button" id="clear" ${draft.own.length || draft.selected.length || draft.players.length ? "" : "disabled"}>Clear selection</button>`;
  const equipmentForm = draft.mode === "equipment" && !isCutModifier(draft.card) && equipmentReady(game, draft.card);
  const tripleForm = canTriple && (draft.mode === "tripleRed" || mustReveal);
  const fields = equipmentForm ? `<strong>${e(cards[draft.card - 1]?.[0])}</strong><p>${e(cards[draft.card - 1]?.[2])}</p>
    ${draft.card === 8 ? `<fieldset><legend>Scan value</legend>${numberTokens(draft.key)}</fieldset>` : ""}
    ${[2,7,11].includes(draft.card) ? `<fieldset><legend>Choose player${draft.card === 7 ? "(s)" : ""}</legend>${room.seats.map(seat => `<label><input type="checkbox" data-player="${e(seat.id)}" ${draft.players.includes(seat.id) ? "checked" : ""}>${e(seat.name)}</label>`).join("")}</fieldset>` : ""}`
    : `<div class="red-picks" aria-label="${draft.selected.length} of 3 wires selected">${Array.from({length:3},(_,i) => `<span class="${i < draft.selected.length ? "filled" : ""}">${image("wires/wire-red.svg")}</span>`).join("")}</div><strong class="red-warning">Pick 3 reds · One wrong wire ends the attempt</strong>`;
  return `<strong>${turn}${game.stabilizer ? " · Stabilizer armed" : ""}</strong>
    ${modeButtons ? `<div class="action-modes" role="group" aria-label="Action">${modeButtons}</div>` : ""}
    ${equipmentForm || tripleForm ? `<form id="command">${fields}${equipmentForm && draft.selected.length ? `<span>${draft.selected.length} selected</span>` : ""}${clear}<button class="primary" ${tripleForm && draft.selected.length !== 3 ? "disabled" : ""}>${tripleForm ? "Reveal chosen reds" : "Use equipment"}</button></form>` : directCut(game,draft) && !mustReveal ? clear : ""}`;
}
function missionStatus(room: RoomView, blueCuts: ReadonlyMap<number, number>): string {
  const game = room.game!;
  const rule = game.missionRules;
  if (!rule || game.phase === "won" || game.phase === "lost") return "";
  const pieces = [];
  if (rule.sequence) {
    const required = rule.sequenceCuts ?? 0;
    pieces.push(`<ol class="sequence" aria-label="Cut order · ${required} cuts per gate">${rule.sequence.map((value,index) => {
      const count = value === null ? required : blueCuts.get(value) ?? 0;
      const active = index === rule.progress && count < required;
      const state = value === null || count >= required ? "Cleared" : active ? "Open" : "Locked";
      return `<li class="gate ${state.toLowerCase()}" ${active ? 'aria-current="step"' : ""}><strong>${String.fromCharCode(65 + index)}</strong><span class="piece">${value === null ? '<span aria-label="Face down">✓</span>' : e(value)}</span>${pips(count,required)}<span>${state}</span></li>`;
    }).join("")}</ol>`);
  }
  if (rule.number !== undefined) {
    const hazard = rule.numberKind === "hazard";
    pieces.push(`<div class="piece-group"><span class="piece ${hazard ? "danger-piece" : ""}">${e(rule.number)}</span><strong>${hazard ? "Hazardous blue" : "Next equipment unlock"}</strong>${hazard ? "" : pips(blueCuts.get(rule.number) ?? 0,4)}</div>`);
  }
  if (rule.role) {
    const { playerId, name } = rule.role;
    const shortRule = name === "Rookie" ? "Failed Dual Cut = loss · No Stabilizer" : name === "Rhett Herrings" ? "Negative clues · No shared equipment" : rule.role.detail;
    pieces.push(`<div class="piece-group"><span class="tag role-token">${e(name)} · ${playerName(room,playerId)}</span><strong>${e(shortRule)}</strong></div>`);
  }
  if (rule.absence?.length) pieces.push(`<ul class="absence-pieces" aria-label="Absent at setup">${rule.absence.map(clue =>
    `<li class="piece-group"><span class="piece">≠${e(clue.value)}</span><strong>${playerName(room,clue.playerId)}</strong><span>At setup</span></li>`).join("")}</ul>`);
  if (rule.freeOrder && game.phase === "playing" && !game.activePlayerId && !game.pending) {
    pieces.push(`<div class="piece-group"><button id="claim-turn" class="primary" data-command="claimTurn" ${rule.mayClaim ? "" : "disabled"}>Snip! Claim turn</button><strong>${rule.mayClaim ? "Turn open" : "Waiting for an eligible player"}</strong></div>`);
  }
  if (rule.radar && game.phase === "playing") {
    const radar = rule.radar;
    const owner = playerName(room,game.activePlayerId);
    const stage = radar.nominee ? 2 : radar.value !== undefined ? 1 : 0;
    const canAct = game.activePlayerId === room.seatId && !game.pending && !hazardHand(game);
    pieces.push(`<div class="radar-panel stack"><div class="piece-group">${radar.value !== undefined ? `<span class="piece">${e(radar.value)}</span>` : ""}
      <ol class="radar-steps" aria-label="Radar turn">${["Scan","Nominate","Cut"].map((label,index) => `<li class="tag" ${stage === index ? 'aria-current="step"' : ""}>${label}</li>`).join("")}</ol>
      <strong>${radar.nominee ? `Cutter: ${playerName(room,radar.nominee)} · Turn owner: ${owner}` : `Turn owner: ${owner}`}</strong></div>
      ${canAct && stage === 0 ? '<button id="radar-draw" class="primary" data-command="radarDraw">Draw & scan</button>' : ""}
      ${canAct && stage === 1 ? `<div class="nominees" role="group" aria-label="Nominate a cutter">${room.seats.filter(seat => game.stands.some(stand => stand.ownerId === seat.id && stand.wires.some(wire => wire.status === "uncut"))).map(seat => {
        const match = radar.answers?.some(answer => answer.present && game.stands.some(stand => stand.id === answer.standId && stand.ownerId === seat.id));
        return `<button id="nominate-${e(seat.id)}" data-nominee="${e(seat.id)}" aria-label="Nominate ${e(seat.name)}${match ? ` · Has ${e(radar.value)}` : ""}">${avatar(room,seat.id)}${seat.id === room.seatId ? "You" : e(seat.name)}${match ? '<span class="tag good" aria-hidden="true">✓</span>' : ""}</button>`;
      }).join("")}</div>` : ""}</div>`);
  }
  if (rule.deadlock) pieces.push(`<p class="deadlock" role="alert"><strong>No legal cut</strong> · ${rule.deadlockLoses ? "Attempting a cut ends this mission." : "No pass available."}</p>`);
  return pieces.length ? `<section class="mission-status" aria-label="Mission pieces">${pieces.join("")}</section>` : "";
}
function equipment(room: RoomView, draft: Draft, blueCuts: ReadonlyMap<number, number>, yellowCuts: number): string {
  const game = room.game!;
  const scan = game.history.at(-1);
  const answers = game.phase === "playing" && !game.missionRules?.radar && scan?.event === "radar" ? scan.data.answers as RadarAnswer[] : undefined;
  return `<section><h3>Shared equipment</h3>${answers ? `<p role="status">Radar ${e(scan?.data.value)}: ${answers.map(answer => {
    const stand = game.stands.find(item => item.id === answer.standId);
    const label = stand ? `${playerName(room, stand.ownerId)} · Stand ${game.stands.filter(item => item.ownerId === stand.ownerId).indexOf(stand) + 1}` : "Stand";
    return `${label}: ${answer.present ? "Yes" : "No"}`;
  }).join("; ")}</p>` : ""}<div class="equipment">${game.equipment.length ? game.equipment.map((item,index) => {
    const id = item.card;
    const card = id === null ? null : cards[id - 1];
    const modifier = id !== null && isCutModifier(id) ? cutModifiers[id] : undefined;
    const armed = modifier === "ray" || modifier === "stabilizer" ? draft[modifier] : modifier !== undefined && draft.detector === modifier;
    const prepare = id !== null && equipmentReady(game,id) && (!modifier || (cutterId(game) === game.seatId && !game.missionRules?.radar && (id !== 9 || !game.stabilizer)));
    const blocked = id !== null && game.missionRules?.blockedEquipment?.includes(id) && !item.reusable;
    const requirements = id !== null && item.state === "locked" ? `<div class="equipment-keys" aria-label="Unlock pairs">
      <span class="piece-group"><span class="piece" title="Equipment trigger">${id === 13 ? "Y" : id}</span>${pips(id === 13 ? yellowCuts : blueCuts.get(id) ?? 0,2)}</span>
      ${item.cover !== undefined ? `<span class="piece-group cover-key"><span class="piece" title="Number cover ${e(item.cover)}">${e(item.cover)}</span>${pips(blueCuts.get(item.cover) ?? 0,2)}</span>` : ""}</div>` : "";
    return `<div class="equip ${item.state}"><details id="equipment-${index}"><summary>${image(`equipment/${card ? card[1] : "equipment-card-back"}.svg`)}${card ? `${id}. ${card[0]}` : "Hidden equipment"}<small>${item.state}${item.reusable ? " · reusable" : blocked ? " · unavailable to you" : ""}</small></summary>${item.cover !== undefined ? `<p>Number cover: ${e(item.cover)} — requires a pair in addition to its normal trigger.</p>` : ""}<p>${card ? card[2] : "Identity stays hidden until unlocked by the Number card."}</p></details>${requirements}
    ${prepare && card ? `<button type="button" id="activate-card-${id}" data-card="${id}" ${modifier ? `aria-pressed="${armed}"` : ""}>${modifier ? armed ? "Deactivate" : "Activate" : "Prepare"} ${card[0]}</button>` : ""}</div>`;
  }).join("") : "<p>No equipment in this mission.</p>"}</div></section>`;
}
function scoreTable(room: RoomView) {
  const game = room.game!;
  const rows = room.seats.map(seat => {
    const cleared = game.stands.filter(stand => stand.ownerId === seat.id)
      .flatMap(stand => stand.wires).filter(wire => wire.status !== "uncut").length;
    const events = game.history.filter(entry => entry.actorId === seat.id);
    const dual = events.filter(entry => entry.event === "dual").length;
    const misses = events.filter(entry => entry.event === "failed").length;
    const other = events.filter(entry => ["solo", "revealRed"].includes(entry.event)).length;
    return `<tr><th>${avatar(room,seat.id)} ${e(seat.name)}</th><td>${cleared}</td><td>${misses}</td><td>${dual + other}</td></tr>`;
  });
  return `<section class="panel stack"><h2>Team statistics</h2><div class="report-scroll">
    <table class="score-table"><thead><tr><th>Player</th><th>Cleared</th><th>Failed guesses</th><th>Actions</th></tr></thead>
    <tbody>${rows.join("")}</tbody></table></div><small>Cleared wires count toward their owner. Actions count recorded Dual Cut attempts, Solo Cuts and reveals. Failed guesses count logged misses, not instant losses.</small></section>`;
}

export function board(room: RoomView, draft: Draft): string {
  const game = room.game!;
  const finished = game.phase === "won" || game.phase === "lost";
  const position = (id: string) => {
    for (const stand of game.stands) {
      const index = stand.wires.findIndex(wire => wire.id === id);
      if (index >= 0) return `${playerName(room,stand.ownerId)} · stand ${game.stands.filter(item => item.ownerId === stand.ownerId).indexOf(stand) + 1} · position ${index + 1}`;
    }
    return "Unknown position";
  };
  const angle = [30,90,150,210,230,270][Math.min(5,5 - game.failureLimit + game.failures)];
  const timer = game.missionRules?.timer;
  const clock = timer ? `<div class="mission-clock"><span>Detonation in</span><strong id="countdown" role="timer" aria-label="Time remaining">${remainingTime(timer)}</strong></div>` : "";
  const outcome = game.outcome === "red" ? "An unprotected red wire was targeted." : game.outcome === "skull" ? "The failure dial reached the skull." : game.outcome === "timeout" ? "The detonation timer expired." : game.outcome === "rookie" ? "The rookie failed a Dual Cut." : game.outcome === "sequence" ? "The sequence restriction left no legal cut." : game.phase === "won" ? "Every wire is safely cleared." : "The mission ended in a loss.";
  const wires = game.stands.flatMap(stand => stand.wires);
  const blueCuts = new Map<number, number>();
  let yellowCuts = 0;
  for (const wire of wires) if (wire.status === "cut" && wire.face) {
    if (wire.face.color === "blue") {
      const key = wire.face.sortKey / 10;
      blueCuts.set(key,(blueCuts.get(key) ?? 0) + 1);
    } else if (wire.face.color === "yellow") yellowCuts++;
  }
  const progress = Array.from({length:12},(_,index) => {
    const value = index + 1;
    const count = blueCuts.get(value) ?? 0;
    const status = game.validations.includes(value) ? "done" : count >= 2 ? "half" : "";
    return `<span class="${status}">${value}<small>${count}/4</small></span>`;
  });
  const atHand = initialFakeClues(game);
  const actions = finished ? "" : controls(room,draft);
  const reset = room.hostId === room.seatId ? `<button id="reset">Return everyone to lobby</button>` : "";
  const leave = `<button id="leave">Leave room</button>`;
  const debrief = `<section class="result ${game.phase}" role="status"><div class="stack">
    <h1>${game.phase === "won" ? "Mission cleared!" : "Attempt ended"}</h1>
    <p>${outcome}</p>${game.missionRules?.clearNote ? `<p>${e(game.missionRules.clearNote)}</p>` : ""}
    <div class="row">${room.hostId === room.seatId ? `<button class="primary" id="retry">Retry · rotate Captain & redeal</button>${reset}` : "<p>Waiting for host to retry or return to lobby.</p>"}${leave}</div>
    </div>${image(`illustrations/${game.phase === "won" ? "victory" : "defeat"}.webp`)}</section>`;
  return `${clock}<section class="table-header pagehead" data-game-revision="${game.revision}">
      <div><h2>${e(mission(game.mission)?.title ?? "")}</h2><p>Mission ${game.mission} · Attempt ${room.attempt}</p></div>
      ${finished ? "" : `<div class="row">${reset}${leave}</div>`}</section>
    <details id="briefing" class="paper" ${room.seats.some(seat => !seat.connected) ? "open" : ""}>
      <summary>Mission briefing · ${room.seats.filter(seat => seat.connected).length}/${room.seats.length} online</summary>
      <p>${e(mission(game.mission)?.extraRules ?? "")}</p>${roster(room)}</details>
    ${finished ? debrief + scoreTable(room) : ""}${missionStatus(room,blueCuts)}
    <div class="board-grid ${finished ? "report" : ""}"><section class="public-board panel stack"><h3>Detonator</h3><div class="dial">${image("board/detonator-face.svg")}${image("board/detonator-needle.svg","needle").replace('class="needle"',`class="needle" style="transform:rotate(${angle}deg)"`)}</div>
      <span class="tag ${game.failures ? "bad" : "good"}">${game.failures}/${game.failureLimit} failures · skull at ${game.failureLimit}</span>
      <div><h3>Public track</h3><div class="track">${progress.join("")}</div>
      <small>${wires.filter(wire => wire.status !== "uncut").length} / ${wires.length} wires cleared</small></div><div class="markers">${game.markers.map(marker => `<span>${image(`tokens/marker-${marker.color}.svg`)}${marker.certainty === "possible" ? image("tokens/marker-uncertain.svg","uncertain") : ""}<b>${marker.sortKey / 10}</b> ${marker.certainty} ${marker.color}</span>`).join("")}</div>
      ${equipment(room,draft,blueCuts,yellowCuts)}</section>
    <div class="table">${directCut(game,draft) ? `<p class="cut-guide" role="status">${cutPrompt(game,draft)}</p>` : ""}
      <aside class="own-zone" data-scroll="own-zone"><details id="own-hand" open><summary>Your private hand · keep screen private</summary><div class="private-stands" data-scroll="private-stands">${stands(room,draft,true)}</div>${game.stands.filter(stand => stand.ownerId === room.seatId).length > 1 ? '<div class="hand-navigation"><button type="button" data-hand-direction="-1">← Stand</button><span>Own stands · scroll or tap arrows</span><button type="button" data-hand-direction="1">Stand →</button></div>' : ""}</details></aside>
      ${atHand ? actions : ""}<div class="teammates stack">${stands(room,draft,false)}</div></div>
      ${!atHand && actions ? `<section class="panel action-panel">${actions}</section>` : ""}
    </div>
    <details id="relations" class="paper"><summary>Public relations (${game.relations.length})</summary>${game.relations.map(relation => `<p>${relation.wireIds.map(position).join(relation.equal ? " = " : " ≠ ")}</p>`).join("")}</details>`;
}
