"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChartNoAxesColumn, Check, Download, Dumbbell, MoreHorizontal, Pencil, Plus, ShieldAlert, Star, Trash2, Upload, X } from "lucide-react";
import Link from "next/link";
import type { Color } from "@/lib/engine/types";
import { cardIds, dueCount, dueIn } from "@/lib/repertoire/drill";
import { chapterToPgn } from "@/lib/repertoire/pgn";
import { useCurrentChapter, useRepertoire, useSideChapters } from "@/lib/repertoire/store";
import { moveNumber, parentMap } from "@/lib/repertoire/tree";
import { MOVE_NAGS, ROOT, type Chapter } from "@/lib/repertoire/types";
import { getAuth } from "@/lib/repertoire/lichess-auth";
import { PencilUnderline } from "@/components/explorer/ink";
import { EmptySpecimen } from "@/components/field";
import { PaperSheet, UnderSheet } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { MoveMenu } from "@/components/repertoire/MoveMenu";
import { MoveTree } from "@/components/repertoire/MoveTree";
import { DrillPanel } from "@/components/repertoire/DrillPanel";
import { GamesView } from "@/components/repertoire/GamesView";
import { GamesReportProvider, useGamesReport } from "@/components/repertoire/games-report";
import { ScoreChip } from "@/components/explorer/MoveRow";
import { usePageHref } from "@/components/layout/Header";
import { familiesOf } from "@/lib/repertoire/gaps";
import { compact, masterScore, useMasters } from "@/lib/masters";
import { usePositionEval } from "@/lib/move-evals";
import { formatEval } from "@/lib/cloud-eval";
import { isSkipped, useGaps, useSkips } from "@/components/unprepared/use-gaps";

/** Link to the Unprepared lines page, with how many openings still have common replies you have no answer for. */
function UnpreparedLink({ side }: { side: Color }) {
  const href = usePageHref("/unprepared");
  const { gaps } = useGaps(side);
  const { skips } = useSkips();
  const n = useMemo(() => (gaps ? familiesOf(gaps.filter((g) => !isSkipped(g, skips))).length : 0), [gaps, skips]);
  const label = n ? `Unprepared lines: ${n} ${n === 1 ? "opening" : "openings"} with replies you have not prepared` : "Unprepared lines";
  return (
    <IconTip label={label}>
      <Button asChild size="icon" variant="ghost" className="relative size-9">
        <Link href={href} aria-label={n ? `Unprepared lines, ${n}` : "Unprepared lines"}>
          <ShieldAlert />
          {n > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-[var(--stamp,oklch(0.6_0.17_35))] px-1 font-mono text-[10px] leading-4 text-white tabular-nums">
              {n > 99 ? "99+" : n}
            </span>
          )}
        </Link>
      </Button>
    </IconTip>
  );
}

const SIDES: { id: Color; label: string; glyph: string }[] = [
  { id: "white", label: "White", glyph: "♔" },
  { id: "black", label: "Black", glyph: "♚" },
];

