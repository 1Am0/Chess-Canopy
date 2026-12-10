"use client";

import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import type { Color } from "@/lib/engine/types";
import { fetchStudyPgn, parseStudyUrl, StudyFetchError } from "@/lib/repertoire/lichess-study";
import { gameName, gameSide, parsePgn, type ParsedGame } from "@/lib/repertoire/pgn";
import { useCurrentChapter, useRepertoire } from "@/lib/repertoire/store";
import { ROOT } from "@/lib/repertoire/types";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const textareaCls =
  "min-h-40 w-full rounded-[2px] border border-rule-strong/35 border-b-[1.5px] border-b-foreground/70 bg-sheet-flat/60 px-3 py-2 font-mono text-xs leading-relaxed outline-none placeholder:text-muted-foreground focus-visible:border-b-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring";

function count(g: ParsedGame) {
  const n = Object.keys(g.nodes).length - 1;
  let lines = 0;
  for (const node of Object.values(g.nodes)) if (node.id !== ROOT && node.children.length === 0) lines++;
  return { moves: n, lines };
}

/**
 * Add lines from a Lichess study link or from PGN (pasted or a file). Every game becomes a chapter with all its
 * variations, comments, glyphs, arrows and circles, or they are all merged into the open chapter.
 */
export function RepImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const side = useRepertoire((s) => s.side);
  const importGames = useRepertoire((s) => s.importGames);
  const current = useCurrentChapter();
  const [tab, setTab] = useState<"study" | "pgn">("study");
  const [url, setUrl] = useState("");
  const [pgn, setPgn] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [games, setGames] = useState<ParsedGame[] | null>(null);
  const [source, setSource] = useState<string | undefined>();
  const [sideChoice, setSideChoice] = useState<Color | "auto">("auto");
  const [into, setInto] = useState<"new" | "current">("new");
  const file = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);

  const reset = () => {
    setGames(null);
    setError(null);
  };

  const fromText = (text: string, src?: string) => {
    const parsed = parsePgn(text);
    if (!parsed.length) {
      setError("No moves found in that PGN.");
      setGames(null);
      return;
    }
    setError(null);
    setGames(parsed);
    setSource(src);
    setSideChoice(parsed.some((g) => gameSide(g)) ? "auto" : side);
  };

  const loadStudy = async () => {
    const ref = parseStudyUrl(url);
    if (!ref) {
      setError("That does not look like a Lichess study link (lichess.org/study/…).");
      return;
    }
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setLoading(true);
    setError(null);
    try {
      const text = await fetchStudyPgn(ref, ac.signal);
      fromText(text, `lichess.org/study/${ref.studyId}${ref.chapterId ? `/${ref.chapterId}` : ""}`);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError(e instanceof StudyFetchError ? e.message : "Could not load the study.");
    } finally {
      setLoading(false);
    }
  };

  const summary = useMemo(() => (games ?? []).map((g, i) => ({ name: gameName(g, `Chapter ${i + 1}`), side: gameSide(g), skipped: g.skipped, ...count(g) })), [games]);
  const skipped = summary.reduce((a, s) => a + s.skipped, 0);

  const commit = () => {
    if (!games) return;
    const n = importGames(games, { side: sideChoice, into: into === "current" && current ? current.id : "new", source });
    toast.success(into === "current" && current ? `Merged ${n} ${n === 1 ? "game" : "games"} into “${current.name}”.` : `Added ${n} ${n === 1 ? "chapter" : "chapters"}.`);
    onOpenChange(false);
    setGames(null);
    setUrl("");
    setPgn("");
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) abort.current?.abort();
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader kicker="Add lines">
          <DialogTitle className="font-serif text-xl font-semibold tracking-tight">Import openings</DialogTitle>
          <DialogDescription>Every variation, comment, glyph, arrow and circle comes along. Stored only in this browser.</DialogDescription>
        </DialogHeader>

        {!games ? (
          <Tabs value={tab} onValueChange={(v) => { setTab(v as "study" | "pgn"); setError(null); }}>
            <TabsList className="grid h-10 w-full grid-cols-2 gap-1 bg-transparent">
              <TabsTrigger value="study" className="text-sm">Lichess study</TabsTrigger>
              <TabsTrigger value="pgn" className="text-sm">PGN</TabsTrigger>
            </TabsList>
            <TabsContent value="study" className="space-y-3 pt-2">
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadStudy();
                }}
              >
                <div className="space-y-1.5">
                  <Label htmlFor="study-url" className="label-caps">Study or chapter link</Label>
                  <Input id="study-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://lichess.org/study/abcd1234" autoComplete="off" spellCheck={false} />
                  <p className="text-xs text-muted-foreground">A study link imports every chapter; a chapter link imports that one. The study must be public or unlisted.</p>
                </div>
                <Button type="submit" className="w-full" disabled={!url.trim() || loading}>
                  {loading && <Loader2 className="animate-spin" />}
                  {loading ? "Loading study…" : "Load study"}
                </Button>
              </form>
            </TabsContent>
            <TabsContent value="pgn" className="space-y-3 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="rep-pgn" className="label-caps">PGN</Label>
                <textarea
                  id="rep-pgn"
                  className={textareaCls}
                  value={pgn}
                  onChange={(e) => setPgn(e.target.value)}
                  placeholder={"1. e4 e5 (1... c5 2. c3) 2. Nf3 Nc6 3. Bb5 { Ruy Lopez } *"}
                  spellCheck={false}
                />
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="flex-1" onClick={() => file.current?.click()}>
                  Choose .pgn file
                </Button>
                <Button type="button" className="flex-1" disabled={!pgn.trim()} onClick={() => fromText(pgn)}>
                  Read PGN
                </Button>
              </div>
              <input
                ref={file}
                type="file"
                accept=".pgn,text/plain,application/x-chess-pgn"
                className="sr-only"
                aria-label="PGN file"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  fromText(await f.text(), f.name);
                }}
              />
            </TabsContent>
            {error && (
              <p role="alert" className="mt-3 text-sm text-[var(--loss-text)]">
                {error}
              </p>
            )}
          </Tabs>
        ) : (
          <div className="space-y-4">
            <div>
              <p className="label-caps mb-1.5">
                Found {summary.length} {summary.length === 1 ? "game" : "games"}
              </p>
              <ul className="max-h-48 space-y-1 overflow-y-auto pr-1 text-sm">
                {summary.map((s, i) => (
                  <li key={i} className="flex items-baseline justify-between gap-3 border-b border-rule pb-1">
                    <span className="min-w-0 truncate font-serif">{s.name}</span>
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">
                      {s.side ? `${s.side === "white" ? "♔" : "♚"} · ` : ""}
                      {s.lines} {s.lines === 1 ? "line" : "lines"} · {s.moves} moves
                    </span>
                  </li>
                ))}
              </ul>
              {skipped > 0 && (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {skipped} illegal {skipped === 1 ? "move was" : "moves were"} skipped, with the rest of {skipped === 1 ? "its" : "their"} variation.
                </p>
              )}
            </div>

            <fieldset className="space-y-1.5">
              <legend className="label-caps mb-1.5">Repertoire for</legend>
              <div className="grid grid-cols-3 gap-1.5">
                {(["auto", "white", "black"] as const).map((v) => (
                  <Button
                    key={v}
                    type="button"
                    variant={sideChoice === v ? "default" : "outline"}
                    size="sm"
                    aria-pressed={sideChoice === v}
                    disabled={v === "auto" && !summary.some((s) => s.side)}
                    onClick={() => setSideChoice(v)}
                  >
                    {v === "auto" ? "As in study" : v === "white" ? "White" : "Black"}
                  </Button>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="label-caps mb-1.5">Add as</legend>
              <div className="grid grid-cols-2 gap-1.5">
                <Button type="button" size="sm" variant={into === "new" ? "default" : "outline"} aria-pressed={into === "new"} onClick={() => setInto("new")}>
                  New chapters
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={into === "current" ? "default" : "outline"}
                  aria-pressed={into === "current"}
                  disabled={!current}
                  onClick={() => setInto("current")}
                  className={cn("min-w-0")}
                  title={current ? `Merge into “${current.name}”` : "Open a chapter first"}
                >
                  <span className="truncate">Merge into open chapter</span>
                </Button>
              </div>
              {into === "current" && current && (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Moves already in “{current.name}” are kept; new ones become side lines. Games from another start position are skipped.
                </p>
              )}
            </fieldset>

            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1" onClick={reset}>
                Back
              </Button>
              <Button type="button" className="flex-1" onClick={commit}>
                Import
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
