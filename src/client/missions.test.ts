import { describe, expect, test } from "bun:test";
import type { GameView } from "../game/types";
import { missionCatalog } from "../game/mission-catalog";
import type { RoomView } from "../server/protocol";
import { buildCommand, freshDraft, remainingTime, selectable } from "./model";
import { board, lobby } from "./view";

// Projection-only fixtures keep UI checks independent of engine setup and randomness.
function fixture(mission: number, missionRules: GameView["missionRules"] = {}): RoomView {
  const game: GameView = {
    revision: 1, mission, seatId: "a", phase: "playing", players: [{id:"a",doubleDetectorUsed:false},{id:"b",doubleDetectorUsed:false}],
    captainId: "a", activePlayerId: "a", stands: [
      {id:"a1",ownerId:"a",wires:[
        {id:"a-blue",status:"uncut",info:null,face:{color:"blue",sortKey:30}},
        {id:"a-blue2",status:"uncut",info:null,face:{color:"blue",sortKey:70}},
        {id:"a-red",status:"uncut",info:null,face:{color:"red",sortKey:85},hazard:true},
      ]},
      {id:"b1",ownerId:"b",wires:[
        {id:"hidden1",status:"uncut",info:null},
        {id:"hidden2",status:"uncut",info:null},
        {id:"public-blue",status:"cut",info:null,face:{color:"blue",sortKey:30}},
      ]},
    ], markers:[], equipment:[], missionRules: {revealAction:"revealRed",...missionRules}, failures:0, failureLimit:2, validations:[], relations:[], history:[], pending:null, stabilizer:false, outcome:null,
  };
  return { id:"room",hostId:"a",seatId:"a",mission,revision:1,attempt:1,seats:[{id:"a",name:"Ada",connected:true},{id:"b",name:"Bee <b>",connected:true}],game };
}
const render = (room: RoomView) => board(room,freshDraft(room.game));

describe("mission selection and public rules", () => {
  test("all 19 mission titles and descriptions come from the shared catalog", () => {
    expect(missionCatalog).toHaveLength(19);
    const room = fixture(19); room.game = null;
    const html = lobby(room);
    for (const item of missionCatalog) expect(html).toContain(`value="${item.id}"`);
    expect(html).toContain(missionCatalog[18].title);
    expect(html).toContain(missionCatalog[18].description);
    expect(render(fixture(15))).toContain(missionCatalog[14].title);
  });
  for (const mission of [9,16]) test(`mission ${mission} shows sequence, progress, blocked declarations and deadlock`, () => {
    const room = fixture(mission,{sequence:[null,7,9],sequenceCuts:mission === 9 ? 2 : 4,progress:1,blockedKeys:[9],deadlock:true});
    const html = render(room);
    expect(html).toContain('aria-current="step">B: 7');
    expect(html).toContain("A: Face down");
    expect(html).not.toContain("A: null");
    expect(html).toContain(`${mission === 9 ? 2 : 4} cuts per gate`);
    expect(html).toContain('value="9"  disabled>9 · blocked');
    expect(html).toContain("Rules deadlock");
    expect(html).not.toContain('class="result lost"');
    expect(html).toContain("Both X or Y declarations must be allowed");
    room.game!.missionRules!.blockedKeys = [1,2];
    expect(freshDraft(room.game).key).toBe(3);
  });
  test("mission 11 marks visible blue hazards without recoloring or exposing hidden faces", () => {
    const room = fixture(11,{number:3,numberKind:"hazard",blockedKeys:[3]});
    room.game!.stands[0].wires[0].hazard = true;
    room.game!.stands[1].wires[2].hazard = true;
    const html = render(room);
    expect(html).toContain("Hazardous blue value");
    expect(html).toContain('Known blue 3; hazardous');
    expect(html).toContain('Cut blue 3; hazardous');
    expect(html).toContain('wires/wire-blue.svg');
    const hidden = html.match(/<button[^>]*data-wire="hidden1"[^>]*>.*?<\/button>/)![0];
    expect(hidden).toContain('wire-back.svg');
    expect(hidden).not.toContain("hazard");
    expect(hidden).not.toContain("blue");
    room.game!.stands[0].wires[0].hazard = true;
    expect(render(room)).toContain("Known blue 3; hazardous");
  });
  test("mission 12 covers and False Bottom render and serialize without extra arguments", () => {
    const room = fixture(12);
    room.game!.equipment = [{card:13,state:"available",cover:7},{card:4,state:"locked",cover:9}];
    const html = render(room);
    expect(html).toContain("Number cover: 7");
    expect(html).toContain("in addition to its normal trigger");
    expect(html).toContain('data-card="13">Prepare False Bottom');
    expect(html).not.toContain('data-card="4"');
    expect(buildCommand(room.game!,{...freshDraft(),mode:"equipment",card:13})).toEqual({type:"equipment",card:13});
  });
  test("mission 15 hidden equipment never resolves a card identity or activation button", () => {
    const room = fixture(15,{number:7,numberKind:"unlock"});
    room.game!.equipment = [{card:null,state:"locked"},{card:4,state:"available"}];
    const html = render(room);
    expect(html).toContain("Hidden equipment");
    expect(html).toContain("equipment-card-back.svg");
    expect(html).not.toContain("undefined");
    expect(html).not.toContain('value="null"');
    expect(html).not.toContain('data-card="null"');
    expect(html).toContain('data-card="4"');
    expect(html).toContain("printed triggers do not apply");
  });
});

