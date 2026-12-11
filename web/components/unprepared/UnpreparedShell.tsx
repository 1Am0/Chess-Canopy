"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Chess } from "chess.js";
import { ArrowLeft, SkipForward } from "lucide-react";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { useRepertoireSounds } from "@/hooks/use-repertoire-sounds";
import { useExplorerStore } from "@/lib/store";
import { useRepertoire } from "@/lib/repertoire/store";
import { FastBoard } from "@/lib/engine/legal";
import type { Color } from "@/lib/engine/types";
import { familiesOf, nextGap, type FacedMap, type Gap, type Theory } from "@/lib/repertoire/gaps";
import { clone, keyOf } from "@/lib/repertoire/vs-games";
import { compact, masterScore, useMasters, type Masters } from "@/lib/masters";
import { useMoveEvals } from "@/lib/move-evals";
import { formatEval } from "@/lib/cloud-eval";
import { Header, usePageHref } from "@/components/layout/Header";
import { BOARD_COLUMN, LoadingShell } from "@/components/layout/AppShell";
import { ImportProvider } from "@/components/players/ImportProvider";
import { ImportDialog } from "@/components/players/ImportDialog";
import { PlayerManager } from "@/components/players/PlayerManager";
import { FilterSheet } from "@/components/filters/FilterSheet";
import { BackupDialog } from "@/components/layout/BackupDialog";
import { ShortcutsDialog } from "@/components/layout/ShortcutsDialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PaperSheet, UnderSheet } from "@/components/paper";
import { EmptySpecimen } from "@/components/field";
import { ScoreChip } from "@/components/explorer/MoveRow";
import type { UserArrow } from "@/components/board/BoardOverlay";
import { describePosition } from "@/components/board/describe-position";
import { Mat } from "@/components/repertoire/RepBoardColumn";
import { RepBoard } from "@/components/repertoire/RepBoard";
import { isSkipped, useGaps, useSkips } from "@/components/unprepared/use-gaps";

/** "1. e4 e6 2. d4" */
function lineText(sans: string[]): string {
  return sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(" ");
}
/** The move number for the next move after `sans`: "2." or "2…". */
const nextNumber = (sans: string[]) => (sans.length % 2 === 0 ? `${sans.length / 2 + 1}.` : `${(sans.length + 1) / 2}…`);

/** The chapter an answer goes to: one per opening you face ("vs French Defense"). */
export const chapterNameFor = (g: Gap) => `vs ${g.family}`;

interface Suggestion {
  san: string;
  lines: number;
  name: string | null;
  games: number;
  points: number;
  /** master games with this move, and your score in them (0 games: not asked or not played) */
  mGames: number;
  mScore: number;
}

/**
 * Your candidate moves at the gap: the opening database's (by named lines), the masters' (by games, when the explorer
 * answered) and the ones you played in your games. Ordered by master games when there are any, else by your games
 * and named lines.
 */
function suggestionsAt(g: Gap, theory: Theory | null, faced: FacedMap, masters: Masters | null): Suggestion[] {
  const fb = new FastBoard();
  for (const s of g.sans) fb.playSan(s);
  const t = theory?.get(g.key);
  const mine = faced.get(g.key);
  const out = new Map<string, Suggestion>();
  for (const [sk, m] of t?.moves ?? []) {
    const next = clone(fb);
    next.playSan(m.san);
    const name = theory?.get(keyOf(next))?.name ?? null;
    out.set(sk, { san: m.san, lines: m.lines, name, games: mine?.get(sk)?.games ?? 0, points: mine?.get(sk)?.points ?? 0, mGames: 0, mScore: 0 });
  }
  for (const [sk, f] of mine ?? []) if (!out.has(sk)) out.set(sk, { san: f.san, lines: 0, name: null, games: f.games, points: f.points, mGames: 0, mScore: 0 });
  for (const [sk, m] of masters?.moves ?? []) {
    let s = out.get(sk);
    if (!s) {
      if (m.games < masters!.games * 0.01) continue; // a rare master move is no main move
      const next = clone(fb);
      if (next.playSan(m.san) === "illegal") continue;
      s = { san: m.san, lines: 0, name: theory?.get(keyOf(next))?.name ?? null, games: 0, points: 0, mGames: 0, mScore: 0 };
      out.set(sk, s);
    }
    s.mGames = m.games;
    s.mScore = masterScore(m, g.side);
  }
  const weight = (s: Suggestion) => s.games * 20 + s.lines;
  return [...out.values()].sort((a, b) => b.mGames - a.mGames || weight(b) - weight(a)).slice(0, 6);
}

