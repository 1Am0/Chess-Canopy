"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, Download, Dumbbell, Pencil, Plus, Star, Trash2, Upload, X } from "lucide-react";
import type { Color } from "@/lib/engine/types";
import { dueCount } from "@/lib/repertoire/drill";
import { chapterToPgn } from "@/lib/repertoire/pgn";
import { useCurrentChapter, useRepertoire, useSideChapters } from "@/lib/repertoire/store";
import { countLines, countMoves, moveNumber, parentMap } from "@/lib/repertoire/tree";
import { MOVE_NAGS, ROOT, type Chapter } from "@/lib/repertoire/types";
import { PencilUnderline } from "@/components/explorer/ink";
import { EmptySpecimen, Kicker } from "@/components/field";
import { PaperSheet, UnderSheet } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { MoveTree } from "@/components/repertoire/MoveTree";
import { RepImportDialog } from "@/components/repertoire/RepImportDialog";
import { DrillPanel } from "@/components/repertoire/DrillPanel";

const SIDES: { id: Color; label: string; glyph: string }[] = [
  { id: "white", label: "White", glyph: "♔" },
  { id: "black", label: "Black", glyph: "♚" },
];

function SideTabs() {
  const side = useRepertoire((s) => s.side);
  const setSide = useRepertoire((s) => s.setSide);
  return (
    <ToggleGroup
      type="single"
      value={side}
      onValueChange={(v) => (v === "white" || v === "black") && setSide(v)}
      aria-label="Repertoire side"
      className="grid h-11 w-full shrink-0 grid-cols-2 items-end gap-1.5"
    >
      {SIDES.map((s) => (
        <ToggleGroupItem
          key={s.id}
          value={s.id}
          aria-label={`Repertoire as ${s.label}`}
          className="group/side folder-tab h-[calc(100%-4px)] [&:not([data-state=on])]:[--tab-fill:color-mix(in_oklab,var(--sheet-under)_78%,var(--rule-strong))] min-w-0 flex-1 justify-center gap-2 rounded-none border-0 bg-transparent px-2 shadow-none hover:bg-transparent data-[state=on]:h-full data-[state=on]:bg-transparent data-[state=on]:text-ink data-[state=on]:shadow-none [&:not(:first-child)]:ml-0"
        >
          <span aria-hidden className={cn("text-xl leading-none text-foreground", s.id === "white" && "[text-shadow:0_0_1px_currentColor]")}>
            {s.glyph}
          </span>
          <span className="relative font-semibold">
            {s.label}
            <PencilUnderline seed={s.id} tone="ink" className="-bottom-[3px] hidden group-data-[state=on]/side:block" />
          </span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

function download(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/x-chess-pgn" }));
  a.download = `${name.replace(/[^\w\- ]+/g, "").trim() || "repertoire"}.pgn`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function ChapterRow({ ch, first, last }: { ch: Chapter; first: boolean; last: boolean }) {
  const active = useRepertoire((s) => s.chapterId === ch.id);
  const cards = useRepertoire((s) => s.cards);
  const select = useRepertoire((s) => s.selectChapter);
  const rename = useRepertoire((s) => s.renameChapter);
  const remove = useRepertoire((s) => s.deleteChapter);
  const move = useRepertoire((s) => s.moveChapter);
  const startDrill = useRepertoire((s) => s.startDrill);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(ch.name);
  const [confirm, setConfirm] = useState(false);
  const lines = countLines(ch);
  const moves = countMoves(ch, ch.side);
  const due = dueCount(ch, cards);

  return (
    <li
      className={cn(
        "group/row relative rounded-[2px] border px-2.5 py-2 transition-colors",
        active ? "border-[color-mix(in_oklab,var(--primary)_45%,transparent)] bg-[color-mix(in_oklab,var(--primary)_9%,transparent)]" : "border-transparent hover:bg-[color-mix(in_oklab,var(--foreground)_4%,transparent)]",
      )}
    >
      {editing ? (
        <form
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            rename(ch.id, name);
            setEditing(false);
          }}
        >
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} aria-label="Chapter name" className="h-8" onKeyDown={(e) => e.key === "Escape" && setEditing(false)} />
          <Button type="submit" size="icon" variant="ghost" className="size-8" aria-label="Save name">
            <Check />
          </Button>
          <Button type="button" size="icon" variant="ghost" className="size-8" aria-label="Cancel" onClick={() => setEditing(false)}>
            <X />
          </Button>
        </form>
      ) : confirm ? (
        <div className="flex items-center justify-between gap-2 text-sm">
          <span>
            Delete <b className="font-serif">{ch.name}</b> and its {moves} {moves === 1 ? "move" : "moves"}?
          </span>
          <span className="flex shrink-0 gap-1">
            <Button size="sm" variant="destructive" onClick={() => void remove(ch.id)}>
              Delete
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
              Keep
            </Button>
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <button type="button" onClick={() => select(ch.id)} aria-current={active ? "true" : undefined} className={cn("min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-ring", active && "basis-full")}>
            <span className="block truncate font-serif text-[15px] leading-tight text-ink">{ch.name}</span>
            <span className="block truncate font-mono text-[11px] text-muted-foreground">
              {lines} {lines === 1 ? "line" : "lines"} · {moves} of your moves
              {due > 0 && <span className="text-primary"> · {due} to review</span>}
            </span>
          </button>
          <span className={cn("hidden shrink-0 items-center -ml-1.5", active && "flex")}>
            <Button size="icon" variant="ghost" className="size-7" aria-label={`Drill ${ch.name}`} title="Drill this chapter" disabled={!moves} onClick={() => startDrill(ch.id)}>
              <Dumbbell />
            </Button>
            <Button size="icon" variant="ghost" className="size-7" aria-label={`Rename ${ch.name}`} title="Rename" onClick={() => { setName(ch.name); setEditing(true); }}>
              <Pencil />
            </Button>
            <Button size="icon" variant="ghost" className="size-7" aria-label="Move up" title="Move up" disabled={first} onClick={() => move(ch.id, -1)}>
              <ArrowUp />
            </Button>
            <Button size="icon" variant="ghost" className="size-7" aria-label="Move down" title="Move down" disabled={last} onClick={() => move(ch.id, 1)}>
              <ArrowDown />
            </Button>
            <Button size="icon" variant="ghost" className="size-7" aria-label={`Export ${ch.name} as PGN`} title="Export PGN" onClick={() => download(ch.name, chapterToPgn(ch))}>
              <Download />
            </Button>
            <Button size="icon" variant="ghost" className="size-7" aria-label={`Delete ${ch.name}`} title="Delete" onClick={() => setConfirm(true)}>
              <Trash2 />
            </Button>
          </span>
        </div>
      )}
    </li>
  );
}

function NewChapter({ onDone }: { onDone: () => void }) {
  const add = useRepertoire((s) => s.addChapter);
  const side = useRepertoire((s) => s.side);
  const [name, setName] = useState("");
  return (
    <form
      className="flex items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        add(name);
        onDone();
      }}
    >
      <Input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={side === "white" ? "e.g. vs Sicilian: Alapin" : "e.g. Caro-Kann: Advance"}
        aria-label="New chapter name"
        className="h-8"
        onKeyDown={(e) => e.key === "Escape" && onDone()}
      />
      <Button type="submit" size="sm" disabled={!name.trim()}>
        Add
      </Button>
      <Button type="button" size="icon" variant="ghost" className="size-8" aria-label="Cancel" onClick={onDone}>
        <X />
      </Button>
    </form>
  );
}

/** Glyphs, main-line, delete and comment for the selected move. */
function NodeEditor({ ch }: { ch: Chapter }) {
  const nodeId = useRepertoire((s) => s.nodeId);
  const toggleNag = useRepertoire((s) => s.toggleNag);
  const promote = useRepertoire((s) => s.promote);
  const deleteFrom = useRepertoire((s) => s.deleteFrom);
  const setComment = useRepertoire((s) => s.setComment);
  const node = ch.nodes[nodeId];
  const [text, setText] = useState(node?.comment ?? "");
  useEffect(() => setText(ch.nodes[nodeId]?.comment ?? ""), [nodeId, ch.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const parents = useMemo(() => parentMap(ch), [ch]);
  if (!node) return null;
  const isRoot = nodeId === ROOT;
  const parent = parents.get(nodeId);
  const isMain = !parent || ch.nodes[parent].children[0] === nodeId;
  const { n, white } = isRoot ? { n: 0, white: true } : moveNumber(node);
  const save = () => setComment(nodeId, text);

  return (
    <section aria-label="Selected move" className="space-y-2.5 border-t border-rule pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-serif text-base">
          {isRoot ? (
            <span className="italic text-muted-foreground">Start of chapter</span>
          ) : (
            <>
              <span className="font-mono text-sm text-muted-foreground">{white ? `${n}.` : `${n}…`}</span> <b className="font-mono">{node.san}</b>
              {!isMain && <span className="ml-2 text-xs text-muted-foreground">side line</span>}
            </>
          )}
        </p>
        {!isRoot && (
          <div className="flex gap-1">
            <Button size="sm" variant="outline" disabled={isMain} onClick={() => promote(nodeId)} title="Make this move the main line">
              <Star />
              Main line
            </Button>
            <Button size="sm" variant="outline" onClick={() => deleteFrom(nodeId)} title="Delete this move and everything after it">
              <Trash2 />
              Delete from here
            </Button>
          </div>
        )}
      </div>
      {!isRoot && (
        <div role="group" aria-label="Move annotation" className="flex flex-wrap gap-1">
          {MOVE_NAGS.map((g) => {
            const on = node.nags?.includes(g.nag) ?? false;
            return (
              <Button
                key={g.nag}
                size="xs"
                variant={on ? "default" : "outline"}
                aria-pressed={on}
                title={g.label}
                aria-label={g.label}
                className="min-w-9 font-mono"
                onClick={() => toggleNag(nodeId, g.nag)}
              >
                {g.glyph}
              </Button>
            );
          })}
        </div>
      )}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
        }}
        rows={3}
        aria-label={isRoot ? "Chapter note" : "Note on this move"}
        placeholder={isRoot ? "A note on the whole chapter: plans, ideas, what to look out for…" : "Plans, traps, why this move…"}
        className="w-full resize-y rounded-[2px] border border-rule-strong/35 border-b-[1.5px] border-b-foreground/70 bg-sheet-flat/60 px-3 py-2 font-serif text-sm outline-none placeholder:text-muted-foreground focus-visible:border-b-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
      />
    </section>
  );
}

function ChapterView({ ch }: { ch: Chapter }) {
  const nodeId = useRepertoire((s) => s.nodeId);
  const go = useRepertoire((s) => s.go);
  const empty = ch.nodes[ROOT].children.length === 0;
  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div>
        <Kicker>{ch.source ? `Imported · ${ch.source}` : "Chapter"}</Kicker>
        <h2 className="font-serif text-xl leading-tight font-semibold text-ink">{ch.name}</h2>
      </div>
      {empty ? (
        <p className="rounded-[2px] border border-dashed border-rule-strong px-3 py-4 text-sm text-muted-foreground">
          Play the first move on the board to start this chapter. Every move you play is added; go back and play another
          move to branch off a side line.
        </p>
      ) : (
        <div className="max-h-[42dvh] overflow-y-auto pr-1 lg:max-h-none lg:min-h-24 lg:flex-1">
          <MoveTree ch={ch} current={nodeId} onSelect={go} />
        </div>
      )}
      <NodeEditor ch={ch} />
    </div>
  );
}

