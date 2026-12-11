"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import * as dbm from "@/lib/db";
import { filterGames } from "@/lib/engine/filter";
import type { Color, Game } from "@/lib/engine/types";
import { activeFilterCount, effectiveSelection, useExplorerStore } from "@/lib/store";
import { useRepertoire } from "@/lib/repertoire/store";
import { compareGames, type Report } from "@/lib/repertoire/vs-games";

export type GamesReport =
  | { status: "no-players" }
  | { status: "loading" }
  | { status: "ready"; report: Report; filtered: boolean };

const Ctx = createContext<GamesReport>({ status: "loading" });

/** Your games for the players picked in the explorer, loaded once per selection (and again after an import). */
export function useGames(): { games: Game[] | null; none: boolean } {
  const ready = useExplorerStore((s) => s.ready);
  const players = useExplorerStore((s) => s.players);
  const selected = useExplorerStore((s) => s.selected);
  const sel = effectiveSelection(selected, players);
  // a new import changes a player's game count: load again
  const key = `${JSON.stringify(sel)}|${players.map((p) => `${p.id}:${p.gameCount}`).join(",")}`;
  const [loaded, setLoaded] = useState<{ key: string; games: Game[] } | null>(null);
  useEffect(() => {
    if (!ready || !players.length) return;
    let live = true;
    dbm
      .getGamesForPlayers(sel)
      .then((games) => live && setLoaded({ key, games }))
      .catch(() => live && setLoaded({ key, games: [] }));
    return () => {
      live = false;
    };
  }, [key, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return { games: loaded?.key === key ? loaded.games : null, none: ready && players.length === 0 };
}

/**
 * The comparison of the side's chapters with your games, shared by the "Your games" view and the per-move counts
 * under the tree. It is worked out again a moment after the chapters change (not on every move played).
 */
export function GamesReportProvider({ side, children }: { side: Color; children: ReactNode }) {
  const { games, none } = useGames();
  const chapters = useRepertoire((s) => s.chapters);
  const filters = useExplorerStore((s) => s.filters);
  const sideChapters = useMemo(() => chapters.filter((c) => c.side === side), [chapters, side]);
  // the explorer's filters (time control, dates, ratings, opponent…) apply; its viewed side does not, the tab does
  const own = useMemo(() => ({ ...filters, color: null, moves_start: null, moves_end: null }), [filters]);
  const [report, setReport] = useState<Report | null>(null);

  useEffect(() => {
    if (!games) return;
    const t = setTimeout(() => setReport(compareGames(sideChapters, side, filterGames(games, own))), report?.side === side ? 250 : 0);
    return () => clearTimeout(t);
  }, [games, sideChapters, side, own]); // eslint-disable-line react-hooks/exhaustive-deps

  const value: GamesReport = none
    ? { status: "no-players" }
    : !games || !report || report.side !== side
      ? { status: "loading" }
      : { status: "ready", report, filtered: activeFilterCount(filters) > 0 };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useGamesReport = () => useContext(Ctx);
