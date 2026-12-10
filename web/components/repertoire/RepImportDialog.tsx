"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowDownAZ, BookOpen, Clock, ExternalLink, Loader2, Search } from "lucide-react";
import type { Color } from "@/lib/engine/types";
import { connectWithToken, disconnect, listStudies, startLogin, useLichessAuth, type StudyMeta } from "@/lib/repertoire/lichess-auth";
import { fetchStudyPgn, parseStudyUrl, StudyFetchError } from "@/lib/repertoire/lichess-study";
import { gameName, gameSide, parsePgn, type ParsedGame } from "@/lib/repertoire/pgn";
import { useCurrentChapter, useRepertoire, type ImportTab } from "@/lib/repertoire/store";
import { suggestNames } from "@/lib/repertoire/opening-name";
import { ROOT } from "@/lib/repertoire/types";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

const textareaCls =
  "min-h-40 w-full rounded-[2px] border border-rule-strong/35 border-b-[1.5px] border-b-foreground/70 bg-sheet-flat/60 px-3 py-2 font-mono text-xs leading-relaxed outline-none placeholder:text-muted-foreground focus-visible:border-b-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring";
const TOKEN_URL = "https://lichess.org/account/oauth/token/create?scopes[]=study:read&description=Chess+Canopy";

/** A game read from PGN, with where it came from (shown in the preview and kept on the chapter). */
interface Found {
  game: ParsedGame;
  source?: string;
  /** Group heading in the preview (the study's name), when several sources were loaded. */
  group?: string;
}

function count(g: ParsedGame) {
  const n = Object.keys(g.nodes).length - 1;
  let lines = 0;
  for (const node of Object.values(g.nodes)) if (node.id !== ROOT && node.children.length === 0) lines++;
  return { moves: n, lines };
}

function ago(ms: number): string {
  if (!ms) return "";
  const d = Math.floor((Date.now() - ms) / 86_400_000);
  if (d < 1) return "today";
  if (d < 2) return "yesterday";
  if (d < 30) return `${d} days ago`;
  if (d < 365) return `${Math.floor(d / 30)} mo ago`;
  return `${Math.floor(d / 365)} y ago`;
}

function ErrorText({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="text-sm text-[var(--loss-text)]">
      {children}
    </p>
  );
}

/** Small pill toggle used for the filters. */
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "shrink-0 rounded-full border px-2.5 py-0.5 text-xs whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-ring",
        on ? "border-primary bg-primary text-primary-foreground" : "border-rule-strong/60 text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

// ---- My studies ----

