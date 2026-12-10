import { describe, expect, it } from "vitest";
import { addLine, addMove, countLines, countMoves, deleteNode, emptyChapter, mainlineFrom, pathTo, promote, toggleNag, toggleShape } from "@/lib/repertoire/tree";
import { dueCount, newCard, pickReply, review } from "@/lib/repertoire/drill";
import { ROOT, type Card } from "@/lib/repertoire/types";

describe("tree", () => {
  it("adds, branches, promotes and deletes", () => {
    let ch = emptyChapter("white", "t", 0);
    const a = addLine(ch, ROOT, ["e4", "e5", "Nf3", "Nc6"]);
    ch = a.chapter;
    const e4 = ch.nodes[ROOT].children[0];
    const b = addLine(ch, e4, ["c5", "Nf3"]);
    ch = b.chapter;
    expect(ch.nodes[e4].children.map((c) => ch.nodes[c].san)).toEqual(["e5", "c5"]);
    expect(addMove(ch, e4, "e5")!.chapter).toBe(ch); // same move reused
    expect(addMove(ch, e4, "Ke7")).toBeNull();
    expect(countLines(ch)).toBe(2);
    expect(countMoves(ch, "white")).toBe(3);
    const c5 = ch.nodes[e4].children[1];
    ch = promote(ch, c5);
    expect(mainlineFrom(ch, ROOT).map((id) => ch.nodes[id].san)).toEqual(["e4", "c5", "Nf3"]);
    expect(pathTo(ch, b.id).map((id) => ch.nodes[id].san)).toEqual(["e4", "c5", "Nf3"]);
    ch = deleteNode(ch, c5);
    expect(Object.keys(ch.nodes)).toHaveLength(5);
  });

  it("toggles glyphs and shapes", () => {
    let ch = emptyChapter("white", "t", 0);
    const r = addMove(ch, ROOT, "e4")!;
    ch = toggleNag(r.chapter, r.id, 1);
    ch = toggleNag(ch, r.id, 5);
    expect(ch.nodes[r.id].nags).toEqual([5]);
    ch = toggleNag(ch, r.id, 5);
    expect(ch.nodes[r.id].nags).toBeUndefined();
    ch = toggleShape(ch, r.id, { from: "e4", to: "e5", ink: "green" });
    ch = toggleShape(ch, r.id, { from: "e4", to: "e5", ink: "red" });
    expect(ch.nodes[r.id].shapes).toEqual([{ from: "e4", to: "e5", ink: "red" }]);
    ch = toggleShape(ch, r.id, { from: "e4", to: "e5", ink: "red" });
    expect(ch.nodes[r.id].shapes).toBeUndefined();
  });
});

describe("drill", () => {
  it("schedules with SM-2 steps", () => {
    let c = newCard("white", "8/8/8/8/8/8/8/8 w - - 0 1", "e4");
    c = review(c, true, 0);
    expect(c.interval).toBe(1);
    c = review(c, true, 0);
    expect(c.interval).toBe(3);
    c = review(c, true, 0);
    expect(c.interval).toBe(Math.round(3 * 2.7));
    c = review(c, false, 0);
    expect(c).toMatchObject({ interval: 0, reps: 0, lapses: 1, due: 10 * 60 * 1000 });
  });

  it("steers the opponent towards due moves", () => {
    let ch = emptyChapter("white", "t", 0);
    ch = addLine(ch, ROOT, ["e4", "e5", "Nf3"]).chapter;
    const e4 = ch.nodes[ROOT].children[0];
    ch = addLine(ch, e4, ["c5", "c3"]).chapter;
    const [e5, c5] = ch.nodes[e4].children;
    const nf3 = ch.nodes[e5].children[0];
    const cards = new Map<string, Card>();
    const far = { ...newCard("white", ch.nodes[e5].fen, "Nf3"), due: Date.now() + 1e9 };
    cards.set(far.id, far);
    expect(nf3).toBeTruthy();
    expect(pickReply(ch, e4, cards, () => 0)).toBe(c5);
    expect(dueCount(ch, cards)).toBe(2); // e4 and c3
  });
});
