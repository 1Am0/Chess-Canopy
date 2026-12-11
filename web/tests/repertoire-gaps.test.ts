import { describe, expect, it } from "vitest";
import { buildTheory, facedMoves, familiesOf, findGaps, nextGap } from "@/lib/repertoire/gaps";
import { addLine, emptyChapter } from "@/lib/repertoire/tree";
import { ROOT } from "@/lib/repertoire/types";
import type { Game } from "@/lib/engine/types";

const rows: [string, string, string][] = [
  ["C00", "French Defense", "e4 e6"],
  ["C00", "French Defense: Normal Variation", "e4 e6 d4 d5"],
  ["C02", "French Defense: Advance Variation", "e4 e6 d4 d5 e5"],
  ["C02", "French Defense: Advance Variation, Main Line", "e4 e6 d4 d5 e5 c5 c3 Nc6"],
  ["C03", "French Defense: Tarrasch Variation", "e4 e6 d4 d5 Nd2"],
  ["C10", "French Defense: Rubinstein Variation", "e4 e6 d4 d5 Nd2 dxe4"],
  ["B10", "Caro-Kann Defense", "e4 c6"],
  ["C20", "King's Pawn Game", "e4 e5"],
];
const theory = buildTheory(rows);
const chapter = (lines: string[][], side: "white" | "black" = "white") => {
  let ch = emptyChapter(side, "c", 0);
  for (const l of lines) ch = addLine(ch, ROOT, l).chapter;
  return ch;
};

describe("unprepared lines", () => {
  it("finds the opponent's database moves your prep does not answer", () => {
    const gaps = findGaps([chapter([["e4", "e5", "Nf3"]])], "white", theory, new Map(), { minLines: 1, minShare: 0 });
    expect(gaps.map((g) => g.sans.join(" ")).sort()).toEqual(["e4 c6", "e4 e6"]);
    const french = gaps.find((g) => g.move === "e6")!;
    expect(french).toMatchObject({ family: "French Defense", name: "French Defense", lines: 6 });
  });

  it("follows your answer into the whole line: the next gaps are deeper in the same opening", () => {
    const gaps = findGaps([chapter([["e4", "e5", "Nf3"], ["e4", "e6", "d4"]])], "white", theory, new Map(), { minLines: 1, minShare: 0 });
    const next = nextGap(gaps, { family: "French Defense", last: ["e4", "e6", "d4"] });
    expect(next?.sans).toEqual(["e4", "e6", "d4", "d5"]);
    // answer 3.e5: the Advance's ...c5 is next
    const deeper = findGaps([chapter([["e4", "e5", "Nf3"], ["e4", "e6", "d4", "d5", "e5"]])], "white", theory, new Map(), { minLines: 1, minShare: 0 });
    expect(nextGap(deeper, { family: "French Defense", last: ["e4", "e6", "d4", "d5", "e5"] })?.sans.join(" ")).toBe("e4 e6 d4 d5 e5 c5");
  });

  it("counts moves from your games, and Black with no chapters gets White's first moves", () => {
    const g = (moves: string, result = "0-1"): Game => ({
      game_id: moves, moves: moves.split(" "), result, color: "black", date: "", opponent: "", my_rating: null, opponent_rating: null,
      time_control: "", time_control_raw: "", termination: "", url: "", source: "json", playerId: "p",
    });
    const faced = facedMoves([g("b3 e5"), g("b3 d5", "1-0")], "black");
    const gaps = findGaps([], "black", theory, faced, { minLines: 1, minShare: 0, minGames: 2 });
    expect(gaps.map((x) => x.move).sort()).toEqual(["b3", "e4"]);
    expect(gaps.find((x) => x.move === "b3")).toMatchObject({ games: 2, points: 1 });
    expect(familiesOf(gaps)[0].family).toBe("Other first moves"); // 2 games weigh more than the theory here
  });

  it("transposing into prepared positions counts as prepared", () => {
    const gaps = findGaps([chapter([["e4", "e6", "d4", "d5", "Nd2", "dxe4"]])], "white", theory, new Map(), { minLines: 1, minShare: 0 });
    expect(gaps.some((x) => x.move === "dxe4")).toBe(false);
  });
});
