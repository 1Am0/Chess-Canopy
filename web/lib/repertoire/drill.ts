/**
 * Drill: the board plays the opponent's moves, you find your prepared moves.
 *
 * All chapters of a side are drilled as one tree (`drillTrees`): lines that several chapters share, such as
 * 1.e4 c5 2.Nf3 in a 2...d6 and a 2...e6 chapter, are asked once. Cards belong to positions, not chapters: a card is
 * "in this position, as this side, you play this move", so a move you know from one chapter is known in every chapter
 * that reaches the same position, by whatever move order.
 *
 * Scheduling is a small SM-2 variant: a first-try answer pushes a card out (1 day, 3 days, then interval × ease), a miss
 * brings it back in ten minutes and lowers its ease.
 */
import type { Color } from "../engine/types";
import { emptyChapter, moverOf } from "./tree";
import { ROOT, type Card, type Chapter, type MoveNode } from "./types";

const DAY = 24 * 60 * 60 * 1000;
const RELEARN_MS = 10 * 60 * 1000;

/** A FEN without the move counters: the same position however it was reached. */
export const epdOf = (fen: string) => fen.split(" ").slice(0, 4).join(" ");

/** The card for playing `san` in the position `parentFen`, as `side`. */
export const cardId = (side: Color, parentFen: string, san: string) => `${side}|${epdOf(parentFen)}|${san}`;

export function newCard(side: Color, parentFen: string, san: string): Card {
  return { id: cardId(side, parentFen, san), chapterId: side, nodeId: `${epdOf(parentFen)}|${san}`, due: 0, interval: 0, ease: 2.5, reps: 0, lapses: 0 };
}

/** The card after an answer at time `now`. */
export function review(card: Card, correct: boolean, now = Date.now()): Card {
  if (!correct) {
    return { ...card, due: now + RELEARN_MS, interval: 0, ease: Math.max(1.3, card.ease - 0.2), reps: 0, lapses: card.lapses + 1 };
  }
  const interval = card.reps === 0 ? 1 : card.reps === 1 ? 3 : Math.max(card.interval + 1, Math.round(card.interval * card.ease));
  return { ...card, due: now + interval * DAY, interval, ease: Math.min(3, card.ease + 0.1), reps: card.reps + 1 };
}

export function isDue(card: Card | undefined, now = Date.now()): boolean {
  return !card || card.due <= now;
}

/** The card of `child` (a move after `parent`) when it is one of your moves, else null. */
export function cardOf(ch: Chapter, parent: MoveNode, child: MoveNode): string | null {
  return moverOf(child) === ch.side ? cardId(ch.side, parent.fen, child.san) : null;
}

/** Your distinct moves in some chapters: one card per position and move, however many chapters or move orders have it. */
export function cardIds(chapters: Chapter[]): Set<string> {
  const ids = new Set<string>();
  for (const ch of chapters)
    for (const n of Object.values(ch.nodes))
      for (const k of n.children) {
        const id = cardOf(ch, n, ch.nodes[k]);
        if (id) ids.add(id);
      }
  return ids;
}

/** How many of `ids` are due (new moves count as due). */
export function dueIn(ids: Set<string>, cards: Map<string, Card>, now = Date.now()): number {
  let n = 0;
  for (const id of ids) if (isDue(cards.get(id), now)) n++;
  return n;
}

/** Due moves of one chapter, or of several without counting shared moves twice. */
export function dueCount(chapters: Chapter | Chapter[], cards: Map<string, Card>, now = Date.now()): number {
  return dueIn(cardIds(Array.isArray(chapters) ? chapters : [chapters]), cards, now);
}

/** Due cards in the subtree under `id` (the move into `id` included). Memoised per call through `memo`. */
function dueUnder(ch: Chapter, parentId: string | null, id: string, cards: Map<string, Card>, now: number, memo: Map<string, number>): number {
  const hit = memo.get(id);
  if (hit !== undefined) return hit;
  const n = ch.nodes[id];
  const own = parentId ? cardOf(ch, ch.nodes[parentId], n) : null;
  let c = own && isDue(cards.get(own), now) ? 1 : 0;
  for (const k of n.children) c += dueUnder(ch, id, k, cards, now, memo);
  memo.set(id, c);
  return c;
}

/** Due cards anywhere below `nodeId`. */
export function dueBelow(ch: Chapter, nodeId: string, cards: Map<string, Card>, now = Date.now()): number {
  const memo = new Map<string, number>();
  return (ch.nodes[nodeId]?.children ?? []).reduce((sum, k) => sum + dueUnder(ch, nodeId, k, cards, now, memo), 0);
}