function SideSwitch({ side, setSide }: { side: Color; setSide: (c: Color) => void }) {
  return (
    <ToggleGroup type="single" value={side} onValueChange={(v) => v && setSide(v as Color)} aria-label="Side" className="shrink-0">
      <ToggleGroupItem value="white" aria-label="Unprepared lines as White" className="h-8 px-3 text-sm">
        White
      </ToggleGroupItem>
      <ToggleGroupItem value="black" aria-label="Unprepared lines as Black" className="h-8 px-3 text-sm">
        Black
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

/**
 * Unprepared lines: one position at a time where an opponent's common move (from the opening database or from your
 * own games) has no answer in your repertoire. You play your answer on the board and it is saved to a chapter for
 * that opening; the page then follows the opening's main lines from your answer, so a whole opening gets prepared,
 * not just its first move.
 */
export function UnpreparedShell() {
  useAppBootstrap();
  useRepertoireSounds();
  const ready = useExplorerStore((s) => s.ready);
  const hasPlayers = useExplorerStore((s) => s.players.length > 0);
  const loaded = useRepertoire((s) => s.loaded);
  const side = useRepertoire((s) => s.side);
  const setSide = useRepertoire((s) => s.setSide);
  const addLineTo = useRepertoire((s) => s.addLineTo);
  const repertoireHref = usePageHref("/repertoire");
  const { gaps: all, theory, faced } = useGaps(side);
  const { skips, skipLine, skipFamily, reset, count } = useSkips();
  const [focus, setFocus] = useState<{ family: string | null; last: string[] }>({ family: null, last: [] });
  const [saved, setSaved] = useState<{ chapter: string; move: string } | null>(null);

  useEffect(() => {
    if (!useRepertoire.getState().loaded) void useRepertoire.getState().load();
  }, []);
  // switching sides starts over
  useEffect(() => {
    setFocus({ family: null, last: [] });
    setSaved(null);
  }, [side]);

  const gaps = useMemo(() => (all ? all.filter((g) => !isSkipped(g, skips)) : null), [all, skips]);
  const gap = useMemo(() => (gaps ? nextGap(gaps, focus) : null), [gaps, focus]);
  const families = useMemo(() => (gaps ? familiesOf(gaps) : []), [gaps]);
  const leftInFamily = gap ? (families.find((f) => f.family === gap.family)?.gaps ?? 1) - 1 : 0;

  const pos = useMemo(() => {
    const c = new Chess();
    let last: { from: string; to: string } | null = null;
    for (const s of gap?.sans ?? []) {
      const m = c.move(s);
      last = { from: m.from, to: m.to };
    }
    return { fen: c.fen(), last, label: `Chess board. ${describePosition(gap?.sans ?? [], c.turn())}` };
  }, [gap]);
  const masters = useMasters(gap ? pos.fen : null);
  const mData = masters.status === "ready" ? masters.data : null;
  const suggestions = useMemo(() => (gap ? suggestionsAt(gap, theory, faced, mData) : []), [gap, theory, faced, mData]);
  const evals = useMoveEvals(gap ? pos.fen : null, useMemo(() => suggestions.map((s) => s.san), [suggestions]));

  const hints = useMemo(() => {
    const c = new Chess(pos.fen);
    return suggestions
      .filter((s) => s.lines > 0 || s.mGames > 0)
      .slice(0, 3)
      .map((s, i) => {
        try {
          const m = c.move(s.san);
          c.undo();
          return { from: m.from, to: m.to, ink: (i === 0 ? "green" : "graphite") as UserArrow["ink"] };
        } catch {
          return null;
        }
      })
      .filter((x) => x !== null) as UserArrow[];
  }, [pos.fen, suggestions]);

  const answer = (san: string): boolean => {
    if (!gap) return false;
    const name = chapterNameFor(gap);
    const ch = addLineTo(gap.side, name, [...gap.sans, san]);
    if (!ch) return false;
    const played = new Chess(pos.fen).move(san).san;
    setSaved({ chapter: name, move: `${nextNumber(gap.sans)}${played}` });
    setFocus({ family: gap.family, last: [...gap.sans, played] });
    return true;
  };

  const ownSide = side === "white" ? "White" : "Black";
  const skipped = count(side);

  let panel: React.ReactNode;
  if (!gaps) {
    panel = <p className="py-2 text-sm text-muted-foreground">Looking through the opening database…</p>;
  } else if (!gap) {
    const noStart = side === "white" && !useRepertoire.getState().chapters.some((c) => c.side === "white" && c.nodes.root?.children.length);
    panel = (
      <EmptySpecimen
        title={noStart ? "Choose your first move" : "Nothing unprepared"}
        hint={
          noStart
            ? "Add a White chapter with your first move in the repertoire; this page then finds the replies you have not prepared."
            : `Every common reply in the opening database${hasPlayers ? " and in your games" : ""} has an answer in your ${ownSide} repertoire.`
        }
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild variant="outline">
              <Link href={repertoireHref}>Back to the repertoire</Link>
            </Button>
            {skipped > 0 && (
              <Button variant="ghost" onClick={() => reset(side)}>
                Show {skipped} skipped
              </Button>
            )}
          </div>
        }
      />
    );
  } else {
    panel = (
      <div className="space-y-4" data-testid="unprepared">
        <div className="space-y-1">
          <p className="kicker mb-0">{gap.family}</p>
          <h2 className="font-serif text-xl leading-snug font-semibold tracking-tight">
            {gap.sans.length > 1 ? (
              <>
                After <span className="font-mono text-[0.9em]">{lineText(gap.sans)}</span>
              </>
            ) : (
              <>
                Against <span className="font-mono text-[0.9em]">1. {gap.move}</span>
              </>
            )}
          </h2>
          <p className="text-sm text-muted-foreground">
            {gap.name !== gap.family && <span className="font-serif italic">{gap.name.slice(gap.family.length + 1).trim()} · </span>}
            {gap.lines > 0 && `${gap.lines} named ${gap.lines === 1 ? "line" : "lines"}`}
            {gap.lines > 0 && gap.games > 0 && " · "}
            {gap.games > 0 && (
              <span className="inline-flex items-center gap-1.5">
                you faced it in {gap.games} {gap.games === 1 ? "game" : "games"} <ScoreChip sc={gap.points / gap.games} total={gap.games} />
              </span>
            )}
            {mData && mData.games > 0 && (
              <>
                {(gap.lines > 0 || gap.games > 0) && " · "}
                <span className="inline-flex items-center gap-1.5" data-testid="masters-gap" title={`Master games (2200+, over the board) that reached this position, and ${ownSide}'s score`}>
                  masters {compact(mData.games)} {mData.games === 1 ? "game" : "games"} <ScoreChip sc={masterScore(mData, side)} total={mData.games} />
                </span>
              </>
            )}
            {evals?.position && (
              <>
                {(gap.lines > 0 || gap.games > 0 || (mData?.games ?? 0) > 0) && " · "}
                <span className="whitespace-nowrap" data-testid="eval-gap" title="Engine evaluation of the position (Lichess cloud), from White's side">
                  eval <b className="font-mono text-foreground">{formatEval(evals.position)}</b>
                </span>
              </>
            )}
          </p>
        </div>

        <p className="text-sm font-medium">Your move: play it on the board.</p>

        {suggestions.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-baseline gap-2">
              <h3 className="kicker mr-auto mb-0">Main moves here</h3>
              {hasPlayers && <span className="w-20 text-right text-[11px] text-muted-foreground">Your games</span>}
              <span className="w-20 text-right text-[11px] text-muted-foreground">{mData ? "Masters" : "Named lines"}</span>
              <span className="w-11 text-right text-[11px] text-muted-foreground">Eval</span>
            </div>
            <ul className="flex flex-col">
              {suggestions.map((s) => (
                <li key={s.san}>
                  <button
                    type="button"
                    onClick={() => answer(s.san)}
                    className="flex w-full items-center gap-2 border-b border-rule/60 py-1.5 text-left text-sm last:border-b-0 hover:bg-[color-mix(in_oklab,var(--primary)_8%,transparent)] focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <b className="w-16 shrink-0 font-mono">
                      {nextNumber(gap.sans)}
                      {s.san}
                    </b>
                    <span className="min-w-0 flex-1 truncate font-serif text-[13px] text-muted-foreground italic">
                      {s.name && s.name !== gap.name && s.name !== gap.family ? s.name.replace(`${gap.family}: `, "") : ""}
                    </span>
                    {hasPlayers && (
                    <span className="inline-flex w-20 shrink-0 items-center justify-end gap-1.5 font-mono text-xs text-muted-foreground tabular-nums">
                      {s.games > 0 ? (
                        <>
                          {s.games}
                          <ScoreChip sc={s.points / s.games} total={s.games} />
                        </>
                      ) : (
                        "–"
                      )}
                    </span>
                    )}
                    <span
                      className="inline-flex w-20 shrink-0 items-center justify-end gap-1.5 font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums"
                      title={s.lines ? `${s.lines} named ${s.lines === 1 ? "line" : "lines"} in the opening database` : undefined}
                    >
                      {mData ? (
                        s.mGames > 0 ? (
                          <>
                            {compact(s.mGames)}
                            <ScoreChip sc={s.mScore} total={s.mGames} />
                          </>
                        ) : (
                          "–"
                        )
                      ) : s.lines > 0 ? (
                        s.lines
                      ) : (
                        "–"
                      )}
                    </span>
                    <span className="w-11 shrink-0 text-right font-mono text-xs text-foreground tabular-nums" title="Engine evaluation after this move (Lichess cloud), from White's side">
                      {(() => {
                        const e = evals?.moves.get(s.san);
                        return e ? formatEval(e) : e === null ? "–" : "…";
                      })()}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => skipLine(gap)}>
            <SkipForward />
            Skip this line
          </Button>
          <Button size="sm" variant="ghost" onClick={() => skipFamily(gap)}>
            Skip {gap.family}
          </Button>
        </div>

        <div className="space-y-1 border-t border-rule pt-3 text-sm text-muted-foreground">
          {saved && (
            <p>
              Saved <b className="font-mono text-foreground">{saved.move}</b> to “{saved.chapter}”.
            </p>
          )}
          <p>
            {[
              leftInFamily > 0 && `${leftInFamily} more ${leftInFamily === 1 ? "line" : "lines"} in ${gap.family}`,
              families.length > 1 && `${families.length - 1} other ${families.length === 2 ? "opening" : "openings"} to go`,
            ]
              .filter(Boolean)
              .join(" · ")}
            {skipped > 0 && (
              <>
                {(leftInFamily > 0 || families.length > 1) && " · "}
                <button type="button" onClick={() => reset(side)} className="underline-offset-4 hover:underline">
                  {skipped} skipped
                </button>
              </>
            )}
          </p>
          {families.length > 1 && (
            <p className="flex flex-wrap gap-x-2 gap-y-1">
              Next:
              {families
                .filter((f) => f.family !== gap.family)
                .slice(0, 5)
                .map((f) => (
                  <button
                    key={f.family}
                    type="button"
                    className="font-medium text-primary underline-offset-4 hover:underline"
                    onClick={() => setFocus({ family: f.family, last: [] })}
                  >
                    {f.family}
                  </button>
                ))}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <TooltipProvider>
      <ImportProvider>
        <div className="flex min-h-dvh flex-col desk overflow-x-clip lg:h-dvh lg:flex-row lg:overflow-hidden">
          <Header showTools={ready && hasPlayers} page="repertoire" />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:overflow-y-auto">
            {!(ready && loaded) ? (
              <LoadingShell />
            ) : (
              <main className={`mx-auto grid min-h-0 w-full max-w-[1600px] flex-1 grid-cols-1 lg:grid-cols-[auto_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] ${BOARD_COLUMN}`}>
                <section aria-label="Board" className="px-3 pt-4 pb-2 sm:px-4 lg:h-full lg:overflow-hidden lg:pt-4 lg:pr-4 lg:pb-3">
                  <Mat
                    fen={pos.fen}
                    orientation={side}
                    side={side}
                    board={
                      <RepBoard
                        fen={pos.fen}
                        orientation={side}
                        lastMove={pos.last}
                        onMove={answer}
                        movable={!!gap}
                        hints={hints}
                        label={pos.label}
                      />
                    }
                  >
                    <p className="flex h-9 items-center text-xs text-muted-foreground">
                      {gap ? "Play your answer. It is saved to your repertoire and the next line follows." : " "}
                    </p>
                  </Mat>
                </section>
                <aside aria-label="Unprepared lines" className="flex min-w-0 flex-col px-3 pb-6 sm:px-4 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pt-[18px] lg:pb-5 lg:pl-1">
                  <div className="relative isolate z-10 flex min-w-0 flex-1 flex-col lg:h-full lg:min-h-0">
                    <UnderSheet seed={7} dx={7} dy={8} rotate={-1} />
                    <PaperSheet as="section" className="flex min-w-0 flex-1 flex-col gap-3 p-4" aria-label="Unprepared lines">
                      <div className="flex items-center justify-between gap-2">
                        <Button asChild size="sm" variant="ghost" className="-ml-2">
                          <Link href={repertoireHref}>
                            <ArrowLeft />
                            Repertoire
                          </Link>
                        </Button>
                        <SideSwitch side={side} setSide={setSide} />
                      </div>
                      <h1 className="sr-only">Unprepared lines</h1>
                      {panel}
                    </PaperSheet>
                  </div>
                </aside>
              </main>
            )}
          </div>
          <ImportDialog />
          <PlayerManager />
          <FilterSheet />
          <ShortcutsDialog />
          <BackupDialog />
        </div>
      </ImportProvider>
    </TooltipProvider>
  );
}
