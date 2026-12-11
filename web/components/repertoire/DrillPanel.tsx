"use client";

import { useEffect, useMemo } from "react";
import { ArrowRight, Eye, X } from "lucide-react";
import { useRepertoire } from "@/lib/repertoire/store";
import { cardIds, dueIn } from "@/lib/repertoire/drill";
import { moveNumber, pathTo } from "@/lib/repertoire/tree";
import { ROOT } from "@/lib/repertoire/types";
import { Kicker } from "@/components/field";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function Stat({ label, value, tone }: { label: string; value: number; tone?: "good" | "bad" }) {
  return (
    <div className="flex flex-col items-center rounded-[2px] border border-rule px-3 py-1.5">
      <span className={cn("font-mono text-xl tabular-nums", tone === "good" && "text-[var(--win-text)]", tone === "bad" && "text-[var(--loss-text)]")}>{value}</span>
      <span className="label-caps text-[10px] text-muted-foreground">{label}</span>
    </div>
  );
}

/** The drill: prompt, feedback, the line so far and the session score. */
export function DrillPanel() {
  const drill = useRepertoire((s) => s.drill);
  const cards = useRepertoire((s) => s.cards);
  const side = useRepertoire((s) => s.side);
  const next = useRepertoire((s) => s.drillNext);
  const restart = useRepertoire((s) => s.startDrill);
  const reveal = useRepertoire((s) => s.drillReveal);
  const stop = useRepertoire((s) => s.stopDrill);
  const ch = drill?.tree ?? null;
  // Distinct moves in this drill: shared lines and transpositions counted once.
  const ids = useMemo(() => cardIds(drill?.trees ?? []), [drill?.trees]);
  const due = useMemo(() => dueIn(ids, cards), [ids, cards]);

  // Enter / Space: next line when one is complete.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (drill?.phase === "done" && (e.key === "Enter" || e.key === " ") && !(e.target as HTMLElement)?.closest("button, input, textarea")) {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drill?.phase, next]);

  if (!drill) return null;
  const node = ch?.nodes[drill.nodeId];
  const line = ch ? pathTo(ch, drill.nodeId) : [];
  const answers = ch && node && drill.phase === "wrong" ? node.children.map((id) => ch.nodes[id].san) : [];
  const scope = drill.scope === "side" ? `All ${side} chapters` : (ch?.name ?? "");

  let title: React.ReactNode;
  let body: React.ReactNode = null;
  if (drill.phase === "empty") {
    title = "Nothing to drill";
    body = <p className="text-sm text-muted-foreground">Add some moves to {drill.scope === "side" ? "your chapters" : "this chapter"} first.</p>;
  } else if (drill.phase === "finished") {
    title = <span className="text-[var(--win-text)]">Every move reviewed</span>;
    body = (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">You went through each of your moves once this session.</p>
        <Button onClick={() => restart(drill.scope)} variant="outline" className="w-full">
          Go through them again
        </Button>
      </div>
    );
  } else if (drill.phase === "your-turn") {
    title = drill.nodeId === ROOT ? "Your move. How do you start?" : "Your move";
  } else if (drill.phase === "opponent") {
    title = "Opponent is replying…";
  } else if (drill.phase === "wrong") {
    title = <span className="text-[var(--loss-text)]">{drill.tried ? `${drill.tried} is not in your repertoire` : "The answer"}</span>;
    body = (
      <p className="text-sm">
        Your prepared {answers.length === 1 ? "move is" : "moves are"} <b className="font-mono text-[var(--win-text)]">{answers.join(", ")}</b>. Play it on the board to go on.
      </p>
    );
  } else {
    title = <span className="text-[var(--win-text)]">Line complete</span>;
    body = (
      <Button onClick={next} className="w-full">
        Next line
        <ArrowRight />
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Kicker>Drill · {scope}</Kicker>
          <p className="font-mono text-[11px] text-muted-foreground">
            {ids.size} {ids.size === 1 ? "move" : "moves"} · {due} due
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={stop}>
          <X />
          Stop
        </Button>
      </div>

      <div aria-live="polite" className="space-y-2">
        <h2 className="font-serif text-2xl leading-tight font-semibold text-ink">{title}</h2>
        {body}
        {drill.phase === "your-turn" && (
          <Button variant="ghost" size="sm" onClick={reveal}>
            <Eye />
            Show the answer
          </Button>
        )}
      </div>

      {node?.comment && drill.phase !== "your-turn" && (
        <p className="rounded-[2px] border-l-2 border-[color-mix(in_oklab,var(--primary)_45%,transparent)] bg-[color-mix(in_oklab,var(--primary)_6%,transparent)] px-3 py-2 font-serif text-sm italic">
          {node.comment}
        </p>
      )}

      {ch && line.length > 0 && (
        <p className="font-mono text-[13px] leading-6 text-muted-foreground" aria-label="Line so far">
          {line.map((id, i) => {
            const n = ch.nodes[id];
            const { n: num, white } = moveNumber(n);
            return (
              <span key={id} className={cn(i === line.length - 1 && "font-semibold text-ink")}>
                {white ? `${num}.` : i === 0 ? `${num}…` : ""}
                {n.san}{" "}
              </span>
            );
          })}
        </p>
      )}

      <div className="flex gap-2">
        <Stat label="Right" value={drill.correct} tone="good" />
        <Stat label="Missed" value={drill.wrong} tone="bad" />
        <Stat label="Lines" value={drill.lines} />
      </div>
      <p className="text-xs text-muted-foreground">
        Moves you miss come back in ten minutes; moves you know come back after a day, then three, then less and less often.
      </p>
    </div>
  );
}
