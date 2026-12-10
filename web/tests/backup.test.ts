import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { backupFileName, decodeBackup, encodeBackup, makeBackup, restoreBackup, validate } from "@/lib/backup";
import { emptyChapter } from "@/lib/repertoire/tree";

const game = (id: string) => ({
  id: `json:hero|${id}`, game_id: id, playerId: "json:hero", moves: ["e4", "e5"], result: "1-0", color: "white", date: "2024-01-01",
  opponent: "x", my_rating: null, opponent_rating: null, time_control: "blitz", time_control_raw: "", termination: "", url: "", source: "json",
});

async function seed() {
  await db.players.put({ id: "json:hero", source: "json", username: "hero", displayName: "hero", gameCount: 2, lastSyncedAt: 1 } as never);
  await db.games.bulkPut([game("a"), game("b")] as never);
  await db.chapters.put(emptyChapter("white", "Italian", 0));
  await db.cards.put({ id: "white|x|e4", chapterId: "white", nodeId: "x|e4", due: 5, interval: 1, ease: 2.5, reps: 1, lapses: 0 });
}

describe("backup", () => {
  beforeEach(async () => {
    await Promise.all([db.players.clear(), db.games.clear(), db.chapters.clear(), db.cards.clear()]);
  });

  it("round-trips through a gzipped file and restores into an empty browser", async () => {
    await seed();
    const { blob, ext } = await encodeBackup(await makeBackup());
    expect(ext).toBe("json.gz");
    await Promise.all([db.players.clear(), db.games.clear(), db.chapters.clear(), db.cards.clear()]);
    await restoreBackup(await decodeBackup(blob));
    expect(await db.games.count()).toBe(2);
    expect((await db.players.get("json:hero"))?.gameCount).toBe(2);
    expect((await db.chapters.toArray())[0].name).toBe("Italian");
    expect(await db.cards.count()).toBe(1);
  });

  it("keeps what is already here and fixes the player's game count", async () => {
    await seed();
    const backup = await makeBackup();
    await db.games.put(game("c") as never);
    await db.chapters.put(emptyChapter("black", "Caro", 0));
    await restoreBackup(backup);
    expect(await db.games.count()).toBe(3);
    expect((await db.players.get("json:hero"))?.gameCount).toBe(3);
    expect(await db.chapters.count()).toBe(2);
  });

  it("reads plain JSON and refuses other files", async () => {
    await seed();
    const plain = new Blob([JSON.stringify(await makeBackup())]);
    expect((await decodeBackup(plain)).games).toHaveLength(2);
    await expect(decodeBackup(new Blob(["not json"]))).rejects.toThrow(/not a Chess Canopy backup/);
    expect(() => validate({ format: "chess-canopy-backup", version: 9 })).toThrow(/newer version/);
    expect(validate({ format: "chess-canopy-backup", version: 1, games: [{ nope: 1 }], settings: { other: "x" } }).games).toEqual([]);
  });

  it("names the file by date", () => {
    expect(backupFileName("json.gz", new Date(2026, 0, 5))).toBe("chess-canopy-backup-2026-01-05.json.gz");
  });
});
