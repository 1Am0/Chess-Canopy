"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import { Chessboard } from "react-chessboard";
import { useMediaQuery } from "@/hooks/use-media-query";
import { svgDataUri, washPath } from "@/lib/paper";
import type { Color } from "@/lib/engine/types";
import type { Ink, Shape } from "@/lib/repertoire/types";
import { BoardOverlay, type UserArrow } from "@/components/board/BoardOverlay";
import { PlateDefs, PLATE_DRAGGING_STYLE, PLATE_PIECES } from "@/components/board/pieces";
import { PLATE_DARK, PLATE_FRAME, PLATE_LIGHT, PLATE_VARS, squareTile } from "@/components/board/plate-squares";

function washImage(seed: string, color: string, alpha: number): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100' viewBox='0 0 100 100'><g fill='${color}'><path transform='translate(3 3)' fill-opacity='${alpha}' d='${washPath(seed, 94, 94, 4)}'/><path transform='translate(8 2)' fill-opacity='${alpha * 0.6}' d='${washPath(`${seed}b`, 86, 96, 3)}'/></g></svg>`;
  return `url("${svgDataUri(svg)}")`;
}
const WASH = { last: "#f4efb8", sel: "#b4dde4", bad: "#f2b8ad" } as const;
const WASH_ALPHA = 0.8;
const ALL_SQUARES = Array.from({ length: 64 }, (_, i) => `${"abcdefgh"[i % 8]}${Math.floor(i / 8) + 1}`);

/** Lichess's pen keys: plain = green, Shift = red, Alt = blue, Shift+Alt or Ctrl/⌘ = yellow. */
function inkFor(e: { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }): Ink {
  if ((e.shiftKey && e.altKey) || e.ctrlKey || e.metaKey) return "ochre";
  if (e.shiftKey) return "red";
  if (e.altKey) return "blue";
  return "green";
}

export interface RepBoardProps {
  fen: string;
  orientation: Color;
  lastMove: { from: string; to: string } | null;
  /** A legal move was made on the board (SAN). Return false to snap the piece back. */
  onMove: (san: string) => boolean;
  /** Whether pieces can be moved (false while the drill's opponent is replying). */
  movable?: boolean;
  /** Saved arrows and circles of the position. */
  shapes?: Shape[];
  /** Right-click drawing; absent = drawing off (drill). */
  onDraw?: (shape: Shape) => void;
  /** Extra arrows not saved with the position (drill answers, your other moves). */
  hints?: UserArrow[];
  /** A square washed in red (the drill's wrong move). */
  badSquare?: string | null;
  label: string;
}

/**
 * The repertoire board: the explorer's plate (same squares, pieces, washes and ink), with your arrows and circles. Moves
 * by drag or click-click; right-drag draws an arrow, right-click a circle (drawing again removes it).
 */
