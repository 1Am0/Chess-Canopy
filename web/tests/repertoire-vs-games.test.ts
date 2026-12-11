import { describe, expect, it } from "vitest";
import { compareGames } from "@/lib/repertoire/vs-games";
import { addLine, emptyChapter } from "@/lib/repertoire/tree";
import { ROOT } from "@/lib/repertoire/types";
import type { Game } from "@/lib/engine/types";

const chapter = (name: string, lines: string[][], side: "white" | "black" = "white", order = 0) => {
  let ch = emptyChapter(side, name, order);
  for (const l of lines) ch = addLine(ch, ROOT, l).chapter;
  return ch;
};
let n = 0;
const game = (moves: string, result = "1-0", color: "white" | "black" = "white"): Game => ({
  game_id: String(n++), moves: moves.split(" "), result, color, date: "2024-01-01", opponent: "x", my_rating: null, opponent_rating: null,
  time_control: "blitz", time_control_raw: "", termination: "", url: "", source: "json", playerId: "json:me",
});

describe("compareGames", () => {
  const alapin = chapter("Alapin", [["e4", "c5", "c3", "d5", "exd5"], ["e4", "c5", "c3", "Nf6", "e5"]]);
  const open = chapter("vs e5", [["e4", "e5", "Nf3", "Nc6", "Bc4"]], "white", 1);

  it("finds where you, or they, left your prep, and where it ran out", () => {
    const r = compareGames([alapin, open], "white", [
      game("e4 c5 c3 d5 exd5 Qxd5", "1-0"), // prep ran out after exd5
      game("e4 c5 Nf3 d6", "0-1"), // you left: Nf3 instead of c3
      game("e4 c5 Nf3 Nc6", "1/2-1/2"), // same exit, grouped
      game("e4 c6 d4", "1-0"), // they left: 1...c6 unprepared
      game("d4 d5", "1-0"), // you left at move 1
      game("e4 c5", "1-0", "black"), // other colour: ignored
    ]);
    expect(r.games).toBe(5);
    expect(r.youLeft[0]).toMatchObject({ played: "Nf3", prepared: ["c3"], stat: { games: 2, points: 0.5 } });
    expect(r.youLeft[1]).toMatchObject({ played: "d4", prepared: ["e4"] });
    expect(r.theyLeft).toHaveLength(1);
    expect(r.theyLeft[0]).toMatchObject({ played: "c6", stat: { games: 1, points: 1 } });
    expect(r.ends[0]).toMatchObject({ played: "Qxd5", stat: { games: 1 } });
    expect(r.inPrep).toBe(4);
  });

  it("follows transpositions across chapters and counts games through each position", () => {
    // reach the Alapin position through a different chapter's tree? positions match whatever the order
    const r = compareGames([alapin], "white", [game("e4 c5 c3 Nf6 e5 Nd5", "1-0")]);
    const key = r.keyOf.get(alapin.id)!.get(ROOT)!;
    expect(r.byKey.get(key)).toEqual({ games: 1, points: 1 });
    expect(r.ends[0].played).toBe("Nd5");
  });

  it("works for Black: an unprepared first move is a gap", () => {
    const caro = chapter("Caro", [["e4", "c6", "d4", "d5"]], "black");
    const r = compareGames([caro], "black", [game("d4 d5", "0-1", "black"), game("e4 c6 d4 d5 e5", "1-0", "black")]);
    expect(r.theyLeft[0]).toMatchObject({ played: "d4", stat: { games: 1, points: 0 } });
    expect(r.ends[0]).toMatchObject({ played: "e5" });
  });
});