/** White / Black folder tabs with chapter counts, like the explorer's. */
function SideTabs() {
  const side = useRepertoire((s) => s.side);
  const setSide = useRepertoire((s) => s.setSide);
  const chapters = useRepertoire((s) => s.chapters);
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
          <span className="font-mono text-xs text-muted-foreground tabular-nums">{chapters.filter((c) => c.side === s.id).length}</span>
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

function IconTip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

const NEW = "__new";
const IMPORT = "__import";

type Edit = null | "new" | "rename" | "deleteAll";
/** The working area: the chapter's move tree, or the side's chapters against your games. */
type View = "tree" | "games";

/** One line: the chapter picker and a few icon buttons. Naming and deleting replace that line while they happen. */
function Toolbar({ edit, setEdit, view, setView }: { edit: Edit; setEdit: (e: Edit) => void; view: View; setView: (v: View) => void }) {
  const chapters = useSideChapters();
  const ch = useCurrentChapter();
  const side = useRepertoire((s) => s.side);
  const cards = useRepertoire((s) => s.cards);
  const select = useRepertoire((s) => s.selectChapter);
  const add = useRepertoire((s) => s.addChapter);
  const rename = useRepertoire((s) => s.renameChapter);
  const remove = useRepertoire((s) => s.deleteChapter);
  const removeAll = useRepertoire((s) => s.deleteAll);
  const allChapters = useRepertoire((s) => s.chapters);
  const move = useRepertoire((s) => s.moveChapter);
  const startDrill = useRepertoire((s) => s.startDrill);
  const setImport = useRepertoire((s) => s.setImport);
  const [name, setName] = useState("");
  // Shared lines and transpositions count once, as the drill asks them once.
  const sideIds = useMemo(() => cardIds(chapters), [chapters]);
  const totalDue = dueIn(sideIds, cards);
  const totalMoves = sideIds.size;
  const index = ch ? chapters.findIndex((c) => c.id === ch.id) : -1;
  const openImport = () => setImport(getAuth() ? "studies" : "link");

  if (edit === "new" || edit === "rename") {
    return (
      <form
        className="flex items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (edit === "new") add(name);
          else if (ch) rename(ch.id, name);
          setEdit(null);
        }}
      >
        <Input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          placeholder={side === "white" ? "e.g. vs Sicilian: Alapin" : "e.g. Caro-Kann: Advance"}
          aria-label={edit === "new" ? "New chapter name" : "Chapter name"}
          className="h-9"
          onKeyDown={(e) => e.key === "Escape" && setEdit(null)}
        />
        <Button type="submit" size="icon" disabled={!name.trim()} aria-label={edit === "new" ? "Add chapter" : "Save name"}>
          <Check />
        </Button>
        <Button type="button" size="icon" variant="ghost" aria-label="Cancel" onClick={() => setEdit(null)}>
          <X />
        </Button>
      </form>
    );
  }
  if (edit === "deleteAll") {
    const n = allChapters.length;
    return (
      <div className="flex h-9 items-center justify-between gap-2 text-sm">
        <span className="min-w-0 truncate">
          Delete all {n} {n === 1 ? "chapter" : "chapters"} (White and Black) and your drill history?
        </span>
        <span className="flex shrink-0 gap-1">
          <Button size="sm" variant="destructive" onClick={() => void removeAll().then(() => setEdit(null))}>
            Delete all
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setEdit(null)}>
            Keep
          </Button>
        </span>
      </div>
    );
  }
  const newChapter = () => {
    setName("");
    setEdit("new");
  };
  return (
    <div className="flex items-center gap-1.5">
      {/* the chapter picker also holds the two ways to add one, like a Lichess study's chapter list */}
      <Select
        value={ch?.id ?? ""}
        onValueChange={(v) => (v === NEW ? newChapter() : v === IMPORT ? openImport() : select(v))}
      >
        <SelectTrigger aria-label="Chapter" className="h-9 min-w-0 flex-1 font-serif text-[15px] [&>span]:truncate">
          <SelectValue placeholder="Pick a chapter" />
        </SelectTrigger>
        <SelectContent>
          {chapters.map((c) => {
            const due = dueCount(c, cards);
            return (
              <SelectItem key={c.id} value={c.id} className="font-serif">
                {c.name}
                {due > 0 && <span className="ml-2 font-mono text-[11px] text-primary">{due} due</span>}
              </SelectItem>
            );
          })}
          {chapters.length > 0 && <SelectSeparator />}
          <SelectItem value={NEW}>
            <span className="inline-flex items-center gap-2">
              <Plus className="size-4" /> New chapter
            </span>
          </SelectItem>
          <SelectItem value={IMPORT}>
            <span className="inline-flex items-center gap-2">
              <Upload className="size-4" /> Import…
            </span>
          </SelectItem>
        </SelectContent>
      </Select>
      <UnpreparedLink side={side} />
      <IconTip label={view === "games" ? "Back to the moves" : `Compare your ${side} chapters with your games`}>
        <Button size="icon" variant={view === "games" ? "secondary" : "ghost"} className="size-9" aria-pressed={view === "games"} aria-label="Your games" onClick={() => setView(view === "games" ? "tree" : "games")}>
          <ChartNoAxesColumn />
        </Button>
      </IconTip>
      <IconTip label={`Drill all ${side} chapters: ${totalMoves} ${totalMoves === 1 ? "move" : "moves"}, ${totalDue} due`}>
        <Button size="sm" className="h-9 px-3" disabled={!totalMoves} onClick={() => startDrill("side")} aria-label={`Drill${totalDue ? `, ${totalDue} due` : ""}`}>
          Drill
          {totalDue > 0 && <span className="rounded-full bg-primary-foreground/20 px-1.5 font-mono text-xs tabular-nums">{totalDue}</span>}
        </Button>
      </IconTip>
      {ch && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" aria-label="Chapter options">
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            <DropdownMenuItem disabled={!cardIds([ch]).size} onSelect={() => startDrill(ch.id)}>
              <Dumbbell className="size-4" />
              Drill this chapter
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                setName(ch.name);
                setEdit("rename");
              }}
            >
              <Pencil className="size-4" />
              Rename
            </DropdownMenuItem>
            <DropdownMenuItem disabled={index <= 0} onSelect={() => move(ch.id, -1)}>
              <ArrowUp className="size-4" />
              Move up
            </DropdownMenuItem>
            <DropdownMenuItem disabled={index >= chapters.length - 1} onSelect={() => move(ch.id, 1)}>
              <ArrowDown className="size-4" />
              Move down
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => download(ch.name, chapterToPgn(ch))}>
              <Download className="size-4" />
              Export PGN
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => ch && void remove(ch.id)} className="text-[var(--loss-text)]">
              <Trash2 className="size-4" />
              Delete chapter
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setEdit("deleteAll")} className="text-[var(--loss-text)]">
              <Trash2 className="size-4" />
              Delete all chapters…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

