import type { GameView, WireView } from "../game/types";
import type { RoomView } from "../server/protocol";
import { avatar, image, mission, roster } from "./rooms";
export { directory, lobby } from "./rooms";
import { cards, cutterId, escape as e, initialFakeClues, remainingTime, selectable, type Draft } from "./model";

const options = (values: (string | number)[], selected: string | number) => values.map(value => `<option value="${value}" ${value === selected ? "selected" : ""}>${value}</option>`).join("");
const playerName = (room: RoomView, id: string) => e(room.seats.find(seat => seat.id === id)?.name ?? "Player");
export const rules = `<details id="rules" class="rules"><summary>Rules & controls</summary><p>Cooperate to clear every wire. Keep your own faces private. Stands are sorted separately. Tap tiles to select, then submit; tap again to deselect. Keyboard: Tab to controls, Space to toggle tiles, Enter to submit a focused form. No dragging or hover required.</p><p>Captain starts: everyone places one blue clue unless the mission overrides setup. On your turn, declare an owned blue number or yellow and target a teammate (Dual Cut). Match: privately choose your own matching tile. Miss: advance the dial and clue the target. Unprotected red or skull loses. Solo Cut works only when ALL remaining tiles of a key are yours. Reveal Hazards works when your remaining hand is all hazardous; mission 13 requires identifying all three reds instead.</p><p>Double Detector: two targets on one teammate stand, once per character. Equipment 3/5 replaces it with three/all targets (blue only). Equipment 10 declares two keys. Detector owners and successful actors must explicitly confirm their private choice, even with one option. No one may interrupt pending choices.</p><p>First blue pair normally unlocks matching equipment; four copies validate that number. Mission rules can add cover requirements or replace unlock triggers. False Bottom adds equipment after its yellow trigger is satisfied. Stabilizer must be your first action; the rookie cannot use it. Rhett cannot activate shared equipment. A ≠ clue means only that the displayed value is absent at that position. Failed multivalue guesses on Rhett use the first declared key.</p><p>Mission 10: claim a turn with Snip! after the previous action resolves; no consecutive turns with three or more players while others remain. Mission 18: the turn owner scans, then nominates the actual cutter (including themselves). Only current Radar answers are shown; do not recall previous answers aloud. A deadlock warning is not permission to pass. Timers are server-authoritative; reaching zero locally does not declare an outcome.</p><p>Missions 1–19. No accounts or persistence: refresh preserves your browser seat; clearing cookies or server restart loses it. Another browser profile is a separate seat. No audio or chat.</p></details>`;

