"use client";

import { useState, type ReactNode } from "react";
import { ClipboardCopy, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { useRepertoire } from "@/lib/repertoire/store";
import { moveNumber, parentMap, pathTo } from "@/lib/repertoire/tree";
import { MOVE_NAGS, ROOT, type Chapter } from "@/lib/repertoire/types";

/** The moves from the start to `id`, as PGN movetext ("1. e4 c5 2. Nf3"). */
export function lineText(ch: Chapter, id: string): string {
  const out: string[] = [];
  pathTo(ch, id).forEach((nid, i) => {
    const n = ch.nodes[nid];
    const { n: num, white } = moveNumber(n);
    if (white) out.push(`${num}.`);
    else if (i === 0) out.push(`${num}...`);
    out.push(n.san);
  });
  return out.join(" ");
}

/**
 * Right-click (or long-press, or the context-menu key) on a move in the tree, as on Lichess and chess.com: the move is
 * selected and its options open where you clicked. The same actions stay in the ⋯ menu under the tree.
 */
export function MoveMenu({ ch, children }: { ch: Chapter; children: ReactNode }) {
  const [id, setId] = useState<string | null>(null);
  const go = useRepertoire((s) => s.go);
  const promote = useRepertoire((s) => s.promote);
  const deleteFrom = useRepertoire((s) => s.deleteFrom);
  const toggleNag = useRepertoire((s) => s.toggleNag);
  const node = id ? ch.nodes[id] : null;
  const parent = id ? parentMap(ch).get(id) : undefined;
  const isMain = !parent || ch.nodes[parent].children[0] === id;

  return (
    <ContextMenu modal={false}>
      <ContextMenuTrigger
        asChild
        onContextMenu={(e) => {
          const el = (e.target as HTMLElement).closest<HTMLElement>("[data-node]");
          const nid = el?.dataset.node;
          // only moves have a menu (preventDefault also keeps Radix from opening an empty one)
          if (!nid || nid === ROOT || !ch.nodes[nid]) {
            e.preventDefault();
            e.stopPropagation();
            setId(null);
            return;
          }
          setId(nid);
          go(nid);
        }}
      >
        <div>{children}</div>
      </ContextMenuTrigger>
      {node && id && (
        <ContextMenuContent className="min-w-52" aria-label={`Move ${node.san}`}>
          <ContextMenuItem disabled={isMain} onSelect={() => promote(id)}>
            <Star />
            {isMain ? "Already the main line" : "Make main line"}
          </ContextMenuItem>
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <span className="w-4 text-center font-mono text-[13px]">!?</span>
              Annotate
            </ContextMenuSubTrigger>
            <ContextMenuSubContent className="min-w-44">
              {MOVE_NAGS.map((g) => (
                <ContextMenuCheckboxItem key={g.nag} checked={node.nags?.includes(g.nag) ?? false} onSelect={(e) => e.preventDefault()} onCheckedChange={() => toggleNag(id, g.nag)}>
                  <span className="w-6 font-mono">{g.glyph}</span>
                  {g.label}
                </ContextMenuCheckboxItem>
              ))}
            </ContextMenuSubContent>
          </ContextMenuSub>
          <ContextMenuItem
            onSelect={() => {
              const text = lineText(ch, id);
              navigator.clipboard?.writeText(text).then(
                () => toast.success("Line copied"),
                () => toast.error("Could not copy"),
              );
            }}
          >
            <ClipboardCopy />
            Copy line as PGN
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem variant="destructive" onSelect={() => deleteFrom(id)}>
            <Trash2 />
            Delete from here
          </ContextMenuItem>
        </ContextMenuContent>
      )}
    </ContextMenu>
  );
}
