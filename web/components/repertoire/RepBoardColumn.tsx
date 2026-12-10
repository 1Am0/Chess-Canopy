"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Eraser, Repeat2 } from "lucide-react";
import type { Color } from "@/lib/engine/types";
import { useCurrentChapter, useRepertoire } from "@/lib/repertoire/store";
import { ROOT } from "@/lib/repertoire/types";
import { EvalBar } from "@/components/board/EvalBar";
import { PlayerStrip } from "@/components/board/PlayerStrip";
import { PaperSheet, Tape, UnderSheet } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { UserArrow } from "@/components/board/BoardOverlay";
import { RepBoard } from "@/components/repertoire/RepBoard";
import { positionOf, squaresOf } from "@/components/repertoire/position";

function Tip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

// The explorer's board-control card buttons, butted together like a ticket of cards.
const btn =
  "relative size-11 min-h-11 min-w-11 sm:size-9 sm:min-h-9 sm:min-w-9 rounded-none border-l-0 first:rounded-l-[2px] first:border-l last:rounded-r-[2px] hover:z-10 focus-visible:z-10";
const group = "flex items-center";

/**
 * The explorer's board column, line for line: player strips above and below, the engine bar beside the board, and the
 * controls under it, so the board is the same size and in the same place on both pages.
 */
function Mat({ fen, orientation, side, board, children }: { fen: string; orientation: Color; side: Color; board: React.ReactNode; children?: React.ReactNode }) {
  const opp: Color = side === "white" ? "black" : "white";
  const bottomIsYou = orientation === side;
  return (
    <div
      id="repertoire-board"
      className="relative isolate z-10 mx-auto w-[var(--board-size)] max-w-full scroll-mt-16 lg:mx-0 lg:w-[calc(var(--board-size)+1.25rem)]"
    >
      <UnderSheet seed={5} dx={5} dy={6} rotate={0.7} />
      <PaperSheet className="flex flex-col gap-2 p-2 lg:p-2.5" data-testid="board-mat">
        <Tape variant="sage" angle={-3} seed="mat-l" className="hidden lg:block -top-1.5 left-5" />
        <Tape variant="sage" angle={3} seed="mat-r" className="hidden lg:block -top-1.5 right-5" />
        <div data-testid="strip-top" className="pl-10 max-sm:hidden">
          <PlayerStrip you={!bottomIsYou} color={bottomIsYou ? opp : side} />
        </div>
        <div className="flex gap-2">
          <EvalBar fen={fen} orientation={orientation} />
          <div className="relative min-w-0 flex-1 shadow-print">{board}</div>
        </div>
        <div data-testid="strip-bottom" className="pl-10">
          <PlayerStrip you={bottomIsYou} color={bottomIsYou ? side : opp} />
        </div>
        <div className="pl-0 sm:pl-10">{children}</div>
      </PaperSheet>
    </div>
  );
}

