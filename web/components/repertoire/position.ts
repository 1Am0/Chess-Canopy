import { Chess } from "chess.js";
import { pathTo } from "@/lib/repertoire/tree";
import { ROOT, type Chapter } from "@/lib/repertoire/types";
import { describePosition } from "@/components/board/describe-position";

/** FEN, last move and board label of a node. */
export function positionOf(ch: Chapter | null, nodeId: string) {
  if (!ch || !ch.nodes[nodeId]) return { fen: new Chess().fen(), lastMove: null, label: "Chess board. Starting position.", sans: [] as string[], path: [] as string[] };
  const path = pathTo(ch, nodeId);
  const sans = path.map((id) => ch.nodes[id].san);
  const node = ch.nodes[nodeId];
  let lastMove: { from: string; to: string } | null = null;
  if (nodeId !== ROOT) {
    const parentFen = path.length > 1 ? ch.nodes[path[path.length - 2]].fen : ch.nodes[ROOT].fen;
    try {
      const m = new Chess(parentFen).move(node.san);
      lastMove = { from: m.from, to: m.to };
    } catch {
      /* stored moves are legal */
    }
  }
  const turn = node.fen.split(" ")[1] === "b" ? "b" : "w";
  return { fen: node.fen, lastMove, label: `Chess board. ${describePosition(sans, turn)}`, sans, path };
}

/** From/to squares of a SAN move in `fen`. */
export function squaresOf(fen: string, san: string): { from: string; to: string } | null {
  try {
    const m = new Chess(fen).move(san);
    return { from: m.from, to: m.to };
  } catch {
    return null;
  }
}
