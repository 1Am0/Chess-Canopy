/** Pure operations on a chapter's move tree. Every function returns a new Chapter (nodes are never mutated). */
import { Chess } from "chess.js";
import { START_FEN } from "../importers/standard";
import type { Color } from "../engine/types";
import { ROOT, type Chapter, type MoveNode, type Shape } from "./types";

let seq = 0;
export function newId(): string {
  seq = (seq + 1) % 1e6;
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}${seq.toString(36)}`;
}

export function emptyChapter(side: Color, name: string, order: number, startFen = START_FEN): Chapter {
  const now = Date.now();
  return { id: newId(), side, name, order, createdAt: now, updatedAt: now, nodes: { [ROOT]: { id: ROOT, san: "", fen: startFen, children: [] } } };
}

function touch(ch: Chapter, nodes: Record<string, MoveNode>): Chapter {
  return { ...ch, nodes, updatedAt: Date.now() };
}

/** The colour that made the move leading to `node` ("white" when black is to move after it). */
export function moverOf(node: MoveNode): Color {
  return node.fen.split(" ")[1] === "b" ? "white" : "black";
}

/** Legal SAN of `san` in `fen`, or null. */
export function legal(fen: string, san: string): { san: string; fen: string; from: string; to: string } | null {
  try {
    const c = new Chess(fen);
    const m = c.move(san);
    return { san: m.san, fen: c.fen(), from: m.from, to: m.to };
  } catch {
    return null;
  }
}

/**
 * Play `san` after `parentId`: reuses the child with the same move, else adds one (as the main line when the parent
 * had none, otherwise as a side line). Returns null for an illegal move.
 */
export function addMove(ch: Chapter, parentId: string, san: string): { chapter: Chapter; id: string } | null {
  const parent = ch.nodes[parentId];
  if (!parent) return null;
  const m = legal(parent.fen, san);
  if (!m) return null;
  const existing = parent.children.find((c) => ch.nodes[c]?.san === m.san);
  if (existing) return { chapter: ch, id: existing };
  const id = newId();
  const nodes = { ...ch.nodes, [id]: { id, san: m.san, fen: m.fen, children: [] }, [parentId]: { ...parent, children: [...parent.children, id] } };
  return { chapter: touch(ch, nodes), id };
}

/** Add a whole line of SAN moves after `parentId`; stops at the first illegal move. */
export function addLine(ch: Chapter, parentId: string, sans: string[]): { chapter: Chapter; id: string; added: number } {
  let cur = parentId;
  let chapter = ch;
  let added = 0;
  for (const san of sans) {
    const r = addMove(chapter, cur, san);
    if (!r) break;
    chapter = r.chapter;
    cur = r.id;
    added++;
  }
  return { chapter, id: cur, added };
}

/** Node ids from the root (excluded) down to `id` (included). */
export function pathTo(ch: Chapter, id: string): string[] {
  const parent = parentMap(ch);
  const out: string[] = [];
  let cur: string | undefined = id;
  while (cur && cur !== ROOT) {
    out.push(cur);
    cur = parent.get(cur);
  }
  return out.reverse();
}

export function parentMap(ch: Chapter): Map<string, string> {
  const m = new Map<string, string>();
  for (const n of Object.values(ch.nodes)) for (const c of n.children) m.set(c, n.id);
  return m;
}

/** The main line continuing from `id` (excluded). */
export function mainlineFrom(ch: Chapter, id: string): string[] {
  const out: string[] = [];
  let cur = ch.nodes[id];
  while (cur && cur.children.length) {
    const next = cur.children[0];
    out.push(next);
    cur = ch.nodes[next];
  }
  return out;
}

/** Remove `id` and everything after it. */
export function deleteNode(ch: Chapter, id: string): Chapter {
  if (id === ROOT) return ch;
  const parentId = parentMap(ch).get(id);
  if (!parentId) return ch;
  const nodes = { ...ch.nodes };
  const stack = [id];
  while (stack.length) {
    const n = nodes[stack.pop()!];
    if (!n) continue;
    stack.push(...n.children);
    delete nodes[n.id];
  }
  nodes[parentId] = { ...nodes[parentId], children: nodes[parentId].children.filter((c) => c !== id) };
  return touch(ch, nodes);
}

/** Make `id` the main line among its siblings. */
export function promote(ch: Chapter, id: string): Chapter {
  const parentId = parentMap(ch).get(id);
  if (!parentId) return ch;
  const p = ch.nodes[parentId];
  if (p.children[0] === id) return ch;
  return touch(ch, { ...ch.nodes, [parentId]: { ...p, children: [id, ...p.children.filter((c) => c !== id)] } });
}

export function setComment(ch: Chapter, id: string, comment: string): Chapter {
  const n = ch.nodes[id];
  if (!n) return ch;
  const c = comment.trim() ? comment : undefined;
  return touch(ch, { ...ch.nodes, [id]: { ...n, comment: c } });
}

/** Set (or clear, when it is already set) a move-quality glyph; move-quality glyphs are exclusive. */
export function toggleNag(ch: Chapter, id: string, nag: number): Chapter {
  const n = ch.nodes[id];
  if (!n || id === ROOT) return ch;
  const had = n.nags?.includes(nag);
  const rest = (n.nags ?? []).filter((x) => x > 6);
  const nags = had ? rest : [nag, ...rest];
  return touch(ch, { ...ch.nodes, [id]: { ...n, nags: nags.length ? nags : undefined } });
}

/** Toggle an arrow (from ≠ to) or a circle (from = to) on a node; same squares in another ink recolour it. */
export function toggleShape(ch: Chapter, id: string, shape: Shape): Chapter {
  const n = ch.nodes[id];
  if (!n) return ch;
  const to = shape.to && shape.to !== shape.from ? shape.to : undefined;
  const same = (s: Shape) => s.from === shape.from && (s.to && s.to !== s.from ? s.to : undefined) === to;
  const cur = n.shapes ?? [];
  const hit = cur.find(same);
  const next = hit && hit.ink === shape.ink ? cur.filter((s) => !same(s)) : [...cur.filter((s) => !same(s)), { from: shape.from, ...(to ? { to } : {}), ink: shape.ink }];
  return touch(ch, { ...ch.nodes, [id]: { ...n, shapes: next.length ? next : undefined } });
}

export function clearShapes(ch: Chapter, id: string): Chapter {
  const n = ch.nodes[id];
  if (!n?.shapes) return ch;
  return touch(ch, { ...ch.nodes, [id]: { ...n, shapes: undefined } });
}

/** Number of your moves (nodes made by `side`) in the chapter. */
export function countMoves(ch: Chapter, side: Color): number {
  let n = 0;
  for (const node of Object.values(ch.nodes)) if (node.id !== ROOT && moverOf(node) === side) n++;
  return n;
}

/** Number of lines (leaves) in the chapter. */
export function countLines(ch: Chapter): number {
  let n = 0;
  for (const node of Object.values(ch.nodes)) if (node.id !== ROOT && node.children.length === 0) n++;
  return n;
}

/** Fullmove number and side of the move leading to `node`, e.g. "3." or "3…". */
export function moveNumber(node: MoveNode): { n: number; white: boolean } {
  const parts = node.fen.split(" ");
  const full = Number(parts[5]) || 1;
  const white = parts[1] === "b"; // white just moved
  return { n: white ? full : full - 1, white };
}
