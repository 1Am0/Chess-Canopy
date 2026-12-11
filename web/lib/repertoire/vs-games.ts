import { FastBoard } from "../engine/legal";
import { sanKey } from "../engine/position-index";
import { classifyResult } from "../engine/trie";
import type { Color, Game } from "../engine/types";
import { START_FEN } from "../importers/standard";
import { ROOT, type Chapter } from "./types";

/**
 * Your games against your repertoire: each game of one colour is followed through the repertoire, position by
 * position (so move orders and chapters do not matter), until it leaves it. Where it leaves says what to do:
 *
 *   you-left    you played something else than your prepared move (learn it, or add yours)
 *   they-left   the opponent played a move you have no answer for (prepare one)
 *   end         the game went on past the end of your prep (extend the line)
 *
 * Only chapters that start from the normal starting position take part.
 */

/** Where a position is in your chapters. */
export interface Spot {
  chapterId: string;
  nodeId: string;
}

export interface Entry {
  /** You are to move here. */
  yours: boolean;
  /** Prepared moves from here: normalised SAN → SAN as written in the chapter. */
  moves: Map<string, string>;
  /** Where the position is (first chapter, in chapter order, first). */
  spots: Spot[];
}

export type Exit = "you-left" | "they-left" | "end";

export interface Stat {
  games: number;
  /** Points (win 1, draw ½). */
  points: number;
}

export interface ExitGroup {
  kind: Exit;
  /** The position where the game left. */
  key: string;
  spot: Spot;
  /** The move played there that is not prepared; for "end", the most common next move. */
  played: string | null;
  /** For "you-left": your prepared moves here. */
  prepared: string[];
  stat: Stat;
}

export interface Report {
  side: Color;
  /** Games of this colour looked at. */
  games: number;
  /** Games that reached at least one of your prepared moves. */
  inPrep: number;
  /** Your prepared moves played in a game, on average over `inPrep`. */
  avgMoves: number;
  youLeft: ExitGroup[];
  theyLeft: ExitGroup[];
  ends: ExitGroup[];
  /** Games through each position of your prep, with your score from there. */
  byKey: Map<string, Stat>;
  /** Chapter id → node id → position key, to look positions up from the tree. */
  keyOf: Map<string, Map<string, string>>;
}

export function clone(fb: FastBoard): FastBoard {
  const c = new FastBoard();
  c.b.set(fb.b);
  c.turn = fb.turn;
  c.castle = fb.castle;
  c.ep = fb.ep;
  c.kings = [fb.kings[0], fb.kings[1]];
  return c;
}

/** A position key: pieces, side to move and castling rights (en passant is left out on purpose). */
export function keyOf(fb: FastBoard): string {
  let s = "";
  for (let i = 0; i < 64; i++) s += String.fromCharCode(fb.b[i] + 80);
  return `${s}${fb.turn}${fb.castle}`;
}

const pointsOf = (result: string): number | null => {
  const r = classifyResult(result);
  return r === "win" ? 1 : r === "draw" ? 0.5 : r === "loss" ? 0 : null;
};

/** Every position of the side's chapters, keyed by position. */
export function buildIndex(chapters: Chapter[], side: Color): { index: Map<string, Entry>; keys: Map<string, Map<string, string>> } {
  const index = new Map<string, Entry>();
  const keys = new Map<string, Map<string, string>>();
  for (const ch of [...chapters].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)) {
    if (ch.side !== side || ch.nodes[ROOT].fen.split(" ").slice(0, 4).join(" ") !== START_FEN.split(" ").slice(0, 4).join(" ")) continue;
    const own = new Map<string, string>();
    keys.set(ch.id, own);
    const walk = (nodeId: string, fb: FastBoard) => {
      const k = keyOf(fb);
      own.set(nodeId, k);
      const yours = (fb.turn === 1) === (side === "white");
      let e = index.get(k);
      if (!e) index.set(k, (e = { yours, moves: new Map(), spots: [] }));
      e.spots.push({ chapterId: ch.id, nodeId });
      for (const c of ch.nodes[nodeId].children) {
        const san = ch.nodes[c].san;
        const next = clone(fb);
        if (next.playSan(san) === "illegal") continue;
        if (!e.moves.has(sanKey(san))) e.moves.set(sanKey(san), san);
        walk(c, next);
      }
    };
    walk(ROOT, new FastBoard());
  }
  return { index, keys };
}

/** Follow `games` (any colour; only `side`'s are used) through the side's chapters. */
export function compareGames(chapters: Chapter[], side: Color, games: Iterable<Game>): Report {
  const { index, keys } = buildIndex(chapters, side);
  const startKey = keyOf(new FastBoard());
  const groups = new Map<string, ExitGroup & { next?: Map<string, number> }>();
  const byKey = new Map<string, Stat>();
  let count = 0;
  let inPrep = 0;
  let movesSum = 0;

  const add = (kind: Exit, key: string, played: string | null, prepared: string[], pts: number) => {
    const id = `${kind}|${key}|${kind === "end" ? "" : (played ?? "")}`;
    let g = groups.get(id);
    if (!g) {
      const entry = index.get(key)!;
      groups.set(id, (g = { kind, key, spot: entry.spots[0], played, prepared, stat: { games: 0, points: 0 }, next: kind === "end" ? new Map() : undefined }));
    }
    g.stat.games++;
    g.stat.points += pts;
    if (g.next && played) g.next.set(played, (g.next.get(played) ?? 0) + 1);
  };

  for (const game of games) {
    if (game.color !== side) continue;
    const pts = pointsOf(game.result);
    if (pts == null) continue;
    count++;
    if (!index.has(startKey)) continue;
    const fb = new FastBoard();
    let mine = 0;
    for (let ply = 0; ; ply++) {
      const key = keyOf(fb);
      const e = index.get(key);
      if (!e) break; // cannot happen after a prepared move, but stay safe
      const s = byKey.get(key) ?? { games: 0, points: 0 };
      s.games++;
      s.points += pts;
      byKey.set(key, s);
      const san = game.moves[ply];
      if (san == null) break; // the game ended inside your prep
      if (!e.moves.size) {
        add("end", key, san, [], pts);
        break;
      }
      const hit = e.moves.get(sanKey(san));
      if (!hit) {
        add(e.yours ? "you-left" : "they-left", key, san, e.yours ? [...e.moves.values()] : [], pts);
        break;
      }
      if (fb.playSan(san) === "illegal") break;
      if (e.yours) mine++;
    }
    if (mine > 0) {
      inPrep++;
      movesSum += mine;
    }
  }

  const all = [...groups.values()].map((g) => {
    if (g.next) {
      let best: string | null = null;
      let n = 0;
      for (const [m, c] of g.next) if (c > n) [best, n] = [m, c];
      g.played = best;
      delete g.next;
    }
    return g as ExitGroup;
  });
  const sorted = (kind: Exit) => all.filter((g) => g.kind === kind).sort((a, b) => b.stat.games - a.stat.games);
  return {
    side,
    games: count,
    inPrep,
    avgMoves: inPrep ? movesSum / inPrep : 0,
    youLeft: sorted("you-left"),
    theyLeft: sorted("they-left"),
    ends: sorted("end"),
    byKey,
    keyOf: keys,
  };
}
