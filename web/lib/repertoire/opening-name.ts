import { loadOpenings, lookupOpening } from "@/lib/openings/lookup";
import { ROOT, type MoveNode } from "@/lib/repertoire/types";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -";

/**
 * The moves every line of a tree shares: from the start while there is only one move. A single line is all of it;
 * a tree that splits on move one has none.
 */
export function trunk(nodes: Record<string, MoveNode>): string[] {
  const out: string[] = [];
  let n = nodes[ROOT];
  while (n && n.children.length === 1) {
    n = nodes[n.children[0]];
    out.push(n.san);
  }
  return out;
}

/**
 * A chapter name from the opening database: the deepest named position on the shared trunk, so a chapter of 3.c3 lines
 * against 2...d6 is "Sicilian Defense: Delayed Alapin Variation, with d6" whatever its sub-lines are. Null for trees
 * from another start position, or with no named position on the trunk. Call after `loadOpenings()`.
 */
export function openingNameOf(nodes: Record<string, MoveNode>): string | null {
  const root = nodes[ROOT];
  if (!root || !root.fen.startsWith(START)) return null;
  const line = trunk(nodes);
  return line.length ? (lookupOpening(line)?.name ?? null) : null;
}

/** Repeated names get a number: "Sicilian Defense", "Sicilian Defense (2)". Nulls pass through. */
export function numberRepeats(names: (string | null)[]): (string | null)[] {
  const total = new Map<string, number>();
  for (const n of names) if (n) total.set(n, (total.get(n) ?? 0) + 1);
  const seen = new Map<string, number>();
  return names.map((n) => {
    if (!n || total.get(n)! < 2) return n;
    const k = (seen.get(n) ?? 0) + 1;
    seen.set(n, k);
    return k === 1 ? n : `${n} (${k})`;
  });
}

/** Suggested names for several trees (loads the opening database first). */
export async function suggestNames(trees: Record<string, MoveNode>[]): Promise<(string | null)[]> {
  await loadOpenings();
  return numberRepeats(trees.map(openingNameOf));
}
