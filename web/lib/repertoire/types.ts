/**
 * The hand-built repertoire: per side (White / Black) a list of named chapters, each a move tree you enter yourself
 * (on the board, from PGN or from a Lichess study). Nothing here comes from your imported games.
 */
import type { Color } from "../engine/types";

/** Pen colours for arrows and circles (the board overlay's inks). */
export type Ink = "green" | "red" | "ochre" | "blue";

export interface Shape {
  /** Start square; a circle when `to` is absent or equal. */
  from: string;
  to?: string;
  ink: Ink;
}

/** PGN numeric annotation glyphs the editor offers (move quality). */
export const MOVE_NAGS = [
  { nag: 1, glyph: "!", label: "Good move" },
  { nag: 2, glyph: "?", label: "Mistake" },
  { nag: 3, glyph: "!!", label: "Brilliant move" },
  { nag: 4, glyph: "??", label: "Blunder" },
  { nag: 5, glyph: "!?", label: "Interesting move" },
  { nag: 6, glyph: "?!", label: "Dubious move" },
] as const;

export interface MoveNode {
  id: string;
  /** SAN of the move that leads here ("" for the chapter's root). */
  san: string;
  /** Position after the move (the start position for the root). */
  fen: string;
  /** Child node ids; the first one is the main line. */
  children: string[];
  comment?: string;
  nags?: number[];
  shapes?: Shape[];
}

export const ROOT = "root";

export interface Chapter {
  id: string;
  side: Color;
  name: string;
  /** Sort key within its side. */
  order: number;
  createdAt: number;
  updatedAt: number;
  /** All nodes by id, the root (id ROOT) included. */
  nodes: Record<string, MoveNode>;
  /** Where it was imported from, if anywhere (shown in the chapter list). */
  source?: string;
}

/** Spaced-repetition state of one of your moves: playing `san` in a position, as one side. */
export interface Card {
  /** `${side}|${position}|${san}`: a position card, shared by every chapter that reaches the position. */
  id: string;
  /** The side ("white" or "black"); the field keeps its old name for the database index. */
  chapterId: string;
  /** `${position}|${san}` */
  nodeId: string;
  /** Due time (ms); 0 = new, due now. */
  due: number;
  /** Days until the next review after a correct answer. */
  interval: number;
  ease: number;
  reps: number;
  lapses: number;
}