/**
 * The opponent's reply in a drill at `nodeId` (the opponent to move): among its prepared replies, one leading to the
 * most due cards (ties broken by `rand`); when nothing below is due, a random one. Null at the end of a line.
 */
export function pickReply(ch: Chapter, nodeId: string, cards: Map<string, Card>, rand = Math.random, now = Date.now()): string | null {
  const kids = ch.nodes[nodeId]?.children ?? [];
  if (!kids.length) return null;
  const memo = new Map<string, number>();
  const scored = kids.map((k) => ({ k, due: dueUnder(ch, nodeId, k, cards, now, memo) }));
  const best = Math.max(...scored.map((s) => s.due));
  const pool = best > 0 ? scored.filter((s) => s.due === best) : scored;
  return pool[Math.floor(rand() * pool.length)].k;
}

/**
 * Chapters merged into one tree by move order: a move sequence that several chapters share is one node. Node ids are
 * the moves from the start ("e4 c5 Nf3"). Children keep the first chapter's order (its main line first); notes from
 * several chapters are joined, glyphs and drawings come from the first chapter that has them. All chapters must start
 * from the same position.
 */
export function mergeTrees(chapters: Chapter[], id: string, name: string): Chapter {
  const first = chapters[0];
  const out: Chapter = { ...emptyChapter(first.side, name, 0), id };
  out.nodes = { [ROOT]: { ...first.nodes[ROOT], id: ROOT, children: [] } };
  const join = (a: string | undefined, b: string | undefined) => (!b || a?.split(" / ").includes(b) ? a : a ? `${a} / ${b}` : b);
  const walk = (ch: Chapter, src: string, dst: string) => {
    for (const k of ch.nodes[src].children) {
      const n = ch.nodes[k];
      const key = dst === ROOT ? n.san : `${dst} ${n.san}`;
      const have = out.nodes[key];
      if (!have) {
        out.nodes[key] = { id: key, san: n.san, fen: n.fen, children: [], comment: n.comment, nags: n.nags, shapes: n.shapes };
        out.nodes[dst].children.push(key);
      } else {
        have.comment = join(have.comment, n.comment);
        have.nags ??= n.nags;
        have.shapes ??= n.shapes;
      }
      walk(ch, k, key);
    }
  };
  for (const ch of chapters) {
    out.nodes[ROOT].comment = join(out.nodes[ROOT].comment, ch.nodes[ROOT].comment);
    walk(ch, ROOT, ROOT);
  }
  return out;
}

/**
 * The trees to drill for some chapters of one side: the chapters merged into one tree per start position (nearly
 * always just one, from the normal start), empty chapters left out.
 */
export function drillTrees(chapters: Chapter[], id: string, name: string): Chapter[] {
  const groups = new Map<string, Chapter[]>();
  for (const ch of chapters) {
    if (!ch.nodes[ROOT].children.length) continue;
    const k = epdOf(ch.nodes[ROOT].fen);
    groups.set(k, [...(groups.get(k) ?? []), ch]);
  }
  return [...groups.values()].map((list, i) => mergeTrees(list, i ? `${id}#${i}` : id, name));
}

/**
 * Cards from the old scheme (one per chapter move, id `chapterId:nodeId`) moved to position cards. When several land on
 * one position card, the most practised one wins. Returns the new cards and the old ids to delete.
 */
export function migrateCards(cards: Card[], chapters: Chapter[]): { cards: Card[]; stale: string[] } {
  const byId = new Map(chapters.map((c) => [c.id, c]));
  const out = new Map<string, Card>();
  const stale: string[] = [];
  for (const card of cards) {
    if (card.id.includes("|")) {
      const prev = out.get(card.id);
      if (!prev || card.reps > prev.reps) out.set(card.id, card);
      continue;
    }
    stale.push(card.id);
    const ch = byId.get(card.chapterId);
    const node = ch?.nodes[card.nodeId];
    if (!ch || !node) continue;
    const parent = Object.values(ch.nodes).find((n) => n.children.includes(node.id));
    if (!parent) continue;
    const id = cardId(ch.side, parent.fen, node.san);
    const moved: Card = { ...card, id, chapterId: ch.side, nodeId: `${epdOf(parent.fen)}|${node.san}` };
    const prev = out.get(id);
    if (!prev || moved.reps > prev.reps || (moved.reps === prev.reps && moved.due > prev.due)) out.set(id, moved);
  }
  return { cards: [...out.values()], stale };
}
