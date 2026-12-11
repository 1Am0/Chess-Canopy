import { useEffect, useState } from "react";
import { sanKey } from "@/lib/engine/position-index";
import type { Color } from "@/lib/engine/types";
import { getAuth } from "@/lib/repertoire/lichess-auth";

/**
 * Master games from the Lichess opening explorer (OTB games of 2200+ players). Asked one position at a time, one
 * request at a time (the explorer rate-limits), and kept in memory for the session. A connected Lichess account's
 * token is sent along when there is one; the endpoint answers without it too.
 */
export const MASTERS = "https://explorer.lichess.org/masters";

export interface MasterMove {
  san: string;
  white: number;
  draws: number;
  black: number;
  games: number;
}
export interface Masters {
  white: number;
  draws: number;
  black: number;
  games: number;
  /** by sanKey */
  moves: Map<string, MasterMove>;
}

interface RawCounts {
  white: number;
  draws: number;
  black: number;
}
interface Raw extends RawCounts {
  moves: (RawCounts & { san: string })[];
}

const cache = new Map<string, Promise<Masters>>();
let queue: Promise<unknown> = Promise.resolve();

/** Only the parts of a FEN the explorer looks at; the move counters would only split the cache. */
const cacheKey = (fen: string) => fen.split(" ").slice(0, 4).join(" ");

async function request(fen: string): Promise<Masters> {
  const auth = getAuth();
  const url = `${MASTERS}?fen=${encodeURIComponent(fen)}&moves=12&topGames=0`;
  let res = await fetch(url, auth ? { headers: { Authorization: `Bearer ${auth.token}` } } : undefined);
  if (res.status === 429) {
    await new Promise((r) => setTimeout(r, 60_000)); // the explorer asks for a minute's pause
    res = await fetch(url, auth ? { headers: { Authorization: `Bearer ${auth.token}` } } : undefined);
  }
  if (!res.ok) throw new Error(`masters ${res.status}`);
  const raw = (await res.json()) as Raw;
  const moves = new Map<string, MasterMove>();
  for (const m of raw.moves ?? []) moves.set(sanKey(m.san), { san: m.san, white: m.white, draws: m.draws, black: m.black, games: m.white + m.draws + m.black });
  return { white: raw.white, draws: raw.draws, black: raw.black, games: raw.white + raw.draws + raw.black, moves };
}

export function fetchMasters(fen: string): Promise<Masters> {
  const k = cacheKey(fen);
  let p = cache.get(k);
  if (!p) {
    p = queue.then(() => request(fen));
    queue = p.catch(() => {});
    cache.set(k, p);
    p.catch(() => cache.delete(k)); // a failure is asked again next time
  }
  return p;
}

/** Score for `side` from master results (1 for a win, ½ for a draw). */
export function masterScore(c: { white: number; draws: number; black: number; games: number }, side: Color): number {
  if (!c.games) return 0;
  return ((side === "white" ? c.white : c.black) + c.draws / 2) / c.games;
}

/** 950, 12.3k, 48k, 1.2M */
export function compact(n: number): string {
  if (n < 1000) return String(n);
  if (n < 10_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  if (n < 1_000_000) return `${Math.round(n / 1000)}k`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}

export type MastersState = { status: "idle" | "loading" | "error" } | { status: "ready"; data: Masters };

/** Master games for a position; null asks nothing. */
export function useMasters(fen: string | null): MastersState {
  const [state, setState] = useState<{ fen: string | null; s: MastersState }>({ fen: null, s: { status: "idle" } });
  useEffect(() => {
    if (!fen) return;
    let live = true;
    fetchMasters(fen).then(
      (data) => live && setState({ fen, s: { status: "ready", data } }),
      () => live && setState({ fen, s: { status: "error" } }),
    );
    return () => {
      live = false;
    };
  }, [fen]);
  if (!fen) return { status: "idle" };
  return state.fen === fen ? state.s : { status: "loading" };
}
