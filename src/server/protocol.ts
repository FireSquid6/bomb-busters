import type { Command, GameView } from "../game";

export interface LobbySummary {
  id: string;
  hostName: string;
  mission: number;
  seats: number;
  capacity: 5;
}
export interface RoomView {
  id: string;
  hostId: string;
  seatId: string;
  mission: number;
  revision: number;
  attempt: number;
  seats: { id: string; name: string; connected: boolean }[];
  game: GameView | null;
}
export interface SessionView { name: string; room: RoomView | null }
export type RoomAction =
  | { type: "mission"; mission: number }
  | { type: "start" | "retry" | "reset" | "leave" }
  | { type: "command"; command: Command };
export interface ActionRequest {
  revision: number;
  attempt: number;
  action: RoomAction;
}
export type ServerEvent = { type: "room"; room: RoomView };
export interface ApiError { error: "invalid-request" | "unauthorized" | "conflict" | "not-found" | "capacity" }