/** Pinned under the tree: the selected move's glyphs, main-line and delete, and its note. */
function Notes({ ch }: { ch: Chapter }) {
  const nodeId = useRepertoire((s) => s.nodeId);
  const toggleNag = useRepertoire((s) => s.toggleNag);
  const promote = useRepertoire((s) => s.promote);
  const deleteFrom = useRepertoire((s) => s.deleteFrom);
  const setComment = useRepertoire((s) => s.setComment);
  const games = useGamesReport();
  const node = ch.nodes[nodeId];
  const [text, setText] = useState(node?.comment ?? "");
  useEffect(() => setText(ch.nodes[nodeId]?.comment ?? ""), [nodeId, ch.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const parents = useMemo(() => parentMap(ch), [ch]);
  const masters = useMasters(node && nodeId !== ROOT ? node.fen : null);
  const evalHere = usePositionEval(node && nodeId !== ROOT ? node.fen : null);
  if (!node) return null;
  const isRoot = nodeId === ROOT;
  const parent = parents.get(nodeId);
  const isMain = !parent || ch.nodes[parent].children[0] === nodeId;
  const { n, white } = isRoot ? { n: 0, white: true } : moveNumber(node);
  const save = () => setComment(nodeId, text);
  const glyphs = MOVE_NAGS.filter((g) => node.nags?.includes(g.nag)).map((g) => g.glyph).join(" ");
  const key = games.status === "ready" ? games.report.keyOf.get(ch.id)?.get(nodeId) : undefined;
  const here = key ? games.status === "ready" && games.report.byKey.get(key) : undefined;

  return (
    <section aria-label="Selected move" className="-mx-3 -mb-3 -mt-2 shrink-0 space-y-2 border-t border-rule px-3 pt-2.5 pb-3">
      <div className="flex min-h-7 flex-wrap items-center gap-1">
        <p className="mr-auto font-mono text-sm">
          {isRoot ? (
            <span className="font-serif text-muted-foreground italic">Chapter note</span>
          ) : (
            <>
              <span className="text-muted-foreground">{white ? `${n}.` : `${n}…`}</span>
              <b>{node.san}</b>
            </>
          )}
          {here && here.games > 0 && (
            <span className="ml-2 inline-flex items-center gap-1.5 align-middle font-sans text-xs text-muted-foreground" title="Your games that reached this position while following your prep, and your score from there">
              {here.games} {here.games === 1 ? "game" : "games"}
              <ScoreChip sc={here.points / here.games} total={here.games} />
            </span>
          )}
          {masters.status === "ready" && masters.data.games > 0 && (
            <span
              className="ml-2 inline-flex items-center gap-1.5 align-middle font-sans text-xs text-muted-foreground"
              title={`Master games (2200+, over the board) that reached this position, and ${ch.side === "white" ? "White" : "Black"}'s score`}
              data-testid="masters-here"
            >
              masters {compact(masters.data.games)}
              <ScoreChip sc={masterScore(masters.data, ch.side)} total={masters.data.games} />
            </span>
          )}
          {evalHere && (
            <span className="ml-2 align-middle font-sans text-xs whitespace-nowrap text-muted-foreground" title="Engine evaluation after this move (Lichess cloud), from White's side" data-testid="eval-here">
              eval <b className="font-mono text-foreground">{formatEval(evalHere)}</b>
            </span>
          )}
        </p>
        {!isRoot && (
          <>
            {/* glyphs: one small menu instead of six buttons; the button shows the glyph that is set */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="xs" variant={glyphs ? "secondary" : "ghost"} className="min-w-9 px-1.5 font-mono" aria-label={glyphs ? `Annotation: ${glyphs}` : "Annotate move"}>
                  {glyphs || "!?"}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-44">
                {MOVE_NAGS.map((g) => (
                  <DropdownMenuCheckboxItem key={g.nag} checked={node.nags?.includes(g.nag) ?? false} onSelect={(e) => e.preventDefault()} onCheckedChange={() => toggleNag(nodeId, g.nag)}>
                    <span className="w-6 font-mono">{g.glyph}</span>
                    {g.label}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="xs" variant="ghost" className="size-7 px-0" aria-label="Move options">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-52">
                <DropdownMenuItem disabled={isMain} onSelect={() => promote(nodeId)}>
                  <Star className="size-4" />
                  {isMain ? "Already the main line" : "Make main line"}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => deleteFrom(nodeId)} className="text-[var(--loss-text)]">
                  <Trash2 className="size-4" />
                  Delete from here
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
        }}
        rows={3}
        aria-label={isRoot ? "Chapter note" : "Note on this move"}
        placeholder={isRoot ? "Plans and ideas for the whole chapter…" : "Plans, traps, why this move…"}
        className="block w-full resize-none rounded-[2px] border border-rule-strong/35 border-b-[1.5px] border-b-foreground/70 bg-sheet-flat/60 px-3 py-2 font-serif text-sm outline-none placeholder:text-muted-foreground focus-visible:border-b-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
      />
    </section>
  );
}

function BuildPanel() {
  const chapters = useSideChapters();
  const ch = useCurrentChapter();
  const side = useRepertoire((s) => s.side);
  const nodeId = useRepertoire((s) => s.nodeId);
  const go = useRepertoire((s) => s.go);
  const setImport = useRepertoire((s) => s.setImport);
  const [edit, setEdit] = useState<Edit>(null);
  const view = useRepertoire((s) => s.view);
  const setView = useRepertoire((s) => s.setView);
  const empty = ch ? ch.nodes[ROOT].children.length === 0 : true;
  const games = view === "games" && chapters.length > 0;

  return (
    <>
      {/* with no chapters the empty state below carries the same two actions, so the toolbar would only repeat them */}
      {(chapters.length > 0 || edit) && (
        <div className="shrink-0 pt-1">
          <Toolbar edit={edit} setEdit={setEdit} view={view} setView={setView} />
        </div>
      )}
      <div className={cn("-mx-3 min-h-40 flex-1 overflow-y-auto px-3 py-2 max-lg:max-h-[50dvh]", (chapters.length > 0 || edit) && "border-t border-rule", !ch && "-mb-3")}>
        {games ? (
          <GamesView />
        ) : chapters.length === 0 && edit !== "new" ? (
          <EmptySpecimen
            title={`No ${side} openings yet`}
            hint="Add a chapter and play your moves on the board, or import Lichess studies or a PGN with all their variations."
            action={
              <div className="flex gap-2">
                <Button onClick={() => setEdit("new")}>
                  <Plus />
                  New chapter
                </Button>
                <Button variant="outline" onClick={() => setImport(getAuth() ? "studies" : "link")}>
                  <Upload />
                  Import
                </Button>
              </div>
            }
          />
        ) : ch && empty ? (
          <p className="py-2 text-sm text-muted-foreground">Play the first move on the board. Go back and play a different move to start a side line.</p>
        ) : ch ? (
          <MoveMenu ch={ch}>
            <MoveTree ch={ch} current={nodeId} onSelect={go} />
          </MoveMenu>
        ) : null}
      </div>
      {ch && !games && <Notes ch={ch} />}
    </>
  );
}

/** The explorer's sheet, line for line: the side tabs inside it, the working area under them. */
export function RepPanel() {
  const mode = useRepertoire((s) => s.mode);
  const side = useRepertoire((s) => s.side);
  return (
    <div className="relative isolate z-10 flex min-w-0 flex-1 flex-col lg:h-full lg:min-h-0">
      <UnderSheet seed={7} dx={7} dy={8} rotate={-1} />
      <PaperSheet as="section" className="flex min-w-0 flex-1 flex-col gap-2 p-3 pt-4 lg:h-full lg:min-h-0" aria-label={mode === "drill" ? "Drill" : "Repertoire"}>
        <SideTabs />
        {mode === "drill" ? (
          <div className="flex min-h-0 flex-1 flex-col gap-3 pt-1">
            <DrillPanel />
          </div>
        ) : (
          <GamesReportProvider side={side}>
            <BuildPanel />
          </GamesReportProvider>
        )}
      </PaperSheet>
    </div>
  );
}
