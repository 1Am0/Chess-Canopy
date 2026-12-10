import { describe, expect, it } from "vitest";
import { chapterFromGame, chapterToPgn, gameName, gameSide, mergeGame, parseComment, parsePgn } from "@/lib/repertoire/pgn";
import { ROOT, type Chapter } from "@/lib/repertoire/types";
import { mainlineFrom } from "@/lib/repertoire/tree";

const sans = (ch: Chapter, ids: string[]) => ids.map((id) => ch.nodes[id].san);
const childSans = (ch: Chapter, id: string) => ch.nodes[id].children.map((c) => ch.nodes[c].san);

const STUDY = `[Event "My Rep: Sicilian Alapin"]
[StudyName "My Rep"]
[ChapterName "Sicilian Alapin"]
[Orientation "white"]

{ Start here } 1. e4 c5 2. c3 $1 { [%cal Gd2d4] main idea } (2. Nf3 d6 (2... Nc6 3. d4) 3. d4) 2... Nf6 (2... d5 3. exd5 Qxd5 4. d4 { [%csl Rd5] }) 3. e5 Nd5 4. d4!? *

[Event "My Rep: Caro"]
[ChapterName "Caro-Kann"]
[Orientation "black"]

1. e4 c6 2. d4 d5 3. e5 (3. Nc3 dxe4 4. Nxe4 Bf5) 3... Bf5 1-0
`;

describe("parsePgn", () => {
  const games = parsePgn(STUDY);
  it("reads every game with names and sides", () => {
    expect(games).toHaveLength(2);
    expect(games.map((g) => gameName(g, "x"))).toEqual(["Sicilian Alapin", "Caro-Kann"]);
    expect(games.map(gameSide)).toEqual(["white", "black"]);
  });

  it("keeps all variations, nested ones included", () => {
    const ch = chapterFromGame(games[0], "white", "A", 0);
    expect(sans(ch, mainlineFrom(ch, ROOT))).toEqual(["e4", "c5", "c3", "Nf6", "e5", "Nd5", "d4"]);
    const c5 = ch.nodes[ROOT].children[0];
    const afterC5 = ch.nodes[c5].children[0];
    expect(childSans(ch, afterC5)).toEqual(["c3", "Nf3"]);
    const nf3 = ch.nodes[afterC5].children[1];
    expect(childSans(ch, nf3)).toEqual(["d6", "Nc6"]);
    const c3 = ch.nodes[afterC5].children[0];
    expect(childSans(ch, c3)).toEqual(["Nf6", "d5"]);
  });

  it("keeps comments, glyphs and shapes", () => {
    const ch = chapterFromGame(games[0], "white", "A", 0);
    expect(ch.nodes[ROOT].comment).toBe("Start here");
    const c3 = Object.values(ch.nodes).find((n) => n.san === "c3")!;
    expect(c3.nags).toEqual([1]);
    expect(c3.comment).toBe("main idea");
    expect(c3.shapes).toEqual([{ from: "d2", to: "d4", ink: "green" }]);
    const d4s = Object.values(ch.nodes).filter((n) => n.san === "d4");
    expect(d4s.some((n) => n.nags?.includes(5))).toBe(true);
    expect(d4s.some((n) => n.shapes?.[0]?.ink === "red")).toBe(true);
  });

  it("drops an illegal move and the rest of its variation only", () => {
    const [g] = parsePgn("1. e4 e5 (1... Ke3 2. Nf3) 2. Nf3 *");
    expect(g.skipped).toBe(1);
    const ch = chapterFromGame(g, "white", "x", 0);
    expect(sans(ch, mainlineFrom(ch, ROOT))).toEqual(["e4", "e5", "Nf3"]);
  });

  it("round-trips through chapterToPgn", () => {
    const ch = chapterFromGame(games[0], "white", "Sicilian Alapin", 0);
    const [again] = parsePgn(chapterToPgn(ch));
    const ch2 = chapterFromGame(again, "white", "x", 0);
    const shape = (c: Chapter) =>
      Object.values(c.nodes).map((n) => [n.san, n.fen, n.comment ?? "", (n.nags ?? []).join(), JSON.stringify(n.shapes ?? [])].join("|")).sort();
    expect(shape(ch2)).toEqual(shape(ch));
    expect(sans(ch2, mainlineFrom(ch2, ROOT))).toEqual(sans(ch, mainlineFrom(ch, ROOT)));
  });

  it("merges a game into a chapter as side lines", () => {
    const ch = chapterFromGame(parsePgn("1. e4 e5 2. Nf3 *")[0], "white", "x", 0);
    const merged = mergeGame(ch, parsePgn("1. e4 c5 2. Nf3 *")[0]);
    expect(childSans(merged, merged.nodes[ROOT].children[0])).toEqual(["e5", "c5"]);
  });

  it("parseComment strips commands", () => {
    expect(parseComment("[%clk 0:03:00] nice [%csl Ge4,Yd5] [%eval 0.3]")).toEqual({
      text: "nice",
      shapes: [{ from: "e4", ink: "green" }, { from: "d5", ink: "ochre" }],
    });
  });
});
