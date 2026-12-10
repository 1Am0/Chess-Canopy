import { db, type StoredGame } from "./db";
import type { Player } from "./engine/types";
import type { Card, Chapter } from "./repertoire/types";
import { THEME_KEY } from "./theme";

/**
 * Back up and restore everything this site keeps in the browser: imported players and games, repertoire chapters,
 * drill history and settings. Browsers keep site data per web address and may clear it, so this file is the only way
 * to carry it to another address or computer. The Lichess sign-in token is never written to a backup.
 */

export const BACKUP_FORMAT = "chess-canopy-backup";
const SETTINGS_KEYS = ["chess-canopy:v1", THEME_KEY];

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: 1;
  exportedAt: string;
  players: Player[];
  games: StoredGame[];
  chapters: Chapter[];
  cards: Card[];
  settings: Record<string, string>;
}

export interface BackupCounts {
  players: number;
  games: number;
  chapters: number;
  cards: number;
}

export async function makeBackup(): Promise<Backup> {
  const [players, games, chapters, cards] = await db.transaction("r", db.players, db.games, db.chapters, db.cards, () =>
    Promise.all([db.players.toArray(), db.games.toArray(), db.chapters.toArray(), db.cards.toArray()]),
  );
  const settings: Record<string, string> = {};
  for (const k of SETTINGS_KEYS) {
    const v = typeof localStorage !== "undefined" ? localStorage.getItem(k) : null;
    if (v != null) settings[k] = v;
  }
  return { format: BACKUP_FORMAT, version: 1, exportedAt: new Date().toISOString(), players, games, chapters, cards, settings };
}

/** Gzip when the browser can (game lists compress about tenfold); plain JSON otherwise. */
export async function encodeBackup(b: Backup): Promise<{ blob: Blob; ext: string }> {
  const json = new Blob([JSON.stringify(b)], { type: "application/json" });
  if (typeof CompressionStream === "undefined") return { blob: json, ext: "json" };
  const gz = await new Response(json.stream().pipeThrough(new CompressionStream("gzip"))).blob();
  return { blob: new Blob([gz], { type: "application/gzip" }), ext: "json.gz" };
}

/** Read a backup file, gzipped or plain. Throws a readable error for anything else. */
export async function decodeBackup(file: Blob): Promise<Backup> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  let text: string;
  if (head[0] === 0x1f && head[1] === 0x8b) {
    if (typeof DecompressionStream === "undefined") throw new Error("This browser cannot open compressed backups.");
    text = await new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))).text();
  } else {
    text = await file.text();
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This file is not a Chess Canopy backup.");
  }
  return validate(data);
}

const arr = (v: unknown): v is unknown[] => Array.isArray(v);
const rows = <T>(v: unknown, key: string): T[] =>
  arr(v) ? (v.filter((r) => r && typeof r === "object" && typeof (r as Record<string, unknown>)[key] === "string") as T[]) : [];

export function validate(data: unknown): Backup {
  const d = data as Partial<Backup> | null;
  if (!d || typeof d !== "object" || d.format !== BACKUP_FORMAT) throw new Error("This file is not a Chess Canopy backup.");
  if (typeof d.version !== "number" || d.version > 1) throw new Error("This backup was made by a newer version of the site.");
  const settings: Record<string, string> = {};
  if (d.settings && typeof d.settings === "object")
    for (const k of SETTINGS_KEYS) if (typeof d.settings[k] === "string") settings[k] = d.settings[k];
  return {
    format: BACKUP_FORMAT,
    version: 1,
    exportedAt: typeof d.exportedAt === "string" ? d.exportedAt : "",
    players: rows<Player>(d.players, "id"),
    games: rows<StoredGame>(d.games, "id").filter((g) => typeof g.playerId === "string"),
    chapters: rows<Chapter>(d.chapters, "id").filter((c) => c.nodes && typeof c.nodes === "object"),
    cards: rows<Card>(d.cards, "id"),
    settings,
  };
}

export const countsOf = (b: Backup): BackupCounts => ({
  players: b.players.length,
  games: b.games.length,
  chapters: b.chapters.length,
  cards: b.cards.length,
});

/**
 * Restore a backup on top of what is here: everything in the file is added, and a row with the same id (the same game,
 * chapter or drill card) is replaced by the file's copy. Nothing that only exists here is deleted. Settings come
 * back only when this browser has none yet, so restoring never undoes a choice made here.
 */
export async function restoreBackup(b: Backup): Promise<void> {
  await db.transaction("rw", db.players, db.games, db.chapters, db.cards, async () => {
    if (b.games.length) await db.games.bulkPut(b.games);
    for (const p of b.players) {
      const cur = await db.players.get(p.id);
      const gameCount = await db.games.where("playerId").equals(p.id).count();
      await db.players.put({ ...(cur ?? {}), ...p, gameCount });
    }
    if (b.chapters.length) await db.chapters.bulkPut(b.chapters);
    if (b.cards.length) await db.cards.bulkPut(b.cards);
  });
  if (typeof localStorage !== "undefined")
    for (const [k, v] of Object.entries(b.settings)) if (localStorage.getItem(k) == null) localStorage.setItem(k, v);
}

/** Ask the browser not to clear this site's data when the disk runs low. Quietly does nothing where unsupported. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export function backupFileName(ext: string, now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `chess-canopy-backup-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.${ext}`;
}
