/**
 * Drill: the board plays the opponent's moves from your tree, you find your prepared moves. Each of your moves is a
 * card scheduled with a small SM-2 variant: a first-try answer pushes it out (1 day, 3 days, then interval × ease),
 * a miss brings it back in ten minutes and lowers its ease.
 */
import type { Color } from "../engine/types";
import { moverOf } from "./tree";
import { ROOT, type Card, type Chapter } from "./types";

const DAY = 24 * 60 * 60 * 1000;
const RELEARN_MS = 10 * 60 * 1000;

export const cardId = (chapterId: string, nodeId: string) => `${chapterId}:${nodeId}`;

export function newCard(chapterId: string, nodeId: string): Card {
  return { id: cardId(chapterId, nodeId), chapterId, nodeId, due: 0, interval: 0, ease: 2.5, reps: 0, lapses: 0 };
}

/** The card after an answer at time `now`. */
export function review(card: Card, correct: boolean, now = Date.now()): Card {
  if (!correct) {
    return { ...card, due: now + RELEARN_MS, interval: 0, ease: Math.max(1.3, card.ease - 0.2), reps: 0, lapses: card.lapses + 1 };
  }
  const interval = card.reps === 0 ? 1 : card.reps === 1 ? 3 : Math.max(card.interval + 1, Math.round(card.interval * card.ease));
  return { ...card, due: now + interval * DAY, interval, ease: Math.min(3, card.ease + 0.1), reps: card.reps + 1 };
}

/** Your moves in a chapter (the nodes that are drill cards). */
export function yourMoves(ch: Chapter, side: Color = ch.side): string[] {
  return Object.values(ch.nodes)
    .filter((n) => n.id !== ROOT && moverOf(n) === side)
    .map((n) => n.id);
}

export function isDue(card: Card | undefined, now = Date.now()): boolean {
  return !card || card.due <= now;
}

/** Due cards of a chapter (new moves count as due). */
export function dueCount(ch: Chapter, cards: Map<string, Card>, now = Date.now()): number {
  let n = 0;
  for (const id of yourMoves(ch)) if (isDue(cards.get(cardId(ch.id, id)), now)) n++;
  return n;
}

/**
 * Due cards in the subtree under `id` (its own card included). Memoised per call through `memo`.
 */
function dueUnder(ch: Chapter, id: string, cards: Map<string, Card>, now: number, memo: Map<string, number>): number {
  const hit = memo.get(id);
  if (hit !== undefined) return hit;
  const n = ch.nodes[id];
  let c = id !== ROOT && moverOf(n) === ch.side && isDue(cards.get(cardId(ch.id, id)), now) ? 1 : 0;
  for (const k of n.children) c += dueUnder(ch, k, cards, now, memo);
  memo.set(id, c);
  return c;
}

/**
 * The opponent's reply in a drill at `nodeId` (the opponent to move): among its prepared replies, one leading to the
 * most due cards (ties broken by `rand`); when nothing below is due, a random one. Null at the end of a line.
 */
export function pickReply(ch: Chapter, nodeId: string, cards: Map<string, Card>, rand = Math.random, now = Date.now()): string | null {
  const kids = ch.nodes[nodeId]?.children ?? [];
  if (!kids.length) return null;
  const memo = new Map<string, number>();
  const scored = kids.map((k) => ({ k, due: dueUnder(ch, k, cards, now, memo) }));
  const best = Math.max(...scored.map((s) => s.due));
  const pool = best > 0 ? scored.filter((s) => s.due === best) : scored;
  return pool[Math.floor(rand() * pool.length)].k;
}

/** Whether a chapter has anything due to drill (at least one of your moves due). */
export function hasDue(ch: Chapter, cards: Map<string, Card>, now = Date.now()): boolean {
  return dueUnder(ch, ROOT, cards, now, new Map()) > 0;
}

/** The chapter to drill next among `chapters`: the one with the most due cards (null when none is due). */
export function nextChapter(chapters: Chapter[], cards: Map<string, Card>, now = Date.now()): Chapter | null {
  let best: Chapter | null = null;
  let bestN = 0;
  for (const ch of chapters) {
    const n = dueCount(ch, cards, now);
    if (n > bestN) {
      best = ch;
      bestN = n;
    }
  }
  return best;
}
