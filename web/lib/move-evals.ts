import { useEffect, useState } from "react";
import { Chess } from "chess.js";
import { fetchCloudEval, type CloudEval } from "@/lib/cloud-eval";

/**
 * Evaluations of several candidate moves from one position, from the Lichess cloud cache (no local engine: the eval
 * bar keeps that one busy). One multi-PV request covers the engine's top moves; any other candidate is looked up
 * as the position after it. A move with no cloud evaluation stays without one.
 */

const multiCache = new Map<string, Promise<{ position: CloudEval | null; byUci: Map<string, CloudEval> }>>();

function evalOf(pv: { cp?: unknown; mate?: unknown }, depth: number): CloudEval | null {
  if (typeof pv.mate === "number") return { cp: null, mate: pv.mate, depth };
  if (typeof pv.cp === "number") return { cp: pv.cp, mate: null, depth };
  return null;
}

function fetchMultiPv(fen: string) {
  let p = multiCache.get(fen);
  if (!p) {
    p = (async () => {
      const byUci = new Map<string, CloudEval>();
      const r = await fetch(`https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=5`);
      if (r.status === 404) return { position: null, byUci };
      if (!r.ok) throw new Error(`cloud-eval ${r.status}`);
      const b = (await r.json()) as { depth?: number; pvs?: { moves?: string; cp?: unknown; mate?: unknown }[] };
      const depth = b.depth ?? 0;
      for (const pv of b.pvs ?? []) {
        const first = pv.moves?.split(" ")[0];
        const e = evalOf(pv, depth);
        if (first && e && !byUci.has(first)) byUci.set(first, e);
      }
      return { position: b.pvs?.[0] ? evalOf(b.pvs[0], depth) : null, byUci };
    })();
    multiCache.set(fen, p);
    p.catch(() => multiCache.delete(fen));
  }
  return p;
}

export interface MoveEvals {
  /** the position itself (the best line) */
  position: CloudEval | null;
  /** by SAN; missing = still looking, null = no evaluation */
  moves: Map<string, CloudEval | null>;
}

export function useMoveEvals(fen: string | null, sans: string[]): MoveEvals | null {
  const sig = sans.join(" ");
  const [state, setState] = useState<{ key: string; v: MoveEvals } | null>(null);
  useEffect(() => {
    if (!fen) return;
    const key = `${fen}|${sig}`;
    let live = true;
    const moves = new Map<string, CloudEval | null>();
    let position: CloudEval | null = null;
    const show = () => live && setState({ key, v: { position, moves: new Map(moves) } });
    void (async () => {
      const list = sig ? sig.split(" ") : [];
      const after = new Map<string, { uci: string; fen: string }>();
      for (const san of list) {
        try {
          const c = new Chess(fen);
          const m = c.move(san);
          after.set(san, { uci: m.from + m.to + (m.promotion ?? ""), fen: c.fen() });
        } catch {
          moves.set(san, null);
        }
      }
      try {
        const multi = await fetchMultiPv(fen);
        position = multi.position;
        for (const [san, a] of after) {
          const e = multi.byUci.get(a.uci);
          if (e) moves.set(san, e);
        }
      } catch {
        /* the per-move lookups below still try */
      }
      show();
      for (const [san, a] of after) {
        if (!live) return;
        if (moves.has(san)) continue;
        const r = await fetchCloudEval(a.fen);
        moves.set(san, r.status === "ok" ? r.eval : null);
        show();
      }
    })();
    return () => {
      live = false;
    };
  }, [fen, sig]);
  if (!fen) return null;
  return state && state.key === `${fen}|${sig}` ? state.v : null;
}

/** The cloud evaluation of one position (null: none, undefined: still looking). */
export function usePositionEval(fen: string | null): CloudEval | null | undefined {
  const [state, setState] = useState<{ fen: string; e: CloudEval | null } | null>(null);
  useEffect(() => {
    if (!fen) return;
    let live = true;
    void fetchCloudEval(fen).then((r) => live && setState({ fen, e: r.status === "ok" ? r.eval : null }));
    return () => {
      live = false;
    };
  }, [fen]);
  if (!fen) return null;
  return state?.fen === fen ? state.e : undefined;
}