function ConnectCard() {
  const [busy, setBusy] = useState(false);
  const [tokenOpen, setTokenOpen] = useState(false);
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-4 pt-2">
      <div className="space-y-2 rounded-[2px] border border-dashed border-rule-strong px-4 py-4 text-center">
        <p className="font-serif text-lg italic">Your Lichess studies, in one click</p>
        <p className="mx-auto max-w-[36ch] text-sm text-muted-foreground">
          Connect your account to pick from your private, unlisted and public studies, and the ones shared with you.
        </p>
        <Button
          className="mt-1"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await startLogin();
            } catch {
              setBusy(false);
              setError("Could not start the Lichess sign-in in this browser.");
            }
          }}
        >
          {busy && <Loader2 className="animate-spin" />}
          Connect Lichess
        </Button>
        <p className="text-xs text-muted-foreground">Only asks to read your studies. Your password never leaves Lichess.</p>
      </div>
      {!tokenOpen ? (
        <button type="button" className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground" onClick={() => setTokenOpen(true)}>
          Use a personal access token instead
        </button>
      ) : (
        <form
          className="space-y-1.5"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              const name = await connectWithToken(token);
              toast.success(`Connected to Lichess as ${name}.`);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Lichess did not accept that token.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <Label htmlFor="lichess-token" className="label-caps">Personal access token</Label>
          <div className="flex gap-1.5">
            <Input id="lichess-token" type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="lip_…" autoComplete="off" spellCheck={false} />
            <Button type="submit" variant="outline" disabled={!token.trim() || busy}>
              Connect
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            <a href={TOKEN_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline underline-offset-2">
              Create one on Lichess <ExternalLink className="size-3" />
            </a>{" "}
            with only “Read private studies” ticked. It is kept in this browser and sent only to Lichess.
          </p>
        </form>
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </div>
  );
}

function StudyPicker({ onLoaded }: { onLoaded: (found: Found[]) => void }) {
  const auth = useLichessAuth()!;
  const [studies, setStudies] = useState<StudyMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"recent" | "name">("recent");
  const [owner, setOwner] = useState<"all" | "mine" | "shared">("all");
  const [topic, setTopic] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    setStudies(null);
    setError(null);
    listStudies(auth, ac.signal)
      .then(setStudies)
      .catch((e) => {
        if ((e as Error).name !== "AbortError") setError(e instanceof Error ? e.message : "Could not list your studies.");
      });
    return () => ac.abort();
  }, [auth]);
  useEffect(() => () => abort.current?.abort(), []);

  const topics = useMemo(() => {
    const n = new Map<string, number>();
    for (const s of studies ?? []) for (const t of s.topics) n.set(t, (n.get(t) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10).map(([t]) => t);
  }, [studies]);
  const hasShared = (studies ?? []).some((s) => !s.mine);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (studies ?? []).filter(
      (s) =>
        (owner === "all" || (owner === "mine") === s.mine) &&
        (!topic || s.topics.includes(topic)) &&
        (!q || s.name.toLowerCase().includes(q) || s.topics.some((t) => t.toLowerCase().includes(q))),
    );
    return sort === "name" ? [...list].sort((a, b) => a.name.localeCompare(b.name)) : list;
  }, [studies, query, owner, topic, sort]);

  const allShown = shown.length > 0 && shown.every((s) => picked.has(s.id));
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const load = async () => {
    const chosen = (studies ?? []).filter((s) => picked.has(s.id));
    if (!chosen.length) return;
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setError(null);
    setProgress({ done: 0, total: chosen.length });
    const found: Found[] = [];
    const failed: string[] = [];
    for (const [i, s] of chosen.entries()) {
      try {
        const text = await fetchStudyPgn({ studyId: s.id, chapterId: null }, ac.signal, fetch, auth.token);
        for (const game of parsePgn(text)) found.push({ game, source: `lichess.org/study/${s.id}`, group: chosen.length > 1 ? s.name : undefined });
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        failed.push(s.name);
      }
      setProgress({ done: i + 1, total: chosen.length });
    }
    setProgress(null);
    if (failed.length) toast.error(`Could not load ${failed.length === 1 ? `“${failed[0]}”` : `${failed.length} studies`}.`);
    if (found.length) onLoaded(found);
    else if (!failed.length) setError("Those studies have no moves yet.");
  };

  return (
    <div className="space-y-3 pt-2">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="flex min-w-0 items-center gap-1.5">
          <span aria-hidden className="size-2 shrink-0 rounded-full bg-[var(--win)]" />
          <span className="truncate">
            Connected as <b>{auth.username}</b>
          </span>
        </span>
        <button
          type="button"
          className="shrink-0 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
          onClick={() => {
            void disconnect();
            toast("Disconnected from Lichess.");
          }}
        >
          Disconnect
        </button>
      </div>

      {error && <ErrorText>{error}</ErrorText>}
      {!studies && !error && (
        <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Fetching your studies…
        </p>
      )}
      {studies && studies.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">You have no studies on Lichess yet.</p>}

      {studies && studies.length > 0 && (
        <>
          <div className="flex gap-1.5">
            <div className="relative flex-1">
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Filter ${studies.length} studies`} aria-label="Filter studies" className="h-8 pl-8" />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSort(sort === "recent" ? "name" : "recent")}
              aria-label={sort === "recent" ? "Sorted by last update; sort by name" : "Sorted by name; sort by last update"}
              title={sort === "recent" ? "Newest first" : "A–Z"}
            >
              {sort === "recent" ? <Clock /> : <ArrowDownAZ />}
              {sort === "recent" ? "Recent" : "A–Z"}
            </Button>
          </div>

          {(hasShared || topics.length > 0) && (
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="group" aria-label="Quick filters">
              {hasShared &&
                (["all", "mine", "shared"] as const).map((o) => (
                  <Chip key={o} on={owner === o} onClick={() => setOwner(o)}>
                    {o === "all" ? "All" : o === "mine" ? "Mine" : "Shared with me"}
                  </Chip>
                ))}
              {hasShared && topics.length > 0 && <span aria-hidden className="mx-0.5 w-px shrink-0 bg-rule-strong/60" />}
              {topics.map((t) => (
                <Chip key={t} on={topic === t} onClick={() => setTopic(topic === t ? null : t)}>
                  {t}
                </Chip>
              ))}
            </div>
          )}

          <ul aria-label="Your studies" className="max-h-64 divide-y divide-rule overflow-y-auto rounded-[2px] border border-rule">
            {shown.map((s) => (
              <li key={s.id}>
                <label className="flex cursor-pointer items-start gap-2.5 px-2.5 py-2 hover:bg-[color-mix(in_oklab,var(--foreground)_4%,transparent)]">
                  <Checkbox className="mt-0.5" checked={picked.has(s.id)} onCheckedChange={() => toggle(s.id)} aria-label={s.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{s.name}</span>
                    {s.topics.length > 0 && <span className="block truncate text-[11px] text-muted-foreground">{s.topics.join(" · ")}</span>}
                  </span>
                  <span className="shrink-0 text-right font-mono text-[11px] leading-5 text-muted-foreground">
                    {!s.mine && <span className="mr-1.5 rounded-[2px] border border-rule-strong/60 px-1">shared</span>}
                    {ago(s.updatedAt)}
                  </span>
                </label>
              </li>
            ))}
            {shown.length === 0 && <li className="px-3 py-5 text-center text-sm text-muted-foreground">No studies match.</li>}
          </ul>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:opacity-50"
              disabled={!shown.length}
              onClick={() =>
                setPicked((p) => {
                  const n = new Set(p);
                  for (const s of shown) {
                    if (allShown) n.delete(s.id);
                    else n.add(s.id);
                  }
                  return n;
                })
              }
            >
              {allShown ? "Unselect shown" : `Select ${shown.length === studies.length ? "all" : `all ${shown.length} shown`}`}
            </button>
            <Button onClick={() => void load()} disabled={!picked.size || !!progress}>
              {progress && <Loader2 className="animate-spin" />}
              {progress ? `Loading ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…` : picked.size ? `Load ${picked.size} ${picked.size === 1 ? "study" : "studies"}` : "Pick studies"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

// ---- Preview ----

function Preview({ found, onBack, onDone }: { found: Found[]; onBack: () => void; onDone: () => void }) {
  const side = useRepertoire((s) => s.side);
  const importGames = useRepertoire((s) => s.importGames);
  const current = useCurrentChapter();
  const [on, setOn] = useState<boolean[]>(() => found.map(() => true));
  const [query, setQuery] = useState("");
  const anySide = found.some((f) => gameSide(f.game));
  const [sideChoice, setSideChoice] = useState<Color | "auto">(anySide ? "auto" : side);
  const [into, setInto] = useState<"new" | "current">("new");

  const original = useMemo(() => found.map((f, i) => gameName(f.game, `Chapter ${i + 1}`)), [found]);
  const [names, setNames] = useState<string[]>(original);
  const [fromOpenings, setFromOpenings] = useState(false);
  const [naming, setNaming] = useState(false);
  const rows = useMemo(() => found.map((f, i) => ({ i, name: names[i], side: gameSide(f.game), group: f.group, ...count(f.game) })), [found, names]);

  const toggleNames = async () => {
    if (fromOpenings) {
      setNames(original);
      setFromOpenings(false);
      return;
    }
    setNaming(true);
    try {
      const suggested = await suggestNames(found.map((f) => f.game.nodes));
      setNames(original.map((n, i) => suggested[i] ?? n));
      setFromOpenings(true);
      const missed = suggested.filter((x) => !x).length;
      if (missed) toast(`${missed} ${missed === 1 ? "chapter has" : "chapters have"} no named opening before ${missed === 1 ? "it splits" : "they split"}; kept the original name.`);
    } finally {
      setNaming(false);
    }
  };
  const q = query.trim().toLowerCase();
  const shown = rows.filter((r) => !q || r.name.toLowerCase().includes(q) || r.group?.toLowerCase().includes(q));
  const picked = rows.filter((r) => on[r.i]);
  const skipped = found.reduce((a, f) => a + f.game.skipped, 0);
  const allShown = shown.every((r) => on[r.i]);

  const commit = () => {
    const chosen = found.filter((_, i) => on[i]);
    if (!chosen.length) return;
    const merge = into === "current" && current;
    const n = importGames(
      chosen.map((f) => f.game),
      { side: sideChoice, into: merge ? current.id : "new", sources: chosen.map((f) => f.source), names: names.filter((_, i) => on[i]) },
    );
    toast.success(merge ? `Merged ${n} ${n === 1 ? "game" : "games"} into “${current.name}”.` : `Added ${n} ${n === 1 ? "chapter" : "chapters"}.`);
    onDone();
  };

  let lastGroup: string | undefined;
  return (
    <div className="min-w-0 space-y-4">
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <p className="label-caps">
            {picked.length} of {rows.length} selected
          </p>
          <span className="flex items-center gap-3">
            <Button
              type="button"
              size="xs"
              variant={fromOpenings ? "default" : "outline"}
              aria-pressed={fromOpenings}
              disabled={naming || into === "current"}
              onClick={() => void toggleNames()}
              title="Name each chapter after the opening where its lines split"
            >
              {naming ? <Loader2 className="animate-spin" /> : <BookOpen />}
              Name from openings
            </Button>
            <button
              type="button"
              className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
              onClick={() => setOn((o) => o.map((v, i) => (shown.some((r) => r.i === i) ? !allShown : v)))}
            >
              {allShown ? "Unselect" : "Select"} {q ? "shown" : "all"}
            </button>
          </span>
        </div>
        {rows.length > 8 && (
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter chapters" aria-label="Filter chapters" className="h-8 pl-8" />
          </div>
        )}
        <ul aria-label="Chapters found" className="max-h-56 overflow-y-auto rounded-[2px] border border-rule">
          {shown.map((r) => {
            const heading = r.group && r.group !== lastGroup ? r.group : null;
            lastGroup = r.group;
            return (
              <li key={r.i}>
                {heading && <p className="sticky top-0 z-[1] border-b border-rule bg-sheet-flat px-2.5 py-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{heading}</p>}
                <div className="flex items-start gap-2 border-b border-rule px-2.5 py-1 last:border-b-0 hover:bg-[color-mix(in_oklab,var(--foreground)_4%,transparent)]">
                  <Checkbox className="mt-1.5" checked={on[r.i]} onCheckedChange={(v) => setOn((o) => o.map((x, k) => (k === r.i ? v === true : x)))} aria-label={r.name} />
                  <span className="min-w-0 flex-1">
                  <input
                    value={r.name}
                    onChange={(e) => setNames((n) => n.map((x, k) => (k === r.i ? e.target.value : x)))}
                    aria-label={`Name of chapter ${r.i + 1}`}
                    title={r.name === original[r.i] ? r.name : `${r.name} (was “${original[r.i]}”)`}
                    spellCheck={false}
                    className="w-full truncate rounded-[2px] border border-transparent bg-transparent px-1 py-0.5 font-serif text-sm outline-none hover:border-rule-strong/50 focus:border-rule-strong focus:bg-sheet-flat"
                  />
                  <span className="block px-1 font-mono text-[11px] text-muted-foreground">
                    {r.side ? `${r.side === "white" ? "♔" : "♚"} · ` : ""}
                    {r.lines} {r.lines === 1 ? "line" : "lines"} · {r.moves} moves
                  </span>
                  </span>
                </div>
              </li>
            );
          })}
          {shown.length === 0 && <li className="px-3 py-4 text-center text-sm text-muted-foreground">No chapters match.</li>}
        </ul>
        {skipped > 0 && (
          <p className="text-xs text-muted-foreground">
            {skipped} illegal {skipped === 1 ? "move was" : "moves were"} skipped, with the rest of {skipped === 1 ? "its" : "their"} variation.
          </p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <fieldset>
          <legend className="label-caps mb-1.5">Repertoire for</legend>
          <div className="grid grid-cols-3 gap-1">
            {(["auto", "white", "black"] as const).map((v) => (
              <Button key={v} type="button" size="sm" className="px-1" variant={sideChoice === v ? "default" : "outline"} aria-pressed={sideChoice === v} disabled={v === "auto" && !anySide} onClick={() => setSideChoice(v)} title={v === "auto" ? "Use each chapter's orientation from the study or PGN" : undefined}>
                {v === "auto" ? "Auto" : v === "white" ? "White" : "Black"}
              </Button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="label-caps mb-1.5">Add as</legend>
          <div className="grid grid-cols-2 gap-1">
            <Button type="button" size="sm" className="px-1" variant={into === "new" ? "default" : "outline"} aria-pressed={into === "new"} onClick={() => setInto("new")}>
              New chapters
            </Button>
            <Button
              type="button"
              size="sm"
              className="px-1"
              variant={into === "current" ? "default" : "outline"}
              aria-pressed={into === "current"}
              disabled={!current}
              onClick={() => setInto("current")}
              title={current ? `Merge into “${current.name}”` : "Open a chapter first"}
            >
              Merge into open
            </Button>
          </div>
        </fieldset>
      </div>
      {into === "current" && current && (
        <p className="-mt-2 text-xs text-muted-foreground">
          Into “{current.name}”: moves already there are kept, new ones become side lines. Games from another start position are skipped.
        </p>
      )}

      <div className="flex gap-2">
        <Button type="button" variant="outline" className="flex-1" onClick={onBack}>
          Back
        </Button>
        <Button type="button" className="flex-1" disabled={!picked.length} onClick={commit}>
          Import {picked.length} {picked.length === 1 ? "chapter" : "chapters"}
        </Button>
      </div>
    </div>
  );
}

// ---- Dialog ----

/**
 * Add openings: from your Lichess account (studies picked from a filterable list), from a study link, or from PGN
 * (pasted or a file). Everything goes through a preview where chapters can be left out. Every variation, comment,
 * glyph, arrow and circle comes along.
 */
export function RepImportDialog() {
  const tab = useRepertoire((s) => s.importTab);
  const setImport = useRepertoire((s) => s.setImport);
  const auth = useLichessAuth();
  const [url, setUrl] = useState("");
  const [pgn, setPgn] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<Found[] | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const open = tab !== null;

  const close = () => {
    abort.current?.abort();
    setImport(null);
    setFound(null);
    setError(null);
  };

  const fromText = (text: string, source?: string) => {
    const games = parsePgn(text);
    if (!games.length) {
      setError("No moves found in that PGN.");
      return;
    }
    setError(null);
    setFound(games.map((game) => ({ game, source })));
  };

  const loadLink = async () => {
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
      const text = await fetchStudyPgn(ref, ac.signal, fetch, auth?.token);
      fromText(text, `lichess.org/study/${ref.studyId}${ref.chapterId ? `/${ref.chapterId}` : ""}`);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError(e instanceof StudyFetchError ? e.message : "Could not load the study.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader kicker="Add lines">
          <DialogTitle className="font-serif text-xl font-semibold tracking-tight">Import openings</DialogTitle>
          <DialogDescription>Every variation, comment, glyph, arrow and circle comes along. Stored only in this browser.</DialogDescription>
        </DialogHeader>

        {found ? (
          <Preview found={found} onBack={() => setFound(null)} onDone={close} />
        ) : (
          <Tabs
            className="min-w-0"
            value={tab ?? "studies"}
            onValueChange={(v) => {
              setImport(v as ImportTab);
              setError(null);
            }}
          >
            <TabsList className="grid h-10 w-full grid-cols-3 gap-1 bg-transparent">
              <TabsTrigger value="studies" className="text-sm">My studies</TabsTrigger>
              <TabsTrigger value="link" className="text-sm">Study link</TabsTrigger>
              <TabsTrigger value="pgn" className="text-sm">PGN</TabsTrigger>
            </TabsList>

            <TabsContent value="studies">{auth ? <StudyPicker onLoaded={setFound} /> : <ConnectCard />}</TabsContent>

            <TabsContent value="link" className="space-y-3 pt-2">
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadLink();
                }}
              >
                <div className="space-y-1.5">
                  <Label htmlFor="study-url" className="label-caps">Study or chapter link</Label>
                  <Input id="study-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://lichess.org/study/abcd1234" autoComplete="off" spellCheck={false} />
                  <p className="text-xs text-muted-foreground">
                    A study link imports every chapter; a chapter link imports that one.{" "}
                    {auth ? `Private studies open with your account (${auth.username}).` : "Private studies need “My studies” → Connect Lichess."}
                  </p>
                </div>
                <Button type="submit" className="w-full" disabled={!url.trim() || loading}>
                  {loading && <Loader2 className="animate-spin" />}
                  {loading ? "Loading study…" : "Load study"}
                </Button>
              </form>
              {error && <ErrorText>{error}</ErrorText>}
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
                  if (f) fromText(await f.text(), f.name);
                }}
              />
              {error && <ErrorText>{error}</ErrorText>}
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
