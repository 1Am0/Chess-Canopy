import { describe, expect, it } from "vitest";
import { challengeOf, listStudies, parseNdjson } from "@/lib/repertoire/lichess-auth";

const auth = { token: "t", username: "me", expiresAt: 0 };
const nd = (rows: object[]) => rows.map((r) => JSON.stringify(r)).join("\n") + "\n";

describe("lichess auth helpers", () => {
  it("makes the RFC 7636 S256 challenge", async () => {
    expect(await challengeOf("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("parses ndjson and skips blank or broken lines", () => {
    expect(parseNdjson<{ a: number }>('{"a":1}\n\nnot json\n{"a":2}\n')).toEqual([{ a: 1 }, { a: 2 }]);
  });

  it("lists own and shared studies, without duplicates, newest first, with the token", async () => {
    const seen: string[] = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      seen.push(`${url} ${(init?.headers as Record<string, string>).Authorization}`);
      const body = url.includes("/by/")
        ? nd([{ id: "a", name: "Old", updatedAt: 1, topics: ["Sicilian"] }, { id: "b", name: "New", updatedAt: 9 }])
        : nd([{ id: "b", name: "New", updatedAt: 9 }, { id: "c", name: "", updatedAt: 5 }]);
      return new Response(body);
    }) as typeof fetch;
    const list = await listStudies(auth, undefined, fetchImpl);
    expect(list.map((s) => [s.id, s.mine])).toEqual([["b", true], ["c", false], ["a", true]]);
    expect(list[1].name).toBe("Untitled study");
    expect(list[2].topics).toEqual(["Sicilian"]);
    expect(seen).toEqual([
      "https://lichess.org/api/study/by/me?topics=true Bearer t",
      "https://lichess.org/api/study/member?topics=true Bearer t",
    ]);
  });

  it("still lists own studies when the shared list fails", async () => {
    const fetchImpl = (async (url: string) => (url.includes("member") ? new Response("", { status: 500 }) : new Response(nd([{ id: "a", name: "A" }])))) as typeof fetch;
    expect((await listStudies(auth, undefined, fetchImpl)).map((s) => s.id)).toEqual(["a"]);
  });
});
