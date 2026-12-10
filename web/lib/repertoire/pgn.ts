/**
 * PGN in and out for the repertoire, variations included. Reads any number of games, keeps every variation (nested
 * to any depth), comments, move-quality glyphs ($1-$6 or !, ?, !!, ??, !?, ?!) and Lichess's [%cal] / [%csl] arrows and
 * circles. Moves are checked with chess.js; an illegal move drops the rest of its variation and is counted in `skipped`.
 */
import { Chess } from "chess.js";
import { START_FEN } from "../importers/standard";
import type { Color } from "../engine/types";
import { emptyChapter, moveNumber, newId } from "./tree";
import { ROOT, type Chapter, type Ink, type MoveNode, type Shape } from "./types";

export interface ParsedGame {
  headers: Record<string, string>;
  /** A chapter with the game's tree (side, name and order are placeholders until `chapterFromGame`). */
  nodes: Record<string, MoveNode>;
  /** Illegal or unreadable moves that were dropped (with whatever followed them in their variation). */
  skipped: number;
}

const SUFFIX: Record<string, number> = { "!": 1, "?": 2, "!!": 3, "??": 4, "!?": 5, "?!": 6 };
const INK: Record<string, Ink> = { G: "green", R: "red", Y: "ochre", B: "blue" };
const INK_CODE: Record<Ink, string> = { green: "G", red: "R", ochre: "Y", blue: "B" };

type Token =
  | { t: "header"; key: string; value: string }
  | { t: "comment"; text: string }
  | { t: "open" }
  | { t: "close" }
  | { t: "nag"; n: number }
  | { t: "result" }
  | { t: "move"; san: string; nag?: number };

function tokenize(text: string): Token[] {
  const out: Token[] = [];
  const s = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === "\n" || c === " " || c === "\t") {
      i++;
    } else if (c === "[") {
      const end = s.indexOf("]", i);
      const body = s.slice(i + 1, end < 0 ? s.length : end);
      const m = /^\s*([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\s*$/.exec(body);
      if (m) out.push({ t: "header", key: m[1], value: m[2].replace(/\\(.)/g, "$1") });
      i = end < 0 ? s.length : end + 1;
    } else if (c === "{") {
      const end = s.indexOf("}", i);
      out.push({ t: "comment", text: s.slice(i + 1, end < 0 ? s.length : end) });
      i = end < 0 ? s.length : end + 1;
    } else if (c === ";") {
      const end = s.indexOf("\n", i);
      out.push({ t: "comment", text: s.slice(i + 1, end < 0 ? s.length : end) });
      i = end < 0 ? s.length : end + 1;
    } else if (c === "%" && (i === 0 || s[i - 1] === "\n")) {
      const end = s.indexOf("\n", i);
      i = end < 0 ? s.length : end + 1;
    } else if (c === "(") {
      out.push({ t: "open" });
      i++;
    } else if (c === ")") {
      out.push({ t: "close" });
      i++;
    } else {
      let j = i;
      while (j < s.length && !" \t\n(){};[".includes(s[j])) j++;
      if (j === i) j++;
      const word = s.slice(i, j);
      i = j;
      if (/^\$\d+$/.test(word)) out.push({ t: "nag", n: Number(word.slice(1)) });
      else if (word === "1-0" || word === "0-1" || word === "1/2-1/2" || word === "½-½" || word === "*") out.push({ t: "result" });
      else {
        // "12." "12..." "12.e4" "e4!?"
        const w = word.replace(/^\d+\.+/, "");
        if (!w) continue;
        const m = /^(.*?)([!?]{1,2})?$/.exec(w)!;
        const san = m[1].replace(/^0-0-0/, "O-O-O").replace(/^0-0/, "O-O");
        if (!san || /^\d+$/.test(san)) continue;
        if (m[2] && !SUFFIX[m[2]]) continue;
        out.push({ t: "move", san, nag: m[2] ? SUFFIX[m[2]] : undefined });
      }
    }
  }
  return out;
}

/** Comment text without [%...] commands, and the shapes found in it. */
export function parseComment(raw: string): { text: string; shapes: Shape[] } {
  const shapes: Shape[] = [];
  const text = raw
    .replace(/\[%(cal|csl)\s+([^\]]*)\]/g, (_, kind: string, list: string) => {
      for (const item of list.split(",").map((x) => x.trim())) {
        const m = /^([GRYB])([a-h][1-8])([a-h][1-8])?$/.exec(item);
        if (!m) continue;
        if (kind === "cal" && m[3]) shapes.push({ from: m[2], to: m[3], ink: INK[m[1]] });
        else if (kind === "csl") shapes.push({ from: m[2], ink: INK[m[1]] });
      }
      return " ";
    })
    .replace(/\[%[^\]]*\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return { text, shapes };
}