function BuildPanel() {
  const chapters = useSideChapters();
  const ch = useCurrentChapter();
  const side = useRepertoire((s) => s.side);
  const cards = useRepertoire((s) => s.cards);
  const startDrill = useRepertoire((s) => s.startDrill);
  const [adding, setAdding] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const totalDue = chapters.reduce((a, c) => a + dueCount(c, cards), 0);
  const totalMoves = chapters.reduce((a, c) => a + countMoves(c, c.side), 0);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Kicker as="h2">
          {chapters.length} {chapters.length === 1 ? "chapter" : "chapters"} as {side}
        </Kicker>
        <div className="flex gap-1.5">
          <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}>
            <Upload />
            Import
          </Button>
          <Button size="sm" variant="outline" onClick={() => setAdding(true)} disabled={adding}>
            <Plus />
            New chapter
          </Button>
          <Button size="sm" disabled={!totalMoves} onClick={() => startDrill("side")} title={`Drill all ${side} chapters`}>
            <Dumbbell />
            Drill{totalDue ? ` (${totalDue})` : ""}
          </Button>
        </div>
      </div>
      {adding && <NewChapter onDone={() => setAdding(false)} />}
      {chapters.length === 0 && !adding ? (
        <EmptySpecimen
          title={`No ${side} openings yet`}
          hint="Add a chapter and play your moves on the board, or import a Lichess study or a PGN with all its variations."
          action={
            <div className="flex gap-2">
              <Button onClick={() => setAdding(true)}>
                <Plus />
                New chapter
              </Button>
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <Upload />
                Import
              </Button>
            </div>
          }
        />
      ) : (
        <ul aria-label="Chapters" className="max-h-56 space-y-0.5 overflow-y-auto pr-1">
          {chapters.map((c, i) => (
            <ChapterRow key={c.id} ch={c} first={i === 0} last={i === chapters.length - 1} />
          ))}
        </ul>
      )}
      {ch && <div className="border-t border-rule pt-3"><ChapterView ch={ch} /></div>}
      <RepImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </>
  );
}

export function RepPanel() {
  const mode = useRepertoire((s) => s.mode);
  return (
    <div className="relative isolate flex min-h-0 flex-1 flex-col">
      <SideTabs />
      <div className="relative isolate -mt-px flex min-h-0 flex-1 flex-col">
        <UnderSheet seed="rep-panel" dx={6} dy={7} rotate={-0.6} />
        <PaperSheet as="section" className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:p-4" aria-label={mode === "drill" ? "Drill" : "Repertoire"}>
          {mode === "drill" ? <DrillPanel /> : <BuildPanel />}
        </PaperSheet>
      </div>
    </div>
  );
}