export function RepBoard({ fen, orientation, lastMove, onMove, movable = true, shapes = [], onDraw, hints = [], badSquare, label }: RepBoardProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const box = useRef<HTMLDivElement>(null);
  const drawFrom = useRef<string | null>(null);
  const [seenFen, setSeenFen] = useState({ fen, pieces: pieceCount(fen), snap: false });
  if (seenFen.fen !== fen) {
    const pieces = pieceCount(fen);
    setSeenFen({ fen, pieces, snap: pieces > seenFen.pieces });
  }

  // Keep the 32 draggable pieces out of the Tab order and the accessibility tree (the board is one labelled image).
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fix = () => {
      el.querySelectorAll<HTMLElement>('[aria-roledescription="draggable"], [role="button"][tabindex]').forEach((n) => {
        if (n.getAttribute("tabindex") !== "-1") n.setAttribute("tabindex", "-1");
        if (n.getAttribute("aria-hidden") !== "true") n.setAttribute("aria-hidden", "true");
      });
    };
    fix();
    const mo = new MutationObserver(fix);
    mo.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["tabindex", "aria-hidden"] });
    return () => mo.disconnect();
  }, []);

  useEffect(() => setSelected(null), [fen]);

  const tryMove = (from: string, to: string): boolean => {
    if (!movable) return false;
    try {
      const m = new Chess(fen).move({ from, to, promotion: "q" });
      setSelected(null);
      return onMove(m.san);
    } catch {
      return false;
    }
  };

  const legalTargets = useMemo(() => {
    if (!selected) return [] as { to: string; capture: boolean }[];
    try {
      return new Chess(fen)
        .moves({ square: selected as never, verbose: true })
        .map((m) => ({ to: m.to, capture: m.flags.includes("c") || m.flags.includes("e") }));
    } catch {
      return [];
    }
  }, [selected, fen]);

  const { userArrows, circles } = useMemo(() => {
    const arrows: UserArrow[] = [];
    const circ: { sq: string; ink: Ink }[] = [];
    for (const s of shapes) {
      if (s.to && s.to !== s.from) arrows.push({ from: s.from, to: s.to, ink: s.ink });
      else circ.push({ sq: s.from, ink: s.ink });
    }
    return { userArrows: [...arrows, ...hints], circles: circ };
  }, [shapes, hints]);

  const squareStyles = useMemo(() => {
    const washed = new Map<string, keyof typeof WASH>();
    if (lastMove) {
      washed.set(lastMove.from, "last");
      washed.set(lastMove.to, "last");
    }
    if (badSquare) washed.set(badSquare, "bad");
    if (selected) washed.set(selected, "sel");
    const s: Record<string, React.CSSProperties> = {};
    for (const sq of ALL_SQUARES) {
      const tone = washed.get(sq);
      s[sq] =
        tone
          ? {
              backgroundImage: `${washImage(`${tone}${sq}`, WASH[tone], WASH_ALPHA)}, ${squareTile(sq)}`,
              backgroundBlendMode: "multiply, normal",
              backgroundSize: "100% 100%",
            }
          : { backgroundImage: squareTile(sq), backgroundSize: "100% 100%" };
    }
    return s;
  }, [lastMove, selected, badSquare]);

  return (
    <div
      ref={box}
      data-testid="repertoire-board"
      className="@container relative aspect-square w-full overflow-hidden rounded-[1px]"
      style={{ "--board-light": PLATE_LIGHT, "--board-dark": PLATE_DARK, ...PLATE_VARS, boxShadow: PLATE_FRAME } as React.CSSProperties}
      role="img"
      aria-label={label}
      onContextMenu={(e) => e.preventDefault()}
    >
      <PlateDefs />
      <Chessboard
        options={{
          pieces: PLATE_PIECES,
          id: "repertoire-board",
          position: fen,
          boardOrientation: orientation,
          showNotation: false,
          allowDrawingArrows: false,
          allowDragging: movable,
          animationDurationInMs: reduceMotion || seenFen.snap ? 0 : 160,
          squareStyles,
          lightSquareStyle: { backgroundColor: PLATE_LIGHT },
          darkSquareStyle: { backgroundColor: PLATE_DARK },
          dropSquareStyle: { boxShadow: "inset 0 0 0 3px rgba(255,255,255,0.75)" },
          draggingPieceStyle: PLATE_DRAGGING_STYLE,
          onPieceDrop: ({ sourceSquare, targetSquare }) => (targetSquare ? tryMove(sourceSquare, targetSquare) : false),
          onSquareMouseDown: ({ square }, e) => {
            if (e.button === 2 && onDraw) drawFrom.current = square;
          },
          onSquareMouseUp: ({ square }, e) => {
            if (e.button !== 2 || !onDraw || !drawFrom.current) return;
            const from = drawFrom.current;
            drawFrom.current = null;
            onDraw({ from, ...(square !== from ? { to: square } : {}), ink: inkFor(e) });
          },
          onSquareClick: ({ square }) => {
            if (!movable) return;
            if (selected && selected !== square && tryMove(selected, square)) return;
            try {
              const chess = new Chess(fen);
              const piece = chess.get(square as never);
              setSelected(piece && piece.color === chess.turn() && selected !== square ? square : null);
            } catch {
              setSelected(null);
            }
          },
        }}
      />
      <BoardOverlay orientation={orientation} arrows={[]} userArrows={userArrows} marks={{ targets: legalTargets, circles }} />
    </div>
  );
}

function pieceCount(fen: string): number {
  return fen.split(" ")[0].replace(/[^a-zA-Z]/g, "").length;
}
