"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Color } from "@/lib/engine/types";
import { useRepertoire } from "@/lib/repertoire/store";
import { facedMoves, findGaps, loadTheory, type FacedMap, type Gap, type Theory } from "@/lib/repertoire/gaps";
import { useGames } from "@/components/repertoire/games-report";

const SKIP_KEY = "chess-canopy:unprepared-skip";

function readSkips(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(SKIP_KEY) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

/** Lines and openings you chose to skip, remembered in this browser. */
export function useSkips() {
  const [skips, setSkips] = useState<Set<string>>(() => (typeof window === "undefined" ? new Set() : readSkips()));
  const save = useCallback((next: Set<string>) => {
    setSkips(next);
    try {
      localStorage.setItem(SKIP_KEY, JSON.stringify([...next]));
    } catch {
      /* private mode: skips last for this visit */
    }
  }, []);
  return {
    skips,
    skipLine: (g: Gap) => save(new Set([...skips, g.id])),
    skipFamily: (g: Gap) => save(new Set([...skips, `family:${g.side}|${g.family}`])),
    reset: (side: Color) => save(new Set([...skips].filter((s) => !s.startsWith(`${side}|`) && !s.startsWith(`family:${side}|`)))),
    count: (side: Color) => [...skips].filter((s) => s.startsWith(`${side}|`) || s.startsWith(`family:${side}|`)).length,
  };
}

export const isSkipped = (g: Gap, skips: Set<string>) => skips.has(g.id) || skips.has(`family:${g.side}|${g.family}`);

let theoryCache: Theory | null = null;

/** The opening database tree, loaded on first use. */
export function useTheory(): Theory | null {
  const [theory, setTheory] = useState<Theory | null>(theoryCache);
  useEffect(() => {
    if (theory) return;
    let live = true;
    void loadTheory().then((t) => {
      theoryCache = t;
      if (live) setTheory(t);
    });
    return () => {
      live = false;
    };
  }, [theory]);
  return theory;
}

/** Every unprepared line of the side, worked out again whenever your chapters change. */
export function useGaps(side: Color): { gaps: Gap[] | null; theory: Theory | null; faced: FacedMap } {
  const theory = useTheory();
  const { games, none } = useGames();
  const chapters = useRepertoire((s) => s.chapters);
  const loaded = useRepertoire((s) => s.loaded);
  const sideChapters = useMemo(() => chapters.filter((c) => c.side === side), [chapters, side]);
  const faced = useMemo<FacedMap>(() => (games ? facedMoves(games, side) : new Map()), [games, side]);
  const gaps = useMemo(() => {
    if (!theory || !loaded || (!games && !none)) return null;
    return findGaps(sideChapters, side, theory, faced);
  }, [theory, loaded, games, none, sideChapters, side, faced]);
  return { gaps, theory, faced };
}