describe("special mission commands and restrictions", () => {
  test("mission 10 claims only through server-provided eligibility, never during choices or after loss", () => {
    const room = fixture(10,{freeOrder:true,mayClaim:true}); room.game!.activePlayerId = "";
    expect(render(room)).toContain('data-command="claimTurn" >Snip! Claim turn');
    expect(buildCommand(room.game!,{...freshDraft(),mode:"claimTurn"})).toEqual({type:"claimTurn"});
    expect(selectable(room.game!,"hidden1",freshDraft())).toBe(false);
    room.game!.missionRules!.mayClaim = false;
    expect(render(room)).toContain('data-command="claimTurn" disabled');
    room.game!.pending = {ownerId:"b"};
    expect(render(room)).not.toContain('data-command="claimTurn"');
    room.game!.pending = null; room.game!.phase = "lost"; room.game!.outcome = "timeout";
    expect(render(room)).not.toContain('data-command="claimTurn"');
  });
  test("mission 13 triple targets span own and teammate stands; exactly three unique targets required", () => {
    const room = fixture(13,{redTriple:true,revealAction:"tripleRed",absence:[{playerId:"b",value:12}]});
    const draft = {...freshDraft(),mode:"tripleRed",selected:["a-red","hidden1","hidden2"]};
    expect(buildCommand(room.game!,draft)).toEqual({type:"tripleRed",wireIds:["a-red","hidden1","hidden2"]});
    expect(selectable(room.game!,"a-blue",draft)).toBe(true);
    expect(selectable(room.game!,"hidden1",draft)).toBe(true);
    expect(selectable(room.game!,"public-blue",draft)).toBe(false);
    expect(() => buildCommand(room.game!,{...draft,selected:["a-red","hidden1"]})).toThrow();
    expect(() => buildCommand(room.game!,{...draft,selected:["a-red","a-red","hidden1"]})).toThrow();
    expect(render(room)).toContain('data-mode="tripleRed"');
    expect(render(room)).not.toContain('data-mode="revealRed"');
    expect(board(room,draft)).toContain("One wrong tile ends the attempt");
    expect(render(room)).toContain("no 12 at setup");
    expect(render(room)).toContain("not a permanent absence");
    room.game!.activePlayerId = "b";
    expect(selectable(room.game!,"hidden1",draft)).toBe(false);
    room.game!.missionRules!.redTriple = false;
    room.game!.activePlayerId = "a";
    expect(render(room)).not.toContain('data-mode="tripleRed"');
    expect(render(room)).not.toContain('data-mode="revealRed"');
  });
  test("mission 14 rookie sees failure warning but no usable Stabilizer; other player can prepare it", () => {
    const room = fixture(14,{role:{playerId:"a",name:"Rookie",detail:"A failed Dual Cut detonates; no Stabilizer."},blockedEquipment:[9]});
    room.game!.equipment = [{card:9,state:"available"}];
    const html = render(room);
    expect(html).toContain("failed Dual Cut detonates");
    expect(html).toContain("unavailable to you");
    expect(html).not.toContain('data-card="9"');
    expect(html).toMatch(/id="stabilizer"[^>]*disabled/);
    room.game!.missionRules!.role!.playerId = "b";
    room.game!.missionRules!.blockedEquipment = [];
    expect(render(room)).toContain('data-card="9"');
  });
  test("mission 17 two ordered unequal clues validate and serialize; no negative-key control for failures", () => {
    const room = fixture(17,{fakeClues:true,role:{playerId:"a",name:"Rhett",detail:"Own clues are negative; cannot activate shared equipment."},canUseEquipment:false});
    room.game!.phase = "initialClues";
    const draft = {...freshDraft(),selected:["a-blue2","a-blue"],fakeValues:[3,7] as [number,number]};
    expect(buildCommand(room.game!,draft)).toEqual({type:"fakeClues",wireIds:["a-blue2","a-blue"],values:[3,7]});
    for (const bad of [
      {...draft,selected:["a-blue"]}, {...draft,selected:["a-blue","a-blue"]},
      {...draft,selected:["a-red","a-blue"]}, {...draft,selected:["hidden1","a-blue"]},
      {...draft,fakeValues:[7,3] as [number,number]}, {...draft,fakeValues:[0,13] as [number,number]},
    ]) expect(() => buildCommand(room.game!,bad)).toThrow();
    expect(selectable(room.game!,"a-blue",draft)).toBe(true);
    expect(selectable(room.game!,"a-red",draft)).toBe(false);
    expect(render(room)).toContain('id="fakeValue0"');
    expect(render(room)).toContain('id="fakeValue1"');
    room.game!.phase = "playing";
    room.game!.equipment = [{card:6,state:"available"},{card:3,state:"available"}];
    room.game!.stands[1].wires[0].info = 7; room.game!.stands[1].wires[0].negative = true;
    const html = render(room);
    expect(html).toContain("public clue not 7");
    expect(html).toContain('class="clue negative"');
    expect(html).toContain("≠7");
    expect(html).not.toContain('data-card=');
    expect(html).not.toContain('data-mode="equipment"');
    expect(html).not.toContain("negativeKey");
    expect(selectable(room.game!,"a-blue",{...draft,mode:"equipment",card:4})).toBe(false);
    expect(html).toContain('<option value="double"');
    room.game!.pending = {ownerId:"a",options:["a-blue"]};
    expect(buildCommand(room.game!,{...draft,selected:["a-blue"]})).toEqual({type:"choose",wireId:"a-blue"});
  });
  test("mission 18 original owner scans and nominates including self, actual cutter selects and uses fixed key", () => {
    const room = fixture(18,{radar:{}});
    room.game!.equipment = [{card:8,state:"available",reusable:true}];
    expect(render(room)).toContain('data-command="radarDraw"');
    expect(render(room)).not.toContain('data-command="revealRed"');
    expect(buildCommand(room.game!,{...freshDraft(),mode:"radarDraw"})).toEqual({type:"radarDraw"});
    room.game!.missionRules!.radar = {value:7,answers:[{standId:"a1",present:true},{standId:"b1",present:false}]};
    expect(render(room)).toContain('data-nominee="a"');
    expect(render(room)).toContain('data-nominee="b"');
    expect(render(room)).toContain("Bee &lt;b&gt;");
    expect(render(room)).toContain("Stand 1: <strong>No</strong>");
    expect(buildCommand(room.game!,{...freshDraft(),mode:"nominate",players:["a"]})).toEqual({type:"nominate",playerId:"a"});
    expect(() => buildCommand(room.game!,{...freshDraft(),mode:"nominate"})).toThrow();
    room.game!.missionRules!.radar!.nominee = "b";
    expect(render(room)).toContain("Turn owner: Ada · Cutter: Bee &lt;b&gt;");
    expect(selectable(room.game!,"hidden1",freshDraft())).toBe(false);
    room.seatId = "b"; room.game!.seatId = "b";
    expect(selectable(room.game!,"a-blue",freshDraft())).toBe(true);
    expect(selectable(room.game!,"hidden1",freshDraft())).toBe(false);
    const draft = freshDraft(room.game);
    expect(draft.key).toBe(7);
    expect(buildCommand(room.game!,{...draft,key:1,selected:["a-blue"]})).toEqual({type:"dual",keys:[7],targets:["a-blue"]});
    expect(buildCommand(room.game!,{...draft,mode:"solo",key:1})).toEqual({type:"solo",key:7});
    expect(render(room)).not.toContain('data-card="8"');
    expect(render(room)).not.toContain('data-mode="equipment"');
    expect(render(room)).toContain("available · reusable");
    room.game!.pending = {ownerId:"a",options:undefined};
    expect(render(room)).not.toContain("Draw & scan");
    expect(render(room)).not.toContain('data-nominee=');
  });
  test("mission 18 an unscanned all-hazard hand must reveal instead of drawing", () => {
    const room = fixture(18,{radar:{}});
    for (const wire of room.game!.stands[0].wires) wire.hazard = true;
    expect(render(room)).toContain('data-command="revealRed"');
    expect(render(room)).not.toContain('data-command="radarDraw"');
    expect(render(room)).toContain("You must reveal it instead of scanning");
    room.game!.stands[0].wires[0].hazard = false;
    expect(render(room)).toContain('data-command="radarDraw"');
    expect(render(room)).not.toContain('data-command="revealRed"');
  });
  test("mission 18 exposes only current scan answers, not historical scans or cached earlier DOM", () => {
    const room = fixture(18,{radar:{value:7,answers:[{standId:"a1",present:true}]}});
    room.game!.history = [
      {sequence:1,actorId:"a",event:"radar",data:{oldScanSecret:"previous answer"}},
      {sequence:2,actorId:"a",event:"radarDraw",data:{oldScanSecret:"previous answer"}},
      {sequence:3,actorId:"a",event:"dual",data:{ordinaryHistory:"still visible"}},
    ];
    expect(render(room)).toContain("ordinaryHistory");
    expect(render(room)).toContain("still visible");
    expect(render(room)).not.toContain("oldScanSecret");
    expect(render(room)).not.toContain("previous answer");
    expect(render(room)).toContain("Current Radar value: <strong>7");
    room.game!.missionRules!.radar = {};
    expect(render(room)).not.toContain("Current Radar value");
    expect(render(room)).not.toContain('class="radar-answers"');
  });
});