/** Build mode: the chapter's tree on the board; moves you play are added to it. */
function BuildBoard() {
  const ch = useCurrentChapter();
  const side = useRepertoire((s) => s.side);
  const nodeId = useRepertoire((s) => s.nodeId);
  const play = useRepertoire((s) => s.play);
  const toggleShape = useRepertoire((s) => s.toggleShape);
  const clearShapes = useRepertoire((s) => s.clearShapes);
  const back = useRepertoire((s) => s.back);
  const forward = useRepertoire((s) => s.forward);
  const toStart = useRepertoire((s) => s.toStart);
  const toEnd = useRepertoire((s) => s.toEnd);
  const [flipped, setFlipped] = useState(false);
  const orientation: Color = flipped ? (side === "white" ? "black" : "white") : side;
  const pos = positionOf(ch, nodeId);
  const node = ch?.nodes[nodeId];

  // Other prepared moves here, as faint graphite arrows (the main line in green).
  const hints = useMemo<UserArrow[]>(() => {
    if (!ch || !node) return [];
    return node.children
      .map((id, i) => {
        const sq = squaresOf(node.fen, ch.nodes[id].san);
        return sq ? { ...sq, ink: (i === 0 ? "green" : "graphite") as UserArrow["ink"] } : null;
      })
      .filter((x): x is UserArrow => x !== null)
      .slice(0, 6);
  }, [ch, node]);
  const [showNext, setShowNext] = useState(true);

  // Arrow keys step through the line (not while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, select, [contenteditable=true], [role=dialog]") || e.altKey || e.ctrlKey || e.metaKey)) return;
      if (e.key === "ArrowLeft") back();
      else if (e.key === "ArrowRight") forward();
      else if (e.key === "ArrowUp" || e.key === "Home") toStart();
      else if (e.key === "ArrowDown" || e.key === "End") toEnd();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, forward, toStart, toEnd]);

  const atStart = nodeId === ROOT;
  const atEnd = !node?.children.length;

  return (
    <Mat
      fen={pos.fen}
      orientation={orientation}
      side={side}
      board={
        <RepBoard
          fen={pos.fen}
          orientation={orientation}
          lastMove={pos.lastMove}
          onMove={(san) => (ch ? play(san) : false)}
          movable={!!ch}
          shapes={node?.shapes}
          onDraw={ch ? toggleShape : undefined}
          hints={showNext && !node?.shapes ? hints : []}
          label={pos.label}
        />
      }
    >
      <div role="group" aria-label="Board controls" className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
        <div className={group}>
          <Tip label="Start (↑)">
            <Button variant="outline" size="icon" className={btn} onClick={toStart} disabled={atStart} aria-label="Go to start">
              <ChevronsLeft />
            </Button>
          </Tip>
          <Tip label="Previous move (←)">
            <Button variant="outline" size="icon" className={btn} onClick={back} disabled={atStart} aria-label="Previous move">
              <ChevronLeft />
            </Button>
          </Tip>
          <Tip label="Next move (→)">
            <Button variant="outline" size="icon" className={btn} onClick={forward} disabled={atEnd} aria-label="Next move">
              <ChevronRight />
            </Button>
          </Tip>
          <Tip label="End of line (↓)">
            <Button variant="outline" size="icon" className={btn} onClick={toEnd} disabled={atEnd} aria-label="Go to end">
              <ChevronsRight />
            </Button>
          </Tip>
        </div>
        <div className={group}>
          <Tip label={showNext ? "Hide arrows for prepared moves" : "Show arrows for prepared moves"}>
            <Button variant="outline" size="icon" className={btn} onClick={() => setShowNext(!showNext)} aria-pressed={showNext} aria-label="Arrows for prepared moves">
              <ChevronsRight className={cn(!showNext && "opacity-40")} />
            </Button>
          </Tip>
          <Tip label="Clear drawings. Right-drag draws an arrow, right-click a circle (Shift red, Alt blue, Ctrl yellow)">
            <Button variant="outline" size="icon" className={btn} onClick={clearShapes} disabled={!node?.shapes} aria-label="Clear drawings">
              <Eraser />
            </Button>
          </Tip>
          <Tip label="Flip board">
            <Button variant="outline" size="icon" className={btn} onClick={() => setFlipped(!flipped)} aria-pressed={flipped} aria-label="Flip board">
              <Repeat2 />
            </Button>
          </Tip>
        </div>
      </div>
    </Mat>
  );
}

/** Drill mode: the board plays the opponent; you find your moves. */
function DrillBoard() {
  const drill = useRepertoire((s) => s.drill);
  const chapters = useRepertoire((s) => s.chapters);
  const side = useRepertoire((s) => s.side);
  const drillMove = useRepertoire((s) => s.drillMove);
  const drillOpponent = useRepertoire((s) => s.drillOpponent);
  const ch = chapters.find((c) => c.id === drill?.chapterId) ?? null;
  const nodeId = drill?.nodeId ?? ROOT;
  const pos = positionOf(ch, nodeId);
  const node = ch?.nodes[nodeId];

  useEffect(() => {
    if (drill?.phase !== "opponent") return;
    const t = setTimeout(drillOpponent, 450);
    return () => clearTimeout(t);
  }, [drill?.phase, drill?.nodeId, drillOpponent]);

  const hints = useMemo<UserArrow[]>(() => {
    if (!ch || !node || drill?.phase !== "wrong") return [];
    return node.children.map((id) => squaresOf(node.fen, ch.nodes[id].san)).filter((x): x is { from: string; to: string } => !!x).map((sq) => ({ ...sq, ink: "green" }));
  }, [ch, node, drill?.phase]);
  const bad = drill?.phase === "wrong" && drill.tried ? squaresOf(node?.fen ?? pos.fen, drill.tried)?.to : null;

  return (
    <Mat
      fen={pos.fen}
      orientation={side}
      side={side}
      board={
        <RepBoard
          fen={pos.fen}
          orientation={side}
          lastMove={pos.lastMove}
          onMove={(san) => {
            drillMove(san);
            return useRepertoire.getState().drill?.nodeId !== nodeId;
          }}
          movable={drill?.phase === "your-turn" || drill?.phase === "wrong"}
          hints={hints}
          badSquare={bad ?? null}
          label={pos.label}
        />
      }
    >
      <p className="flex h-9 items-center text-xs text-muted-foreground">Find your move. The board answers for the opponent.</p>
    </Mat>
  );
}

export function RepBoardColumn() {
  const mode = useRepertoire((s) => s.mode);
  const drill = useRepertoire((s) => s.drill);
  return mode === "drill" && drill ? <DrillBoard /> : <BuildBoard />;
}