function tile(wire: WireView, index: number, game: GameView, draft: Draft): string {
  const face = wire.face;
  const value = face ? `${face.sortKey / 10}` : "?";
  const state = wire.status === "uncut" ? face ? "Known" : "Hidden" : wire.status === "cut" ? "Cut" : "Safely revealed";
  const hazard = !!face && (face.color === "red" || wire.hazard === true);
  const label = `Position ${index + 1}: ${state}${face ? ` ${face.color} ${value}` : ""}${hazard ? "; hazardous" : ""}${wire.info !== null ? `; public clue ${wire.negative ? "not " : ""}${wire.info}` : ""}`;
  return `<button type="button" class="wire ${wire.status} ${face ? "known" : "hidden"}${hazard ? " hazard" : ""}" data-wire="${e(wire.id)}" aria-label="${e(label)}" aria-pressed="${draft.selected.includes(wire.id)}" ${selectable(game, wire.id, draft) ? "" : "disabled"}>${image(`wires/wire-${face?.color ?? "back"}.svg`)}<span class="wire-value">${e(value)}</span><span class="position">${index + 1}</span>${hazard ? '<span class="hazard-label" aria-hidden="true">⚠ HAZARD</span>' : ""}${wire.info !== null ? `<span class="clue${wire.negative ? " negative" : ""}" title="Public clue: ${wire.negative ? "not equal to" : "equals"} ${e(wire.info)}">${wire.negative ? "≠" : ""}${e(wire.info === "yellow" ? "Y" : wire.info)}</span>` : ""}${wire.status !== "uncut" ? `<span class="cut-label">${wire.status === "cut" ? "CUT" : "SAFE"}</span>` : ""}</button>`;
}
function stands(room: RoomView, draft: Draft, own: boolean): string {
  const game = room.game!;
  return game.stands.filter(stand => (stand.ownerId === room.seatId) === own).map(stand => {
    const seat = room.seats.find(seat => seat.id === stand.ownerId)!;
    const player = game.players.find(player => player.id === stand.ownerId)!;
    const used = player.doubleDetectorUsed;
    const active = cutterId(game) === seat.id && game.phase === "playing";
    const radar = game.missionRules?.radar;
    const canToggle = own && active && !game.pending && !used && (!radar || radar.nominee);
    const number = game.stands.filter(item => item.ownerId === seat.id).indexOf(stand) + 1;
    const left = stand.wires.filter(wire => wire.status === "uncut").length;
    return `<section class="rack stand ${own ? "own" : ""}">
      <div class="rack-head">${avatar(room,seat.id)}
        <button class="personal" data-double="${e(stand.id)}" aria-label="Double Detector ${used ? "used" : "ready"}" aria-pressed="${own && draft.mode === "dual" && draft.detector === "double"}" ${canToggle ? "" : "disabled"}>${used ? "Used" : image("characters/double-detector.svg") + "×2"}</button>
        <div><strong>${e(seat.name)} ${seat.id === game.captainId ? "♛ Captain" : ""}</strong>
        <small>Stand ${number} · ${own ? "private hand" : "public view"}${seat.connected ? "" : " · Offline"}</small></div>
        <span class="tag ${active ? "good" : ""}">${active ? "Turn · " : ""}${left} left</span></div>
      <div class="wires" data-scroll="${e(stand.id)}" aria-label="${e(seat.name)} stand">${stand.wires.map((wire,index) => tile(wire,index,game,draft)).join("")}</div></section>`;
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
    return mine ? `<form id="command" class="prompt"><strong>${game.pending ? "Private choice: select a highlighted tile" : fake ? "Your setup: select two own non-red tiles for fake clues" : "Your setup: select one own blue tile for a public clue"}</strong><p>${game.pending ? "Only you can see which choices are eligible. Confirm explicitly." : fake ? "Select in order: first tile → clue 1, second tile → clue 2. Each clue must differ from its tile’s actual value." : "One clue per eligible player, Captain first."}</p>${fake ? draft.fakeValues.map((value,index) => `<label>Fake clue ${index + 1} <select id="fakeValue${index}">${options(Array.from({length:12},(_,i) => i + 1),value)}</select></label>`).join("") : ""}<button>${fake ? "Confirm two fake clues" : "Confirm selected tile"}</button></form>` : `<p class="prompt">Waiting for ${playerName(room,game.activePlayerId)} to place an initial clue.</p>`;
  }
  const canEquip = rule?.canUseEquipment !== false;
  const blocked = (card: number) => !!rule?.blockedEquipment?.includes(card);
  const available = (card: number) => canEquip && !blocked(card) && game.equipment.some(item => item.card === card && item.state === "available" && !item.reusable);
  const radar = rule?.radar;
  if (radar && !radar.nominee) {
    if (game.activePlayerId !== room.seatId) return `<p class="prompt">Waiting for ${playerName(room,game.activePlayerId)} to ${radar.value === undefined ? "scan" : "nominate a cutter"}.</p>`;
    const hand = game.stands.filter(stand => stand.ownerId === room.seatId).flatMap(stand => stand.wires).filter(wire => wire.status === "uncut");
    const mustReveal = hand.length > 0 && hand.every(wire => wire.face && (wire.face.color === "red" || wire.hazard === true));
    return radar.value === undefined ? `<div class="prompt">${mustReveal ? '<p>Your remaining hand is all hazardous. You must reveal it instead of scanning.</p><button data-command="revealRed">Reveal all-hazard hand</button>' : '<p>Your turn: draw a Number card and scan.</p><button data-command="radarDraw">Draw & scan</button>'}</div>` : `<div class="prompt"><p>Nominate a cutter for ${e(radar.value)} (including yourself).</p>${room.seats.map(seat => `<button data-nominee="${e(seat.id)}">Nominate ${e(seat.name)}</button>`).join(" ")}</div>`;
  }
  const actor = cutterId(game) === room.seatId;
  const keySelect = (id: string, value: string | number) => `<select id="${id}" ${radar?.value !== undefined ? "disabled" : ""}>${[1,2,3,4,5,6,7,8,9,10,11,12,"yellow"].map(key => `<option value="${key}" ${key === (radar?.value ?? value) ? "selected" : ""} ${rule?.blockedKeys?.includes(key as number | "yellow") ? "disabled" : ""}>${key}${rule?.blockedKeys?.includes(key as number | "yellow") ? " · blocked" : ""}</option>`).join("")}</select>`;
  const revealAction = rule?.revealAction ?? "revealRed";
  const standalone = game.equipment.filter(item => item.card !== null && ![3,5,10].includes(item.card) && !item.reusable);
  const hasEquipment = !radar && standalone.some(item => available(item.card!));
  const modes = [["dual","Dual Cut"],["solo","Solo Cut"]];
  if (!radar && revealAction === "revealRed") modes.push(["revealRed","Reveal all-hazard hand"]);
  if (!radar && revealAction === "tripleRed" && rule?.redTriple !== false) modes.push(["tripleRed","Identify all three reds"]);
  if (hasEquipment) modes.push(["equipment","Use equipment"]);
  const modeButtons = modes.map(([value,label]) => `<button type="button" id="mode-${value}" data-mode="${value}" aria-pressed="${draft.mode === value}">${label}</button>`).join("");
  const waiting = !actor && !hasEquipment;
  const turn = actor ? "Your turn" : game.activePlayerId ? `${playerName(room,cutterId(game))}’s turn` : "Awaiting claim";
  const maySubmit = draft.mode === "equipment" ? available(draft.card) : actor;
  return `${rule?.freeOrder && !game.activePlayerId ? `<div class="prompt"><p>Awaiting turn claim. No consecutive turns with 3+ players while others remain.</p><button data-command="claimTurn" ${rule.mayClaim ? "" : "disabled"}>Snip! Claim turn</button></div>` : ""}<form id="command"><strong>${turn}${game.stabilizer ? " · Stabilizer armed" : ""}</strong>
    <div id="mode" class="action-modes" role="group" aria-label="Action" tabindex="-1">${actor ? modeButtons : waiting ? "Waiting for the next action." : "Any-time equipment only"}</div>
    <div class="command-fields" ${waiting ? "hidden" : ""}><div class="fields">${draft.mode === "dual" || draft.mode === "solo" || (draft.mode === "equipment" && draft.card === 8) ? `<label>Declare ${keySelect("key",draft.key)}</label>` : ""}${draft.mode === "dual" ? `<label>Detector <select id="detector"><option value="">None · 1 target</option>${[["double","Double · 2 targets",!game.players.find(player => player.id === room.seatId)?.doubleDetectorUsed],["triple","Triple · 3 targets",available(3)],["super","Super · entire stand",available(5)]].map(([value,label,enabled]) => `<option value="${value}" ${draft.detector === value ? "selected" : ""} ${enabled ? "" : "disabled"}>${label}</option>`).join("")}</select></label>${!radar ? `<label><input type="checkbox" id="ray" ${draft.ray ? "checked" : ""} ${available(10) ? "" : "disabled"}> X or Y ray</label>${draft.ray ? `<label>Second key ${keySelect("secondKey",draft.secondKey)}</label>` : ""}<label><input type="checkbox" id="stabilizer" ${draft.stabilizer ? "checked" : ""} ${available(9) ? "" : "disabled"}> Stabilizer${blocked(9) ? " · unavailable to you" : ""}</label>` : ""}` : ""}${draft.mode === "equipment" && hasEquipment ? `<label>Card <select id="card">${standalone.map(item => `<option value="${item.card}" ${draft.card === item.card ? "selected" : ""} ${available(item.card!) ? "" : "disabled"}>${item.card}. ${cards[item.card! - 1][0]} · ${item.state}</option>`).join("")}</select></label><p>${e(cards[draft.card - 1]?.[2] ?? "Choose an available card.")}</p>${[2,7,11].includes(draft.card) ? `<fieldset><legend>Choose player${draft.card === 7 ? "(s)" : ""}</legend>${room.seats.map(seat => `<label><input type="checkbox" data-player="${e(seat.id)}" ${draft.players.includes(seat.id) ? "checked" : ""}>${e(seat.name)}</label>`).join("")}</fieldset>` : ""}` : ""}</div><div class="submit-row"><span>${draft.selected.length} tile(s) selected</span><button type="button" id="clear" class="secondary">Clear selection</button><button class="primary" ${maySubmit ? "" : "disabled"}>Submit action</button></div><p class="hint">${draft.mode === "tripleRed" ? "Select exactly three uncut tiles across any stands, including your own. One wrong tile ends the attempt." : draft.mode === "dual" ? "Select teammate targets on a single stand. Super: select one tile to target all uncut tiles there. Own matching tile is chosen privately after success." : "Only the server decides legality. Rejected actions consume nothing."}</p></div></form>`;
}
function missionStatus(room: RoomView): string {
  const game = room.game!;
  const rule = game.missionRules;
  if (!rule || !(rule.sequence || rule.number !== undefined || rule.role || rule.absence?.length || rule.radar || rule.deadlock)) return "";
  return `<section class="paper mission-status"><h3>Mission rules</h3>${rule.sequence ? `<p>Sequence · ${e(rule.sequenceCuts ?? "Required")} cuts per gate; other values are free.</p><ol class="sequence">${rule.sequence.map((value,index) => `<li ${index === rule.progress ? 'aria-current="step"' : ""}>${String.fromCharCode(65 + index)}: ${value === null ? "Face down" : e(value)}${index === rule.progress ? " · current gate" : ""}</li>`).join("")}</ol>` : ""}${rule.blockedKeys?.length ? `<p>Blocked cut values: ${rule.blockedKeys.map(e).join(", ")}. Both X or Y declarations must be allowed.</p>` : ""}${rule.number !== undefined ? `<p>${rule.numberKind === "hazard" ? "Hazardous blue value" : "Current Number card"}: <strong>${e(rule.number)}</strong>${rule.numberKind === "hazard" ? " — treat as red, retain blue artwork and sorting." : rule.numberKind === "unlock" ? " — cut all four to reveal the next hidden equipment card; printed triggers do not apply." : ""}</p>` : ""}${rule.role ? `<p>${e(rule.role.name)}: <strong>${playerName(room,rule.role.playerId)}</strong> — ${e(rule.role.detail)}</p>` : ""}${rule.absence?.map(clue => `<p>${playerName(room,clue.playerId)}: no ${e(clue.value)} at setup (not a permanent absence after exchanges).</p>`).join("") ?? ""}${rule.radar ? `<p>Turn owner: ${playerName(room,game.activePlayerId)}${rule.radar.nominee ? ` · Cutter: ${playerName(room,rule.radar.nominee)}` : " · awaiting scan/nomination"}. Next turn follows the original turn owner.</p>${rule.radar.value !== undefined ? `<p>Current Radar value: <strong>${e(rule.radar.value)}</strong></p>` : ""}${rule.radar.answers ? `<ul class="radar-answers">${rule.radar.answers.map(answer => { const stand = game.stands.find(stand => stand.id === answer.standId); return `<li>${stand ? `${playerName(room,stand.ownerId)} · Stand ${game.stands.filter(item => item.ownerId === stand.ownerId).indexOf(stand) + 1}` : "Stand"}: <strong>${answer.present ? "Yes" : "No"}</strong></li>`; }).join("")}</ul>` : ""}<p>Only current scan answers are shown. Do not recall previous Radar results aloud.</p>` : ""}${rule.deadlock ? `<p class="deadlock" role="alert">Rules deadlock: no legal cut is available. ${rule.deadlockLoses ? "Attempting a cut with this hand ends the mission." : "No automatic pass or loss is assumed."}</p>` : ""}</section>`;
}
function equipment(room: RoomView): string {
  const game = room.game!;
  const ready = game.phase === "playing" && !game.pending && game.missionRules?.canUseEquipment !== false;
  return `<section><h3>Shared equipment</h3><div class="equipment">${game.equipment.length ? game.equipment.map((item,index) => {
    const card = item.card === null ? null : cards[item.card - 1];
    const prepare = ready && item.state === "available" && !item.reusable && (item.card === null || !game.missionRules?.blockedEquipment?.includes(item.card));
    return `<details id="equipment-${index}" class="equip ${item.state}"><summary>${image(`equipment/${card ? card[1] : "equipment-card-back"}.svg`)}${card ? `${item.card}. ${card[0]}` : "Hidden equipment"}<small>${item.state}${item.reusable ? " · reusable" : ""}</small></summary>${item.cover !== undefined ? `<p>Number cover: ${e(item.cover)} — requires a pair in addition to its normal trigger.</p>` : ""}<p>${card ? card[2] : "Identity stays hidden until unlocked by the Number card."}</p>${prepare && card ? `<button data-card="${item.card}">Prepare ${card[0]}</button>` : ""}</details>`;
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
  const name = (id: string | null) => room.seats.find(seat => seat.id === id)?.name ?? "Table";
  const historyValue = (value: unknown): unknown => {
    if (typeof value === "string") {
      const seat = room.seats.find(seat => seat.id === value);
      if (seat) return seat.name;
      for (const stand of game.stands) { const index = stand.wires.findIndex(wire => wire.id === value); if (index >= 0) return `${name(stand.ownerId)} · stand ${game.stands.filter(item => item.ownerId === stand.ownerId).indexOf(stand) + 1} · current position ${index + 1} [${value}]`; }
    }
    if (Array.isArray(value)) return value.map(historyValue);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key,item]) => [key,historyValue(item)]));
    return value;
  };
  const angle = [30,90,150,210,230,270][Math.min(5,5 - game.failureLimit + game.failures)];
  const timer = game.missionRules?.timer;
  const clock = timer ? `<div class="mission-clock">Time remaining <strong id="countdown" role="timer" aria-label="Time remaining">${remainingTime(timer)}</strong></div>` : "";
  const outcome = game.outcome === "red" ? "An unprotected red wire was targeted." : game.outcome === "skull" ? "The failure dial reached the skull." : game.outcome === "timeout" ? "The detonation timer expired." : game.outcome === "rookie" ? "The rookie failed a Dual Cut." : game.outcome === "sequence" ? "The sequence restriction left no legal cut." : game.phase === "won" ? "Every wire is safely cleared." : "The mission ended in a loss.";
  // Radar answers are turn-local; do not reconstruct earlier scans from public history.
  const history = game.missionRules?.radar ? game.history.filter(entry => !["radar","radarDraw"].includes(entry.event)) : game.history;
  const wires = game.stands.flatMap(stand => stand.wires);
  const progress = Array.from({length:12},(_,index) => {
    const value = index + 1;
    const count = wires.filter(wire => wire.status === "cut" && wire.face?.color === "blue" && wire.face.sortKey === value * 10).length;
    const status = game.validations.includes(value) ? "done" : count >= 2 ? "half" : "";
    return `<span class="${status}">${value}<small>${count}/4</small></span>`;
  });
  const reset = room.hostId === room.seatId ? `<button id="reset">Return everyone to lobby</button>` : "";
  const debrief = `<section class="result ${game.phase}" role="status"><div class="stack">
    <div class="eyebrow">Mission debrief</div><h1>${game.phase === "won" ? "Mission cleared!" : "Attempt ended"}</h1>
    <p>${outcome}</p>${game.missionRules?.clearNote ? `<p>${e(game.missionRules.clearNote)}</p>` : ""}
    <div class="row">${room.hostId === room.seatId ? `<button class="primary" id="retry">Retry · rotate Captain & redeal</button>${reset}` : "<p>Waiting for host to retry or return to lobby.</p>"}</div>
    </div>${image(`illustrations/${game.phase === "won" ? "victory" : "defeat"}.webp`)}</section>`;
  return `${clock}<section class="table-header pagehead" data-game-revision="${game.revision}">
      <div><div class="eyebrow">Mission ${game.mission} · Attempt ${room.attempt}</div><h2>${e(mission(game.mission)?.title ?? "")}</h2></div>
      ${finished ? "" : reset}</section>
    <details id="briefing" class="paper" ${room.seats.some(seat => !seat.connected) ? "open" : ""}>
      <summary>Mission briefing · ${room.seats.filter(seat => seat.connected).length}/${room.seats.length} online</summary>
      <p>${e(mission(game.mission)?.description ?? "")}</p>${roster(room)}</details>
    ${finished ? debrief + scoreTable(room) : ""}${missionStatus(room)}
    <div class="board-grid ${finished ? "report" : ""}"><section class="public-board panel stack"><h3>Detonator</h3><div class="dial">${image("board/detonator-face.svg")}${image("board/detonator-needle.svg","needle").replace('class="needle"',`class="needle" style="transform:rotate(${angle}deg)"`)}</div>
      <span class="tag ${game.failures ? "bad" : "good"}">${game.failures}/${game.failureLimit} failures · skull at ${game.failureLimit}</span>
      <div><h3>Public track</h3><div class="track">${progress.join("")}</div>
      <small>${wires.filter(wire => wire.status !== "uncut").length} / ${wires.length} wires cleared</small></div><div class="markers">${game.markers.map(marker => `<span>${image(`tokens/marker-${marker.color}.svg`)}${marker.certainty === "possible" ? image("tokens/marker-uncertain.svg","uncertain") : ""}<b>${marker.sortKey / 10}</b> ${marker.certainty} ${marker.color}</span>`).join("")}</div>
      ${equipment(room)}</section>
    <div class="table"><div class="teammates stack">${stands(room,draft,false)}</div>
      <aside class="own-zone" data-scroll="own-zone"><details id="own-hand" open><summary>Your private hand · keep screen private</summary><div class="private-stands" data-scroll="private-stands">${stands(room,draft,true)}</div>${game.stands.filter(stand => stand.ownerId === room.seatId).length > 1 ? '<div class="hand-navigation"><button type="button" data-hand-direction="-1">← Stand</button><span>Own stands · scroll or tap arrows</span><button type="button" data-hand-direction="1">Stand →</button></div>' : ""}</details></aside></div>
      ${finished ? "" : `<section class="panel action-panel"><div class="eyebrow">Actions</div>${controls(room,draft)}</section>`}
    </div>
    <details id="relations" class="paper"><summary>Public relations (${game.relations.length})</summary>${game.relations.map(relation => `<p>${e(JSON.stringify(historyValue(relation.wireIds)))} ${relation.equal ? "=" : "≠"}</p>`).join("")}</details><details id="history" class="paper"><summary>Chronological public history (${history.length})</summary>${game.missionRules?.radar ? "<p>Previous Radar scans are omitted; ordinary action history remains visible.</p>" : ""}<ol class="history">${history.map(entry => `<li><strong>${e(name(entry.actorId))} · ${e(entry.event)}</strong><pre>${e(JSON.stringify(historyValue(entry.data),null,2))}</pre></li>`).join("")}</ol><p>Positions shown here refer to the current stand layout. Exchange events can shift positions; history retains the public wire identities.</p></details>`;
}
