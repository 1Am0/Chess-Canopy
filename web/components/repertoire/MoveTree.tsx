"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { moverOf, moveNumber, parentMap } from "@/lib/repertoire/tree";
import { MOVE_NAGS, ROOT, type Chapter, type MoveNode } from "@/lib/repertoire/types";
import { cn } from "@/lib/utils";

const GLYPH = new Map<number, string>(MOVE_NAGS.map((n) => [n.nag, n.glyph]));
const glyphs = (n: MoveNode) => (n.nags ?? []).map((x) => GLYPH.get(x) ?? "").join("");

interface Ctx {
  ch: Chapter;
  current: string;
  onSelect: (id: string) => void;
  collapsed: Set<string>;
  toggle: (id: string) => void;
}

/** A run of moves with no choices in it: from `start` on, while there is exactly one reply. Ends on a leaf or a branch. */
function segment(ch: Chapter, start: string): string[] {
  const ids = [start];
  let n = ch.nodes[start];
  while (n.children.length === 1) {
    n = ch.nodes[n.children[0]];
    ids.push(n.id);
  }
  return ids;
}

function Move({ id, first, ctx }: { id: string; first: boolean; ctx: Ctx }) {
  const n = ctx.ch.nodes[id];
  const { n: num, white } = moveNumber(n);
  const active = ctx.current === id;
  const yours = moverOf(n) === ctx.ch.side;
  const g = glyphs(n);
  return (
    <>
      <button
        type="button"
        data-node={id}
        aria-current={active ? "true" : undefined}
        onClick={() => ctx.onSelect(id)}
        className={cn(
          "rounded-[2px] px-[3px] font-mono text-[13px] leading-6 whitespace-nowrap hover:bg-[color-mix(in_oklab,var(--primary)_12%,transparent)] focus-visible:outline-2 focus-visible:outline-ring",
          yours ? "text-ink" : "text-foreground/80",
          active && "bg-primary font-semibold text-primary-foreground hover:bg-primary",
        )}
      >
        {(white || first) && <span className={cn("mr-px", !active && "text-muted-foreground")}>{white ? `${num}.` : `${num}…`}</span>}
        {n.san}
        {g && <span className={cn(!active && (g.includes("?") ? "text-[var(--loss-text)]" : "text-[var(--win-text)]"))}>{g}</span>}
      </button>
      {n.comment && <span className="px-1 font-serif text-[12.5px] leading-6 text-pencil-text italic">{n.comment}</span>}
    </>
  );
}

/** One row of the tree: a run of moves, then (unless folded) a row for every choice where the run ends. */
function Branch({ start, ctx }: { start: string; ctx: Ctx }) {
  const ids = useMemo(() => segment(ctx.ch, start), [ctx.ch, start]);
  const end = ctx.ch.nodes[ids[ids.length - 1]];
  const branches = end.children.length > 1 ? end.children : [];
  const open = branches.length > 0 && !ctx.collapsed.has(end.id);
  return (
    <li className="tree-row relative">
      <div className="flex items-start">
        {branches.length > 0 && (
          <button
            type="button"
            onClick={() => ctx.toggle(end.id)}
            aria-expanded={open}
            aria-label={open ? "Fold these lines" : `Show ${branches.length} lines`}
            className="tree-toggle relative z-[1] mt-[4px] mr-1 flex size-4 shrink-0 items-center justify-center rounded-full border border-foreground/70 bg-sheet-flat text-foreground hover:bg-primary hover:text-primary-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            {open ? <Minus className="size-2.5" strokeWidth={3} /> : <Plus className="size-2.5" strokeWidth={3} />}
          </button>
        )}
        <div className="flex min-w-0 flex-wrap items-baseline">
          {ids.map((id, i) => (
            <Move key={id} id={id} first={i === 0 || !!ctx.ch.nodes[ids[i - 1]].comment} ctx={ctx} />
          ))}
          {branches.length > 0 && !open && <span className="ml-1 font-mono text-[11px] leading-6 text-muted-foreground">+{branches.length}</span>}
        </div>
      </div>
      {open && <Branches ids={branches} ctx={ctx} />}
    </li>
  );
}

function Branches({ ids, ctx }: { ids: string[]; ctx: Ctx }) {
  return (
    <ul className="tree-branches">
      {ids.map((id) => (
        <Branch key={id} start={id} ctx={ctx} />
      ))}
    </ul>
  );
}

/**
 * The chapter as a folding tree, like ChessTempo or a Lichess study's tree view: every choice point opens a row per
 * move (the main line first), joined by guide lines; a row's toggle folds everything under it. The current move is
 * filled in, and its path is always unfolded.
 */
export function MoveTree({ ch, current, onSelect }: { ch: Chapter; current: string; onSelect: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const parents = useMemo(() => parentMap(ch), [ch]);

  // Unfold the path to the current move, then keep it in view.
  useEffect(() => {
    setCollapsed((c) => {
      let changed = false;
      const next = new Set(c);
      for (let p = parents.get(current); p; p = parents.get(p)) if (next.delete(p)) changed = true;
      return changed ? next : c;
    });
    requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-node="${current}"]`)?.scrollIntoView({ block: "nearest" }));
  }, [current, parents]);

  const ctx: Ctx = {
    ch,
    current,
    onSelect,
    collapsed,
    toggle: (id) =>
      setCollapsed((c) => {
        const n = new Set(c);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      }),
  };
  const root = ch.nodes[ROOT];
  return (
    <div ref={box} data-testid="move-tree" className="move-tree">
      {root.comment && <p className="mb-1 font-serif text-[13px] text-pencil-text italic">{root.comment}</p>}
      {root.children.length === 1 ? (
        <ul>
          <Branch start={root.children[0]} ctx={ctx} />
        </ul>
      ) : (
        <Branches ids={root.children} ctx={ctx} />
      )}
    </div>
  );
}
