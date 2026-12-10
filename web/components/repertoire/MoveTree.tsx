"use client";

import { useEffect, useRef } from "react";
import { moverOf, moveNumber } from "@/lib/repertoire/tree";
import { MOVE_NAGS, ROOT, type Chapter, type MoveNode } from "@/lib/repertoire/types";
import { cn } from "@/lib/utils";

const GLYPH = new Map<number, string>(MOVE_NAGS.map((n) => [n.nag, n.glyph]));

function glyphs(n: MoveNode): string {
  return (n.nags ?? []).map((x) => GLYPH.get(x) ?? "").join("");
}

interface Ctx {
  ch: Chapter;
  current: string;
  onSelect: (id: string) => void;
}

function Move({ id, number, ctx }: { id: string; number: boolean; ctx: Ctx }) {
  const n = ctx.ch.nodes[id];
  const { n: num, white } = moveNumber(n);
  const yours = moverOf(n) === ctx.ch.side;
  const active = ctx.current === id;
  const g = glyphs(n);
  return (
    <>
      <button
        type="button"
        data-node={id}
        aria-current={active ? "true" : undefined}
        onClick={() => ctx.onSelect(id)}
        className={cn(
          "rounded-[2px] px-1 py-px font-mono text-[13px] leading-6 whitespace-nowrap transition-colors hover:bg-[color-mix(in_oklab,var(--primary)_12%,transparent)] focus-visible:outline-2 focus-visible:outline-ring",
          yours ? "font-semibold text-ink" : "text-muted-foreground",
          active && "bg-[color-mix(in_oklab,var(--primary)_22%,transparent)] text-ink ring-1 ring-[color-mix(in_oklab,var(--primary)_55%,transparent)]",
        )}
      >
        {(white || number) && <span className="mr-0.5 font-normal text-muted-foreground">{white ? `${num}.` : `${num}…`}</span>}
        {n.san}
        {g && <span className={cn("ml-px", g.includes("?") ? "text-[var(--loss-text)]" : "text-[var(--win-text)]")}>{g}</span>}
        {n.shapes && <span aria-label="has drawings" className="ml-0.5 align-super text-[9px] text-primary">●</span>}
      </button>
      {n.comment && <span className="px-1 font-serif text-[13px] leading-6 text-pencil-text italic">{n.comment}</span>}
    </>
  );
}

/** Main move, then its alternatives (as indented variation blocks), then the main line continues. */
function Line({ parentId, number, ctx, depth }: { parentId: string; number: boolean; ctx: Ctx; depth: number }) {
  const out: React.ReactNode[] = [];
  let parent = ctx.ch.nodes[parentId];
  let force = number;
  while (parent.children.length) {
    const [main, ...alts] = parent.children;
    out.push(<Move key={main} id={main} number={force} ctx={ctx} />);
    force = !!ctx.ch.nodes[main].comment;
    if (alts.length) {
      out.push(
        <div key={`${main}-v`} className={cn("my-0.5 w-full border-l-2 pl-2", depth % 2 ? "border-[var(--rule-strong)]" : "border-[color-mix(in_oklab,var(--primary)_45%,transparent)]")}>
          {alts.map((a) => (
            <div key={a} className="flex flex-wrap items-baseline">
              <Move id={a} number ctx={ctx} />
              {ctx.ch.nodes[a].children.length > 0 && <Line parentId={a} number={!!ctx.ch.nodes[a].comment} ctx={ctx} depth={depth + 1} />}
            </div>
          ))}
        </div>,
      );
      force = true;
    }
    parent = ctx.ch.nodes[main];
  }
  return <>{out}</>;
}

/** The chapter as annotated move text: your moves in bold, variations indented under the move they replace. */
export function MoveTree({ ch, current, onSelect }: { ch: Chapter; current: string; onSelect: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>(`[data-node="${current}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [current]);
  const root = ch.nodes[ROOT];
  return (
    <div ref={box} data-testid="move-tree" className="flex flex-wrap items-baseline gap-y-0.5">
      {root.comment && <p className="mb-1 w-full font-serif text-sm text-pencil-text italic">{root.comment}</p>}
      <Line parentId={ROOT} number ctx={{ ch, current, onSelect }} depth={0} />
    </div>
  );
}