describe("server-synchronized countdowns and terminal outcomes", () => {
  test("countdown formatting, elapsed monotonic time, reconnect and adjusted server deadlines", () => {
    const timer = {deadline:1_000_000,serverNow:100_000};
    expect(remainingTime(timer)).toBe("15:00");
    expect(remainingTime(timer,1_001)).toBe("14:59");
    expect(remainingTime(timer,-500)).toBe("15:00");
    expect(remainingTime(timer,900_001)).toBe("00:00");
    expect(remainingTime({deadline:1_000_000,serverNow:280_000})).toBe("12:00");
    expect(remainingTime({deadline:700_000,serverNow:400_000})).toBe("05:00");
    expect(remainingTime({deadline:700_000,serverNow:401_000})).toBe("04:59");
  });
  for (const mission of [10,19]) test(`mission ${mission} renders server countdown without revealing a future jump or declaring local loss`, () => {
    const room = fixture(mission,{timer:{deadline:900_000,serverNow:0}});
    expect(render(room)).toContain('id="countdown" role="timer"');
    expect(render(room)).toContain("15:00");
    expect(render(room)).not.toContain("fake-out");
    room.game!.missionRules!.timer = {deadline:600_000,serverNow:300_000};
    expect(render(room)).toContain("05:00");
    room.game!.missionRules!.timer.serverNow = 600_001;
    expect(render(room)).toContain("00:00");
    expect(render(room)).not.toContain('class="result lost"');
  });
  for (const [outcome,text] of [["timeout","detonation timer expired"],["rookie","rookie failed a Dual Cut"],["sequence","sequence restriction left no legal cut"]] as const) test(`${outcome} loss is not described as a win and stops actions`, () => {
    const room = fixture(19,{timer:{deadline:0,serverNow:0}});
    room.game!.phase = "lost"; room.game!.outcome = outcome;
    room.game!.equipment = [{card:13,state:"available"}];
    const html = render(room);
    expect(html).toContain(text);
    expect(html).not.toContain("Every wire is safely cleared");
    expect(html).not.toContain('id="command"');
    expect(html).not.toContain('data-card=');
    expect(html).toContain('id="retry"');
    expect(selectable(room.game!,"hidden1",freshDraft())).toBe(false);
  });
});