function startFenOf(headers: Record<string, string>): string {
  const fen = headers.FEN?.trim();
  if (!fen) return START_FEN;
  try {
    return new Chess(fen).fen();
  } catch {
    return START_FEN;
  }
}

/** Parse every game in `text`. Games without any move and without a FEN are left out. */
export function parsePgn(text: string): ParsedGame[] {
  const tokens = tokenize(text);
  const games: ParsedGame[] = [];
  let k = 0;
  while (k < tokens.length) {
    const headers: Record<string, string> = {};
    while (k < tokens.length && tokens[k].t === "header") {
      const h = tokens[k] as { key: string; value: string };
      headers[h.key] = h.value;
      k++;
    }
    const startFen = startFenOf(headers);
    const nodes: Record<string, MoveNode> = { [ROOT]: { id: ROOT, san: "", fen: startFen, children: [] } };
    let skipped = 0;
    // cur: node after the last move; prev: its parent (a variation branches from prev)
    let cur = ROOT;
    let prev: string | null = null;
    /** depth > dead: inside a variation whose moves are being dropped */
    let dead = Infinity;
    let depth = 0;
    const stack: { cur: string; prev: string | null }[] = [];
    let pending = "";
    const addComment = (id: string, raw: string) => {
      const { text: t, shapes } = parseComment(raw);
      const n = nodes[id];
      if (t) n.comment = n.comment ? `${n.comment} ${t}` : t;
      if (shapes.length) n.shapes = [...(n.shapes ?? []), ...shapes];
    };
    let sawMove = false;
    for (; k < tokens.length; k++) {
      const tok = tokens[k];
      if (tok.t === "header") break;
      if (tok.t === "result") {
        if (depth === 0) {
          k++;
          break;
        }
        continue;
      }
      if (tok.t === "open") {
        stack.push({ cur, prev });
        depth++;
        if (depth <= dead && prev !== null) {
          cur = prev;
          prev = null;
        } else if (depth <= dead) {
          dead = depth; // a variation before any move: nothing to branch from
        }
        pending = "";
        continue;
      }
      if (tok.t === "close") {
        const top = stack.pop();
        if (top) ({ cur, prev } = top);
        if (depth === dead) dead = Infinity;
        depth = Math.max(0, depth - 1);
        pending = "";
        continue;
      }
      if (depth >= dead) continue;
      if (tok.t === "comment") {
        // after a move: that move's comment; before the first move of the game: the root's; before the first move of a variation: the next move's
        if (cur === ROOT && !sawMove) addComment(ROOT, tok.text);
        else if (prev === null && stack.length) pending += ` ${tok.text}`;
        else addComment(cur, tok.text);
        continue;
      }
      if (tok.t === "nag") {
        if (cur !== ROOT && tok.n >= 1) {
          const n = nodes[cur];
          n.nags = [...new Set([...(n.nags ?? []), tok.n])];
        }
        continue;
      }
      // a move
      const parent = nodes[cur];
      let san: string;
      let fen: string;
      try {
        const c = new Chess(parent.fen);
        san = c.move(tok.san).san;
        fen = c.fen();
      } catch {
        skipped++;
        dead = depth;
        continue;
      }
      sawMove = true;
      let id = parent.children.find((c) => nodes[c].san === san);
      if (!id) {
        id = newId();
        nodes[id] = { id, san, fen, children: [] };
        parent.children.push(id);
      }
      if (tok.nag) nodes[id].nags = [...new Set([...(nodes[id].nags ?? []), tok.nag])];
      if (pending.trim()) {
        addComment(id, pending);
        pending = "";
      }
      prev = cur;
      cur = id;
    }
    if (sawMove || headers.FEN) games.push({ headers, nodes, skipped });
  }
  return games;
}

/** A chapter name for a parsed game: Lichess's ChapterName, else Event, else the players, else `fallback`. */
export function gameName(g: ParsedGame, fallback: string): string {
  const h = g.headers;
  const clean = (v?: string) => (v && v !== "?" && v !== "-" ? v.trim() : "");
  const event = clean(h.Event);
  if (clean(h.ChapterName)) return clean(h.ChapterName);
  if (clean(h.StudyName) && event.startsWith(`${clean(h.StudyName)}: `)) return event.slice(clean(h.StudyName).length + 2);
  if (event) return event;
  if (clean(h.White) || clean(h.Black)) return `${clean(h.White) || "?"} – ${clean(h.Black) || "?"}`;
  return fallback;
}

/** The side a game's repertoire is for, from Lichess's Orientation header; null when absent. */
export function gameSide(g: ParsedGame): Color | null {
  const o = g.headers.Orientation?.toLowerCase();
  return o === "white" || o === "black" ? o : null;
}

