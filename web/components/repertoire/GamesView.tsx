"use client";

import { useState } from "react";
import Link from "next/link";
import { usePageHref } from "@/components/layout/Header";
import { Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptySpecimen } from "@/components/field";
import { ScoreChip } from "@/components/explorer/MoveRow";
import { lineText } from "@/components/repertoire/MoveMenu";
import { useGamesReport } from "@/components/repertoire/games-report";
import { useExplorerStore } from "@/lib/store";
import { useRepertoire } from "@/lib/repertoire/store";
import { ROOT, type Chapter } from "@/lib/repertoire/types";
import type { ExitGroup } from "@/lib/repertoire/vs-games";

/** "3." or "3…" for the move played from a position (its FEN). */
function numberAt(fen: string): string {
  const [, turn, , , , full] = fen.split(" ");
  return turn === "w" ? `${full}.` : `${full}…`;
}

const SECTIONS = [
  {
    kind: "you-left" as const,
    title: "Where you played something else",
    hint: "You left your prep here. Drill the line, or add your move as a side line.",
  },
  {
    kind: "end" as const,
    title: "Where your prep ends",
    hint: "Games went on past your last prepared move. Add the usual next move to extend the line.",
  },
];

const SHOWN = 5;

function Row({ g, ch }: { g: ExitGroup; ch: Chapter }) {
  const select = useRepertoire((s) => s.selectChapter);
  const go = useRepertoire((s) => s.go);
  const play = useRepertoire((s) => s.play);
  const setView = useRepertoire((s) => s.setView);
  const node = ch.nodes[g.spot.nodeId];
  const at = g.spot.nodeId === ROOT ? "From the start" : `After ${lineText(ch, g.spot.nodeId)}`;
  const num = numberAt(node.fen);
  const open = () => {
    select(ch.id);
    go(g.spot.nodeId);
  };

  let what: React.ReactNode;
  if (g.kind === "they-left") {
    what = (
      <>
        They played <b className="font-mono">{num}{g.played}</b>
      </>
    );
  } else if (g.kind === "you-left") {
    what = (
      <>
        You played <b className="font-mono">{num}{g.played}</b>, prep is <b className="font-mono text-[var(--win-text)]">{g.prepared.map((p) => `${num}${p}`).join(", ")}</b>
      </>
    );
  } else {
    what = g.played ? (
      <>
        Prep ends; next was usually <b className="font-mono">{num}{g.played}</b>
      </>
    ) : (
      <>Prep ends here</>
    );
  }

  return (
    <li className="group flex items-center gap-2 border-b border-rule/60 py-1.5 last:border-b-0">
      <button type="button" onClick={open} className="min-w-0 flex-1 rounded-[2px] text-left focus-visible:outline-2 focus-visible:outline-ring" title="Show this position">
        <span className="block truncate text-sm">{what}</span>
        <span className="block truncate font-serif text-[12.5px] text-muted-foreground italic">
          {at} · {ch.name}
        </span>
      </button>
      <span className="w-14 shrink-0 text-right font-mono text-xs text-muted-foreground tabular-nums">
        {g.stat.games} {g.stat.games === 1 ? "game" : "games"}
      </span>
      <span className="w-12 shrink-0 text-right">
        <ScoreChip sc={g.stat.points / g.stat.games} total={g.stat.games} />
      </span>
      {g.played && (
        <Button
          size="xs"
          variant="ghost"
          className="size-7 shrink-0 px-0"
          aria-label={`Add ${num}${g.played} to ${ch.name}`}
          title={`Add ${num}${g.played} to “${ch.name}”`}
          onClick={() => {
            open();
            // show the move in the tree: for an opponent's move, the board now waits for your reply
            if (play(g.played!)) setView("tree");
          }}
        >
          <Plus />
        </Button>
      )}
    </li>
  );
}

function Section({ kind, title, hint, groups }: { kind: string; title: string; hint: string; groups: ExitGroup[] }) {
  const chapters = useRepertoire((s) => s.chapters);
  const [all, setAll] = useState(false);
  if (!groups.length) return null;
  const list = all ? groups : groups.slice(0, SHOWN);
  return (
    <section aria-label={title} data-section={kind} className="space-y-1">
      <h3 className="kicker mb-0">{title}</h3>
      <p className="text-xs text-muted-foreground">{hint}</p>
      <ul>
        {list.map((g) => {
          const ch = chapters.find((c) => c.id === g.spot.chapterId);
          return ch ? <Row key={`${g.kind}|${g.key}|${g.played}`} g={g} ch={ch} /> : null;
        })}
      </ul>
      {groups.length > SHOWN && (
        <button type="button" onClick={() => setAll(!all)} className="text-xs font-medium text-primary underline-offset-4 hover:underline">
          {all ? "Show fewer" : `Show all ${groups.length}`}
        </button>
      )}
    </section>
  );
}

/**
 * The side's chapters against your games: where games left your prep, grouped by position and sorted by how often,
 * with your score. Click a row to see the position on the board; + adds the move there to that chapter.
 */
export function GamesView() {
  const r = useGamesReport();
  const side = useRepertoire((s) => s.side);
  const setUi = useExplorerStore((s) => s.setUi);
  const Side = side === "white" ? "White" : "Black";
  const unpreparedHref = usePageHref("/unprepared");

  if (r.status === "no-players") {
    return (
      <EmptySpecimen
        title="No games yet"
        hint="Import your chess.com or Lichess games to see where they leave this repertoire."
        action={
          <Button onClick={() => setUi({ importOpen: true })}>
            <Upload />
            Import games
          </Button>
        }
      />
    );
  }
  if (r.status === "loading") return <p className="py-2 text-sm text-muted-foreground">Reading your games…</p>;
  const { report, filtered } = r;
  if (!report.keyOf.size) return <p className="py-2 text-sm text-muted-foreground">Add a {side} chapter first.</p>;
  if (!report.games)
    return <p className="py-2 text-sm text-muted-foreground">None of your games {filtered ? "matching the explorer's filters " : ""}were played as {Side}.</p>;

  const none = !report.youLeft.length && !report.ends.length && !report.theyLeft.length;
  return (
    <div className="space-y-4" data-testid="games-view">
      <p className="text-sm">
        <b className="tabular-nums">{report.inPrep}</b> of your <b className="tabular-nums">{report.games}</b> {Side} games {filtered ? "(with the explorer's filters) " : ""}
        used this repertoire
        {report.inPrep > 0 && (
          <>
            , for <b className="tabular-nums">{report.avgMoves.toFixed(1)}</b> of your moves on average
          </>
        )}
        .
      </p>
      {none ? (
        <p className="text-sm text-muted-foreground">Every game stayed inside your prep until it ended.</p>
      ) : (
        SECTIONS.map((s) => (
          <Section key={s.kind} {...s} groups={s.kind === "you-left" ? report.youLeft : report.ends} />
        ))
      )}
      <p className="border-t border-rule pt-3 text-sm text-muted-foreground">
        {report.theyLeft.length > 0 && (
          <>
            Your opponents played {report.theyLeft.length} {report.theyLeft.length === 1 ? "reply" : "replies"} you have no answer for.{" "}
          </>
        )}
        <Link href={unpreparedHref} className="font-medium text-primary underline-offset-4 hover:underline">
          Go through your unprepared lines
        </Link>
      </p>
    </div>
  );
}
