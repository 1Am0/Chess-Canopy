"use client";

import { Chessboard } from "react-chessboard";
import type { Stats } from "@/lib/engine/types";
import { PlateDefs, PLATE_PIECES } from "@/components/board/pieces";
import { PLATE_DARK, PLATE_FRAME, PLATE_LIGHT, PLATE_VARS, squareTile } from "@/components/board/plate-squares";
import { WdbBar } from "@/components/explorer/WdbBar";
import { ScoreChip } from "@/components/explorer/MoveRow";

const FEN = "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2"; // 1.e4 c5

function stats(wins: number, draws: number, losses: number): Stats {
  const total = wins + draws + losses;
  return { wins, draws, losses, total, winRate: wins / total, drawRate: draws / total, lossRate: losses / total };
}

const ROWS = [
  { san: "Nf3", name: "Sicilian Defense", s: stats(12, 4, 8) },
  { san: "c3", name: "Alapin Variation", s: stats(3, 2, 4) },
  { san: "Nc3", name: "Closed Sicilian", s: stats(3, 1, 1) },
  { san: "d4", name: "Smith-Morra Gambit", s: stats(0, 0, 2) },
];

const SQUARES: Record<string, React.CSSProperties> = Object.fromEntries(
  "abcdefgh".split("").flatMap((f) => [1, 2, 3, 4, 5, 6, 7, 8].map((r) => [`${f}${r}`, { backgroundImage: squareTile(`${f}${r}`), backgroundSize: "100% 100%" }])),
);

/**
 * What the explorer shows, as a still: the board after 1.e4 c5 and the next-move table with made-up results. Not
 * interactive; it is there so a first-time visitor can see what they get before importing anything.
 */
export function SamplePreview() {
  return (
    <figure aria-label="Example: your results after 1.e4 c5" className="rounded-[3px] border border-rule bg-[var(--sheet)] p-4 shadow-[0_1px_2px_var(--btn-drop),0_12px_32px_-18px_var(--shadow-ink)] sm:p-5">
      <figcaption className="mb-3 flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium text-foreground">
          1. e4 c5 <span className="font-normal text-muted-foreground">· you as White</span>
        </span>
        <span className="label-caps text-[11px] text-muted-foreground">Example</span>
      </figcaption>
      <div
        aria-hidden
        className="pointer-events-none relative mx-auto aspect-square w-full max-w-[320px] overflow-hidden rounded-[1px]"
        style={{ ...PLATE_VARS, boxShadow: PLATE_FRAME } as React.CSSProperties}
      >
        <PlateDefs />
        <Chessboard
          options={{
            id: "welcome-sample",
            pieces: PLATE_PIECES,
            position: FEN,
            showNotation: false,
            allowDragging: false,
            allowDrawingArrows: false,
            animationDurationInMs: 0,
            squareStyles: SQUARES,
            lightSquareStyle: { backgroundColor: PLATE_LIGHT },
            darkSquareStyle: { backgroundColor: PLATE_DARK },
          }}
        />
      </div>
      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="label-caps border-b border-rule text-left text-[11px] text-muted-foreground">
            <th className="py-1.5 font-medium">Move</th>
            <th className="w-12 py-1.5 pr-2 text-right font-medium">Games</th>
            <th className="w-[42%] px-2 py-1.5 font-medium">
              <span className="sr-only">Results</span>
            </th>
            <th className="w-14 py-1.5 text-right font-medium">Score</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r.san} className="border-b border-rule/60 last:border-0">
              <td className="py-1.5 leading-tight">
                <span className="font-mono font-semibold text-foreground">{r.san}</span>
                <span className="block truncate font-serif text-xs text-muted-foreground italic">{r.name}</span>
              </td>
              <td className="pr-2 text-right tabular-nums">{r.s.total}</td>
              <td className="px-2">
                <WdbBar stats={r.s} side="white" />
              </td>
              <td className="text-right">
                <ScoreChip sc={(r.s.wins + r.s.draws / 2) / r.s.total} total={r.s.total} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
