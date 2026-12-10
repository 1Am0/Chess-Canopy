import { describe, expect, it } from "vitest";
import { parsePgn } from "@/lib/repertoire/pgn";
import { numberRepeats, suggestNames, trunk } from "@/lib/repertoire/opening-name";

const tree = (moves: string) => parsePgn(`${moves} *`)[0].nodes;

describe("opening names for chapters", () => {
  it("names a chapter after the position where its lines split", async () => {
    const names = await suggestNames([
      tree("1. e4 c5 2. Nf3 d6 3. c3 Nf6 (3... Nc6 4. d4) 4. Be2 Nc6 5. d4 cxd4 6. cxd4 Nxe4"),
      tree("1. e4 c5 2. Nf3 e6 3. c3 d5 (3... Nf6 4. e5 Nd5 5. d4 Nc6) 4. exd5 Qxd5 5. d4 Nf6"),
      tree("1. e4 c5 2. c3 d5 (2... Nf6)"),
    ]);
    expect(names).toEqual([
      "Sicilian Defense: Delayed Alapin Variation, with d6",
      "Sicilian Defense: Delayed Alapin Variation, with e6",
      "Sicilian Defense: Alapin Variation",
    ]);
  });

  it("uses the deepest name of a single line, and nothing when the tree splits on move one", async () => {
    expect(await suggestNames([tree("1. e4 c5 2. Nf3 e6 3. c3 Nf6 4. e5 Nd5 5. d4 Nc6"), tree("1. e4 (1. d4)")])).toEqual([
      "Sicilian Defense: Alapin Variation, Sherzer Variation",
      null,
    ]);
  });

  it("finds the trunk and numbers repeats", () => {
    expect(trunk(tree("1. e4 c5 2. Nf3 (2. c3) 2... d6"))).toEqual(["e4", "c5"]);
    expect(numberRepeats(["A", null, "B", "A", "A"])).toEqual(["A", null, "B", "A (2)", "A (3)"]);
  });
});
