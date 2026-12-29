import { describe, expect, test } from "bun:test";
import { createGame, projectView } from "../game";
import type { GameView } from "../game/types";
import type { RoomView } from "../server/protocol";
import { Snapshots, buildCommand, freshDraft, pickWire, selectable, toggleCutModifier, escape } from "./model";
import { board, directory, lobby } from "./view";

function fixture(): RoomView {
  const state = createGame({ mission: 8, playerIds: ["a","b"], seed: 13, captainId: "a" });
  return { id: "room", hostId: "a", visibility: "public", seatId: "a", mission: 8, revision: 1, attempt: 1, seats: [{id:"a",name:"Ada <script>",connected:true},{id:"b",name:"Bee",connected:false}], game: projectView(state,"a")! };
}
function playing(): GameView { return { ...fixture().game!,phase:"playing" }; }

describe("ordered HTTP/socket snapshots",() => {
  test("older/equal revisions and stale null replies cannot roll back live state",() => {
    const state = new Snapshots();
    const observed = state.version;
    expect(state.accept(fixture())).toBe(true);
    expect(state.accept(null,observed)).toBe(false);
    expect(state.accept({...fixture(),revision:3})).toBe(true);
    expect(state.accept({...fixture(),revision:2})).toBe(false);
    expect(state.accept({...fixture(),revision:3})).toBe(false);
    expect(state.room?.revision).toBe(3);
  });
  test("leave fences delayed socket events; explicit rejoin is permitted",() => {
    const state = new Snapshots(); state.accept(fixture()); state.leave();
    expect(state.accept({...fixture(),revision:7})).toBe(false);
    expect(state.room).toBeNull();
    expect(state.enter({...fixture(),revision:8})).toBe(true);
    const observed = state.version;
    state.leave(); state.enter({...fixture(),id:"other"});
    expect(state.accept({...fixture(),revision:99},observed)).toBe(false);
    expect(state.room?.id).toBe("other");
  });
});
describe("explicit tap/keyboard command inputs",() => {
  test("clue and pending choices require explicit own option selection, even a sole choice",() => {
    const game = fixture().game!;
    expect(() => buildCommand(game,freshDraft())).toThrow();
    expect(buildCommand(game,{...freshDraft(),selected:["wire"]})).toEqual({type:"clue",wireId:"wire"});
    game.pending = {ownerId:"a",options:["only"]};
    expect(() => buildCommand(game,freshDraft())).toThrow();
    expect(() => buildCommand(game,{...freshDraft(),selected:["wrong"]})).toThrow();
    expect(buildCommand(game,{...freshDraft(),selected:["only"]})).toEqual({type:"choose",wireId:"only"});
  });
  test("dual detector variants, ray and stabilizer serialize atomically",() => {
    const game = playing();
    expect(buildCommand(game,{...freshDraft(),selected:["x"]})).toEqual({type:"dual",keys:[1],targets:["x"]});
    for (const [detector,selected] of [["double",["x","y"]],["triple",["x","y","z"]]] as const) {
      const command = buildCommand(game,{...freshDraft(),detector,selected:[...selected],ray:true,stabilizer:true});
      expect(command).toEqual({type:"dual",keys:[1,2],targets:[...selected],detector,ray:true,stabilizer:true});
    }
    const stand = game.stands.find(stand => stand.ownerId === "b")!;
    const selected = [stand.wires[0].id];
    expect(buildCommand(game,{...freshDraft(),detector:"super",selected})).toEqual({type:"dual",keys:[1],detector:"super",targets:stand.wires.filter(wire => wire.status === "uncut").map(wire => wire.id)});
    expect(() => buildCommand(game,{...freshDraft(),detector:"double",selected:["x"]})).toThrow();
    expect(buildCommand(game,{...freshDraft(),mode:"solo",key:"yellow"})).toEqual({type:"solo",key:"yellow"});
    expect(buildCommand(game,{...freshDraft(),mode:"revealRed"})).toEqual({type:"revealRed"});
  });
  test("all standalone equipment shapes and required selections",() => {
    const game = playing();
    const make = (card: number,selected: string[] = [],players: string[] = []) => buildCommand(game,{...freshDraft(),mode:"equipment",card,selected,players});
    for (const card of [1,12] as const) expect(make(card,["x","y"])).toEqual({type:"equipment",card,wireIds:["x","y"]});
    expect(make(2,["x"],["b"])).toEqual({type:"equipment",card:2,wireId:"x",teammateId:"b"});
    expect(make(4,["x"])).toEqual({type:"equipment",card:4,wireId:"x"});
    for (const card of [6,9] as const) expect(make(card)).toEqual({type:"equipment",card});
    expect(make(7,[],["a","b"])).toEqual({type:"equipment",card:7,playerIds:["a","b"]});
    expect(make(8)).toEqual({type:"equipment",card:8,value:1});
    expect(make(11,[],["b"])).toEqual({type:"equipment",card:11,playerId:"b"});
    for (const card of [1,2,4,7,11,12,3,5,10]) expect(() => make(card)).toThrow();
  });
  test("Dual and Solo start in your hand; teammate selection does not depend on hidden info",() => {
    const game = playing();
    const own = game.stands.find(stand => stand.ownerId === "a")!.wires.find(wire => wire.face?.color === "blue")!;
    const other = game.stands.find(stand => stand.ownerId === "b")!.wires[0];
    const matching = { ...own, id: "second-copy" };
    const different = { ...own, id: "different-wire", face: { color: "blue" as const, sortKey: own.face!.sortKey === 120 ? 110 : 120 } };
    game.stands[1].wires.push(matching, different);
    const key = own.face!.sortKey / 10;
    const start = freshDraft(game);
    expect(selectable(game,own.id,start)).toBe(true);
    expect(() => pickWire(game,start,other.id)).toThrow("Select a wire from your hand");
    const ready = pickWire(game,start,own.id).draft;
    expect(pickWire(game,ready,matching.id).command).toEqual({type:"solo",key});
    expect(() => pickWire(game,ready,different.id)).toThrow();
    expect(pickWire(game,ready,other.id).command).toEqual({type:"dual",keys:[key],targets:[other.id],ownWireIds:[own.id]});
    expect(pickWire(game,ready,own.id).draft.own).toEqual([]);
    game.pending = {ownerId:"b"};
    expect(selectable(game,other.id,freshDraft())).toBe(false);
    game.pending = {ownerId:"a",options:[own.id]};
    expect(selectable(game,own.id,freshDraft())).toBe(true);
    expect(selectable(game,other.id,freshDraft())).toBe(false);
  });
  test("equipment toggles before selection; ray takes two values and detector targets stay on one stand", () => {
    const game = playing();
    const own = game.stands.filter(stand => stand.ownerId === "a").flatMap(stand => stand.wires).filter(wire => wire.face?.color === "blue");
    const [one, two] = [own[0], own.find(wire => wire.face!.sortKey !== own[0].face!.sortKey)!];
    const [first, second] = game.stands.filter(stand => stand.ownerId === "b");
    const start = toggleCutModifier(toggleCutModifier(freshDraft(game),"double"),"ray");
    const primed = pickWire(game,start,one.id).draft;
    expect(() => pickWire(game,primed,first.wires[0].id)).toThrow("different value");
    const ready = pickWire(game,primed,two.id).draft;
    const next = pickWire(game,ready,first.wires[0].id);
    expect(next.command).toBeUndefined();
    expect(() => pickWire(game,next.draft,second.wires[0].id)).toThrow();
    expect(pickWire(game,next.draft,first.wires[1].id).command).toEqual({
      type:"dual", keys:[one.face!.sortKey / 10, two.face!.sortKey / 10], ownWireIds:[one.id,two.id],
      targets:first.wires.slice(0,2).map(wire => wire.id), detector:"double", ray:true,
    });
    expect(toggleCutModifier(next.draft,"ray")).toMatchObject({ray:false,detector:"double",own:[],selected:[]});
    expect(toggleCutModifier(next.draft,"double")).toMatchObject({ray:true,detector:"",own:[],selected:[]});
  });
});
describe("visible UI states and projection-only rendering",() => {
  test("lobby, directory, escaped names and presence",() => {
    const room = fixture(); room.game = null;
    expect(lobby(room)).toContain("Start mission");
    expect(lobby(room)).toContain('data-mission="19"');
    expect(lobby({...room,seatId:"b"})).not.toContain('data-mission=');
    expect(lobby({...room,id:"BB42QW"})).toContain('class="roomcode">BB42QW<');
    expect(lobby(room)).toContain("offline — seat reserved");
    expect(lobby(room)).toContain("Ada &lt;script&gt;");
    expect(lobby({...room,seatId:"b"})).not.toContain('id="start"');
    expect(directory([])).toContain("No open public rooms");
    expect(directory([])).toContain('data-create="private"');
    expect(lobby(room)).toContain('data-visibility="private"');
    expect(lobby({...room,visibility:"private"})).toContain('data-visibility="public"');
    expect(lobby({...room,seatId:"b"})).not.toContain('data-visibility=');
    expect(directory([{id:"r",hostName:"Bee",mission:1,seats:2,capacity:5}])).toContain('data-join="r"');
    expect(escape('"<&')).toBe("&quot;&lt;&amp;");
  });
  test("private/public stands, clue/hidden/cut faces, equipment and track without a history tab",() => {
    const room = fixture();
    const other = room.game!.stands.find(stand => stand.ownerId === "b")!;
    other.wires[0].info = "yellow";
    room.game!.relations = [{wireIds:[other.wires[0].id,other.wires[1].id],equal:false}];
    other.wires[1] = {...other.wires[1],status:"cut",face:{color:"blue",sortKey:120}};
    const html = board(room,freshDraft());
    expect(html).toContain("private hand"); expect(html).toContain("public view");
    expect(html).toContain("wires/wire-back.svg"); expect(html).toContain("Hidden; public clue yellow");
    expect(html).toContain("Cut blue 12"); expect(html).toContain("Public track");
    expect(html).toContain('class="relation-token" aria-hidden="true">≠');
    expect(html).toContain("different category as the preceding wire");
    expect(html).not.toContain('class="position"');
    expect(html).toContain("Shared equipment"); expect(html).not.toContain("Chronological public history");
    expect(html).not.toContain("<script>");
  });
  test("ordinary Radar shows the current result, not a history of scans",() => {
    const room = fixture(); room.game!.phase = "playing";
    const standId = room.game!.stands[0].id;
    room.game!.history.push({sequence:1,actorId:"a",event:"radar",data:{value:9,answers:[{standId,present:true}]}});
    expect(board(room,freshDraft())).toContain("Radar 9:");
    room.game!.history.push({sequence:2,actorId:"a",event:"turn",data:{playerId:"b"}});
    expect(board(room,freshDraft())).not.toContain("Radar 9:");
  });
  test("pending owner and observers have distinct controls without public option counts",() => {
    const room = fixture(); room.game!.phase = "playing";
    room.game!.pending = {ownerId:"b"};
    const observer = board(room,freshDraft());
    expect(observer).toContain("Waiting for Bee"); expect(observer).not.toContain('id="command"');
    room.game!.pending = {ownerId:"a",options:[room.game!.stands[0].wires[0].id]};
    expect(board(room,freshDraft())).toContain("Confirm selected tile");
    expect(board(room,freshDraft())).not.toContain("1 tile(s) selected");
  });
  for (const [playerCount, angles] of [[2,[210,230,270]],[3,[150,210,230,270]],[4,[90,150,210,230,270]],[5,[30,90,150,210,230,270]]] as const) {
    test(`dial reserves skull for actual loss with ${playerCount} players`,() => {
      const room = fixture();
      room.game!.failureLimit = playerCount;
      for (let failures = 0; failures <= playerCount; failures++) {
        room.game!.failures = failures;
        room.game!.phase = failures === playerCount ? "lost" : "playing";
        room.game!.outcome = failures === playerCount ? "skull" : null;
        const html = board(room,freshDraft());
        expect(html).toContain(`transform:rotate(${angles[failures]}deg)`);
        if (failures < playerCount) expect(html).not.toContain("transform:rotate(270deg)");
        if (failures === playerCount - 1) expect(html).toContain("transform:rotate(230deg)");
      }
    });
  }
  test("playing and both results expose correct actions",() => {
    const room = fixture(); room.game!.phase = "playing";
    expect(board(room,freshDraft())).toContain("Select a wire from your hand.");
    expect(board(room,freshDraft())).not.toContain("Submit action");
    for (const phase of ["won","lost"] as const) {
      room.game!.phase = phase; room.game!.outcome = phase === "won" ? "cleared" : "red";
      const html = board(room,freshDraft());
      expect(html).toContain("Team statistics");
      expect(html).toContain('id="retry"'); expect(html).not.toContain('id="command"');
      expect(html).toContain(phase === "won" ? "Mission cleared!" : "unprotected red");
    }
  });
});