/** Copy a parsed game's tree into a new chapter (fresh node ids). */
export function chapterFromGame(g: ParsedGame, side: Color, name: string, order: number, source?: string): Chapter {
  const ch = emptyChapter(side, name, order, g.nodes[ROOT].fen);
  return { ...ch, nodes: remap(g.nodes, ROOT), ...(source ? { source } : {}) };
}

/** Merge a parsed game's tree into an existing chapter: moves already there are reused, new ones become side lines. */
export function mergeGame(ch: Chapter, g: ParsedGame): Chapter {
  if (g.nodes[ROOT].fen.split(" ").slice(0, 4).join(" ") !== ch.nodes[ROOT].fen.split(" ").slice(0, 4).join(" ")) return ch;
  const nodes = { ...ch.nodes };
  const walk = (src: string, dst: string) => {
    const s = g.nodes[src];
    const d = nodes[dst];
    if (s.comment && !d.comment) nodes[dst] = { ...nodes[dst], comment: s.comment };
    if (s.nags && !d.nags) nodes[dst] = { ...nodes[dst], nags: s.nags };
    if (s.shapes && !d.shapes) nodes[dst] = { ...nodes[dst], shapes: s.shapes };
    for (const c of s.children) {
      const sc = g.nodes[c];
      let id = nodes[dst].children.find((x) => nodes[x].san === sc.san);
      if (!id) {
        id = newId();
        nodes[id] = { id, san: sc.san, fen: sc.fen, children: [] };
        nodes[dst] = { ...nodes[dst], children: [...nodes[dst].children, id] };
      }
      walk(c, id);
    }
  };
  walk(ROOT, ROOT);
  return { ...ch, nodes, updatedAt: Date.now() };
}

function remap(src: Record<string, MoveNode>, rootId: string): Record<string, MoveNode> {
  const out: Record<string, MoveNode> = {};
  const walk = (id: string, newIdFor: string) => {
    const n = src[id];
    const kids = n.children.map((c) => ({ c, id: newId() }));
    out[newIdFor] = { ...n, id: newIdFor, children: kids.map((k) => k.id) };
    for (const k of kids) walk(k.c, k.id);
  };
  walk(rootId, ROOT);
  return out;
}

// ---- export ----

function commentText(n: MoveNode): string {
  const parts: string[] = [];
  if (n.comment) parts.push(n.comment.replace(/[{}]/g, ""));
  const circles = (n.shapes ?? []).filter((s) => !s.to);
  const arrows = (n.shapes ?? []).filter((s) => s.to);
  if (circles.length) parts.push(`[%csl ${circles.map((s) => `${INK_CODE[s.ink]}${s.from}`).join(",")}]`);
  if (arrows.length) parts.push(`[%cal ${arrows.map((s) => `${INK_CODE[s.ink]}${s.from}${s.to}`).join(",")}]`);
  return parts.length ? `{ ${parts.join(" ")} }` : "";
}

/** One chapter as a PGN game with all its variations, comments, glyphs and shapes. */
export function chapterToPgn(ch: Chapter): string {
  const root = ch.nodes[ROOT];
  const headers: [string, string][] = [
    ["Event", ch.name],
    ["Site", "Chess Canopy"],
    ["Result", "*"],
    ["Orientation", ch.side],
  ];
  if (root.fen !== START_FEN) headers.push(["SetUp", "1"], ["FEN", root.fen]);
  const out: string[] = [];
  const rc = commentText(root);
  if (rc) out.push(rc);
  const moveText = (id: string, forceNumber: boolean): string => {
    const n = ch.nodes[id];
    const { n: num, white } = moveNumber(n);
    const glyphs = (n.nags ?? []).map((x) => `$${x}`).join(" ");
    return [white ? `${num}.` : forceNumber ? `${num}...` : "", n.san, glyphs, commentText(n)].filter(Boolean).join(" ");
  };
  // Standard PGN order: main move, then its alternatives in parentheses, then the main line continues.
  const line = (parentId: string, forceNumber: boolean) => {
    let parent = ch.nodes[parentId];
    let force = forceNumber;
    while (parent.children.length) {
      const [main, ...alts] = parent.children;
      out.push(moveText(main, force));
      force = false;
      for (const a of alts) {
        out.push("(");
        out.push(moveText(a, true));
        const after = ch.nodes[a];
        if (after.children.length) line(a, !!after.comment || after.shapes !== undefined);
        out.push(")");
        force = true;
      }
      const mn = ch.nodes[main];
      if (mn.comment || mn.shapes) force = true;
      parent = mn;
    }
  };
  line(ROOT, true);
  out.push("*");
  const body = out.join(" ").replace(/\( /g, "(").replace(/ \)/g, ")");
  return `${headers.map(([k, v]) => `[${k} "${v.replace(/["\\]/g, "\\$&")}"]`).join("\n")}\n\n${body}\n`;
}
