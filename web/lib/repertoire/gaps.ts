import { FastBoard } from "../engine/legal";
import { sanKey } from "../engine/position-index";
import { classifyResult } from "../engine/trie";
import type { Color, Game } from "../engine/types";
import type { Chapter } from "./types";
import { buildIndex, clone, keyOf, type Entry } from "./vs-games";

/**
 * Unprepared lines: opponent moves that lead out of your repertoire, from the opening database (named lines, weighted
 * by how many named lines go through a move, a rough measure of how much theory and play it has) and from your own
 * games. Positions are compared, not move orders, so transpositions into your prep count as prepared.
 */

type Row = [eco: string, name: string, line: string];

export interface TheoryMove {
  san: string;
  /** Named lines through this move. */
  lines: number;
}

export interface TheoryNode {
  /** Named lines through this position. */
  lines: number;
  /** The name of the shortest named line through this position. */
  name: string;
  /** Length of that line (for picking the shortest). */
  depth: number;
  moves: Map<string, TheoryMove>;
}

export type Theory = Map<string, TheoryNode>;

export function buildTheory(rows: Row[]): Theory {
  const theory: Theory = new Map();
  for (const [, name, line] of rows) {
    const tokens = line.split(" ").filter(Boolean);
    const fb = new FastBoard();
    for (let i = 0; i <= tokens.length; i++) {
      const k = keyOf(fb);
      let n = theory.get(k);
      if (!n) theory.set(k, (n = { lines: 0, name, depth: tokens.length, moves: new Map() }));
      n.lines++;
      if (tokens.length < n.depth) [n.name, n.depth] = [name, tokens.length];
      if (i === tokens.length) break;
      const sk = sanKey(tokens[i]);
      const m = n.moves.get(sk) ?? { san: tokens[i].replace(/[+#!?]+$/, ""), lines: 0 };
      m.lines++;
      n.moves.set(sk, m);
      if (fb.playSan(tokens[i]) === "illegal") break;
    }
  }
  return theory;
}

let theoryPromise: Promise<Theory> | null = null;
/** The opening database as a position tree, built once. */
export function loadTheory(): Promise<Theory> {
  theoryPromise ??= import("../openings/openings.json").then((mod) => {
    const data = mod as unknown as { default?: { openings: Row[] }; openings?: Row[] };
    return buildTheory((data.default?.openings ?? data.openings ?? []) as Row[]);
  });
  return theoryPromise;
}

export interface Faced {
  san: string;
  games: number;
  points: number;
}

/** Moves played in your games of one colour, per position: key → normalised SAN → count and your score. */
export type FacedMap = Map<string, Map<string, Faced>>;

export function facedMoves(games: Iterable<Game>, side: Color, plies = 30): FacedMap {
  const out: FacedMap = new Map();
  for (const g of games) {
    if (g.color !== side) continue;
    const r = classifyResult(g.result);
    const pts = r === "win" ? 1 : r === "draw" ? 0.5 : r === "loss" ? 0 : null;
    if (pts == null) continue;
    const fb = new FastBoard();
    for (let i = 0; i < Math.min(plies, g.moves.length); i++) {
      const k = keyOf(fb);
      const sk = sanKey(g.moves[i]);
      let at = out.get(k);
      if (!at) out.set(k, (at = new Map()));
      const f = at.get(sk) ?? { san: g.moves[i].replace(/[+#!?]+$/, ""), games: 0, points: 0 };
      f.games++;
      f.points += pts;
      at.set(sk, f);
      if (fb.playSan(g.moves[i]) === "illegal") break;
    }
  }
  return out;
}

export interface Gap {
  /** Stable id: the side and the moves to the position after the opponent's move. */
  id: string;
  side: Color;
  /** Moves from the start up to and including the opponent's move; you are to move next. */
  sans: string[];
  /** The opponent's move. */
  move: string;
  /** Named lines through the opponent's move, and its name ("French Defense: Advance Variation"). */
  lines: number;
  name: string;
  /** The opening family ("French Defense"): gaps are worked through one family at a time. */
  family: string;
  /** Games of yours that reached it, and your score in them. */
  games: number;
  points: number;
  /** Position key after the opponent's move (where your answer is missing). */
  key: string;
}

export interface GapOptions {
  /**
   * A database move counts when it carries this many named lines and at least `minShare` of the position's lines,
   * or, whatever its size, at least `mainShare` of them (so deep main lines, with few lines left, still count).
   */
  minLines?: number;
  minShare?: number;
  mainShare?: number;
  /** A move from your games counts once you faced it this often. */
  minGames?: number;
}

const familyOf = (name: string) => name.split(":")[0].trim();

/**
 * Every opponent move, reachable through your prep, that your chapters have no answer to. With no chapters on
 * the side, Black still gets White's first moves; White gets nothing, as your first move is yours to choose.
 */
export function findGaps(chapters: Chapter[], side: Color, theory: Theory, faced: FacedMap, opts: GapOptions = {}): Gap[] {
  const minLines = opts.minLines ?? 6;
  const minShare = opts.minShare ?? 0.02;
  const mainShare = opts.mainShare ?? 0.1;
  const minGames = opts.minGames ?? 2;
  const { index } = buildIndex(chapters, side);
  const start = new FastBoard();
  const startKey = keyOf(start);
  if (!index.has(startKey)) index.set(startKey, { yours: side === "white", moves: new Map(), spots: [] } as Entry);
  const gaps: Gap[] = [];
  const seen = new Set<string>();

  const walk = (fb: FastBoard, sans: string[]) => {
    const k = keyOf(fb);
    if (seen.has(k)) return;
    seen.add(k);
    const e = index.get(k);
    if (!e) return;
    if (e.yours) {
      for (const san of e.moves.values()) {
        const next = clone(fb);
        if (next.playSan(san) !== "illegal") walk(next, [...sans, san]);
      }
      return;
    }
    const t = theory.get(k);
    const f = faced.get(k);
    const cands = new Map<string, string>();
    for (const [sk, m] of t?.moves ?? []) {
      const share = m.lines / (t?.lines || 1);
      if ((m.lines >= minLines && share >= minShare) || share >= mainShare) cands.set(sk, m.san);
    }
    for (const [sk, m] of f ?? []) if (m.games >= minGames && !cands.has(sk)) cands.set(sk, m.san);
    for (const [sk, san] of cands) {
      const next = clone(fb);
      if (next.playSan(san) === "illegal") continue;
      const prepared = e.moves.get(sk);
      if (prepared) {
        walk(next, [...sans, prepared]);
        continue;
      }
      const after = keyOf(next);
      const tn = theory.get(after);
      // a move the database has no name for (one from your games): file it under the opening it came from
      const parent = sans.length ? t?.name : undefined;
      const name = tn?.name ?? (parent ? `${familyOf(parent)} (sideline)` : "Other first moves");
      const fm = f?.get(sk);
      const path = [...sans, san];
      gaps.push({
        id: `${side}|${path.join(" ")}`,
        side,
        sans: path,
        move: san,
        lines: t?.moves.get(sk)?.lines ?? 0,
        name,
        family: familyOf(name),
        games: fm?.games ?? 0,
        points: fm?.points ?? 0,
        key: after,
      });
    }
  };
  walk(start, []);
  return gaps;
}

/** How much a gap matters: games you actually faced count most, then the amount of theory. */
export const weightOf = (g: Gap) => g.games * 20 + g.lines;

/**
 * The next gap to show. Inside the family you are working on, keep following the line you just answered (the gap
 * sharing the longest start with it), then the weightiest; when the family is done, the weightiest family next.
 */
export function nextGap(gaps: Gap[], focus: { family: string | null; last: string[] }): Gap | null {
  if (!gaps.length) return null;
  const inFamily = focus.family ? gaps.filter((g) => g.family === focus.family) : [];
  const pool = inFamily.length ? inFamily : gaps;
  const shared = (g: Gap) => {
    let i = 0;
    while (i < g.sans.length && i < focus.last.length && g.sans[i] === focus.last[i]) i++;
    return i;
  };
  const familyWeight = new Map<string, number>();
  for (const g of gaps) familyWeight.set(g.family, (familyWeight.get(g.family) ?? 0) + weightOf(g));
  return [...pool].sort(
    (a, b) =>
      (inFamily.length ? shared(b) - shared(a) : (familyWeight.get(b.family) ?? 0) - (familyWeight.get(a.family) ?? 0)) ||
      a.sans.length - b.sans.length ||
      weightOf(b) - weightOf(a),
  )[0];
}

/** Families with gaps, weightiest first. */
export function familiesOf(gaps: Gap[]): { family: string; gaps: number; weight: number }[] {
  const m = new Map<string, { family: string; gaps: number; weight: number }>();
  for (const g of gaps) {
    const f = m.get(g.family) ?? { family: g.family, gaps: 0, weight: 0 };
    f.gaps++;
    f.weight += weightOf(g);
    m.set(g.family, f);
  }
  return [...m.values()].sort((a, b) => b.weight - a.weight);
}
