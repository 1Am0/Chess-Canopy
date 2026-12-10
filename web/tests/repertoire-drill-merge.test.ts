import { describe, expect, it } from "vitest";
import { chapterFromGame, parsePgn } from "@/lib/repertoire/pgn";
import { cardIds, dueCount, drillTrees, migrateCards, newCard, cardId } from "@/lib/repertoire/drill";
import { pathTo } from "@/lib/repertoire/tree";
import { ROOT, type Card, type Chapter } from "@/lib/repertoire/types";

const chapter = (pgn: string, name: string, order = 0): Chapter => chapterFromGame(parsePgn(`${pgn} *`)[0], "white", name, order);
const d6 = chapter("1. e4 c5 2. Nf3 d6 3. c3 Nf6 4. e5", "d6");
const e6 = chapter("1. e4 c5 2. Nf3 e6 3. c3 d5 { e6 note } 4. exd5", "e6", 1);

describe("one drill tree per side", () => {
  it("merges shared lines so they are asked once", () => {
    const [tree] = drillTrees([d6, e6], "drill:side", "All white chapters");
    const nf3 = tree.nodes["e4 c5 Nf3"];
    expect(tree.nodes[ROOT].children).toEqual(["e4"]);
    expect(nf3.children).toEqual(["e4 c5 Nf3 d6", "e4 c5 Nf3 e6"]);
    expect(pathTo(tree, "e4 c5 Nf3 e6 c3 d5").length).toBe(6);
    expect(tree.nodes["e4 c5 Nf3 e6 c3 d5"].comment).toBe("e6 note");
  });

  it("counts your moves once across chapters", () => {
    // White moves: e4, Nf3 (shared) + c3, e5 (d6) + c3, exd5 (e6) -> 6, not 8
    expect(cardIds([d6]).size + cardIds([e6]).size).toBe(8);
    expect(cardIds([d6, e6]).size).toBe(6);
    const cards = new Map<string, Card>();
    const e4 = { ...newCard("white", d6.nodes[ROOT].fen, "e4"), due: Date.now() + 1e9 };
    cards.set(e4.id, e4);
    expect(dueCount(d6, cards)).toBe(3); // known in one chapter = known in the other
    expect(dueCount(e6, cards)).toBe(3);
    expect(dueCount([d6, e6], cards)).toBe(5);
  });

  it("joins transpositions: the same position and move is one card", () => {
    const a = chapter("1. Nf3 d5 2. d4", "a");
    const b = chapter("1. d4 d5 2. Nf3 Nf6 3. c4", "b");
    // a: Nf3, d4 · b: d4, Nf3, c4 -> 2.d4 in a and 2.Nf3 in b reach the same position, but by different moves
    expect(cardIds([a, b]).size).toBe(5);
    const c = chapter("1. Nf3 d5 2. d4 Nf6 3. c4", "c");
    expect(cardIds([b, c]).size).toBe(5); // 3.c4 after both move orders is one card
  });

  it("moves old chapter cards to position cards, keeping the most practised", () => {
    const nf3 = d6.nodes[ROOT].children[0];
    const old = (chapterId: string, nodeId: string, reps: number): Card => ({ id: `${chapterId}:${nodeId}`, chapterId, nodeId, due: 5, interval: reps, ease: 2.5, reps, lapses: 0 });
    const { cards, stale } = migrateCards([old(d6.id, nf3, 1), old(e6.id, e6.nodes[ROOT].children[0], 3)], [d6, e6]);
    expect(stale).toHaveLength(2);
    expect(cards).toHaveLength(1);
    expect(cards[0].id).toBe(cardId("white", d6.nodes[ROOT].fen, "e4"));
    expect(cards[0].reps).toBe(3);
  });
});
