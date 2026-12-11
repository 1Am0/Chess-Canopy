"use client";

import { create } from "zustand";
import { toast } from "sonner";
import type { Color } from "../engine/types";
import * as dbm from "../db";
import { cardIds, cardOf, drillTrees, dueBelow, dueCount, migrateCards, newCard, pickReply, review } from "./drill";
import { chapterFromGame, gameName, gameSide, mergeGame, type ParsedGame } from "./pgn";
import {
  addLine,
  addMove,
  clearShapes,
  deleteNode,
  emptyChapter,
  parentMap,
  promote,
  setComment,
  toggleNag,
  toggleShape,
} from "./tree";
import { ROOT, type Card, type Chapter, type Shape } from "./types";
import { START_FEN } from "../importers/standard";

export type Mode = "build" | "drill";
export type ImportTab = "studies" | "link" | "pgn";

export interface DrillState {
  /** One chapter's id, or "side" for every chapter of the side. */
  scope: string;
  /** The chapters in scope merged into one tree per start position (shared lines once). */
  trees: Chapter[];
  /** The tree of the current line (null when there is nothing to drill). */
  tree: Chapter | null;
  /** Position on the board. */
  nodeId: string;
  /**
   * your-turn: waiting for your move; opponent: the board is about to reply; wrong: you missed, the answer is shown;
   * done: end of the line; finished: every move in the drill was asked this session.
   */
  phase: "your-turn" | "opponent" | "wrong" | "done" | "empty" | "finished";
  /** Your moves (card ids) already asked this session: the board plays them for you instead of asking again. */
  asked: string[];
  /** Your moves at `nodeId` already graded in this line (graded once per position). */
  graded: boolean;
  /** The move you tried last (shown in red when wrong). */
  tried: string | null;
  correct: number;
  wrong: number;
  lines: number;
}

export interface RepertoireState {
  loaded: boolean;
  chapters: Chapter[];
  cards: Map<string, Card>;
  side: Color;
  mode: Mode;
  chapterId: string | null;
  /** Current node in build mode. */
  nodeId: string;
  /** Last child visited under each node, so "forward" follows the line you came back along. */
  trail: Record<string, string>;
  drill: DrillState | null;
  /** The import dialog: closed, or open on a tab. */
  importTab: ImportTab | null;
  /** The working area while building: the chapter's move tree, or the side's chapters against your games. */
  view: "tree" | "games";
  setView: (view: "tree" | "games") => void;

  load: () => Promise<void>;
  setSide: (side: Color) => void;
  setMode: (mode: Mode) => void;
  setImport: (tab: ImportTab | null) => void;
  selectChapter: (id: string | null) => void;
  addChapter: (name: string) => Chapter;
  renameChapter: (id: string, name: string) => void;
  deleteChapter: (id: string) => Promise<void>;
  /** Delete every chapter (both sides) and all drill history. */
  deleteAll: () => Promise<void>;
  moveChapter: (id: string, dir: -1 | 1) => void;
  /** Add a line from the start to the side's chapter called `name` (made if missing); returns that chapter. */
  addLineTo: (side: Color, name: string, sans: string[]) => Chapter | null;
  importGames: (games: ParsedGame[], opts: { side: Color | "auto"; into: "new" | string; source?: string; sources?: (string | undefined)[]; names?: (string | undefined)[] }) => number;

  go: (nodeId: string) => void;
  play: (san: string) => boolean;
  back: () => void;
  forward: () => void;
  toStart: () => void;
  toEnd: () => void;
  deleteFrom: (nodeId: string) => void;
  promote: (nodeId: string) => void;
  setComment: (nodeId: string, text: string) => void;
  toggleNag: (nodeId: string, nag: number) => void;
  toggleShape: (shape: Shape) => void;
  clearShapes: () => void;

  startDrill: (scope: "side" | string) => void;
  drillMove: (san: string) => void;
  drillOpponent: () => void;
  drillNext: () => void;
  drillReveal: () => void;
  stopDrill: () => void;
}

const sortChapters = (list: Chapter[]) => [...list].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);

function persist(ch: Chapter) {
  dbm.putChapters([ch]).catch((e) => toast.error(`Could not save: ${e instanceof Error ? e.message : String(e)}`));
}

/** A delete happened: say so, with Undo, instead of asking first. */
function undoToast(message: string, undo: () => void) {
  toast(message, { duration: 8000, action: { label: "Undo", onClick: undo } });
}

/** The repertoire's one read in flight: the page and the rail's due count may both ask for it. */
let loading: Promise<void> | null = null;

export const useRepertoire = create<RepertoireState>()((set, get) => {
  const current = () => {
    const { chapters, chapterId } = get();
    return chapters.find((c) => c.id === chapterId) ?? null;
  };
  /** Replace a chapter in the store and save it. */
  const update = (ch: Chapter, patch: Partial<RepertoireState> = {}) => {
    set((s) => ({ chapters: s.chapters.map((c) => (c.id === ch.id ? ch : c)), ...patch }));
    persist(ch);
  };
  const sideChapters = (side: Color) => sortChapters(get().chapters.filter((c) => c.side === side));

  /** Begin a line of a drill in `tree` from its root. */
  const drillLine = (scope: string, trees: Chapter[], tree: Chapter | null, prev: DrillState | null): DrillState => {
    const asked = prev?.asked ?? [];
    const base = { scope, trees, tree, nodeId: ROOT, graded: false, tried: null, correct: prev?.correct ?? 0, wrong: prev?.wrong ?? 0, lines: prev?.lines ?? 0, asked };
    if (!tree) return { ...base, phase: "empty" };
    const done = new Set(asked);
    if (trees.every((t) => [...cardIds([t])].every((id) => done.has(id)))) return { ...base, phase: asked.length ? "finished" : "empty" };
    const root = tree.nodes[ROOT];
    const yourTurn = (root.fen.split(" ")[1] === "w") === (tree.side === "white");
    return skipAsked({ ...base, phase: yourTurn ? "your-turn" : "opponent" });
  };

  /** Your move here was already asked this session: play it for you and go on to the opponent's reply. */
  const skipAsked = (d: DrillState): DrillState => {
    const t = d.tree;
    if (!t || d.phase !== "your-turn") return d;
    const node = t.nodes[d.nodeId];
    const done = new Set(d.asked);
    const known = node.children.find((c) => {
      const id = cardOf(t, node, t.nodes[c]);
      return id != null && done.has(id);
    });
    if (!known) return d;
    const end = t.nodes[known].children.length === 0;
    return { ...d, nodeId: known, phase: end ? "done" : "opponent", graded: false, tried: null, lines: end ? d.lines + 1 : d.lines };
  };

  /**
   * The cards as the drill sees them: moves asked this session count as not due. With `fresh`, every move not yet
   * asked counts as due, so once nothing is due the drill still steers to moves you have not seen this session.
   */
  const drillCards = (asked: string[], fresh = false): Map<string, Card> => {
    const cards = get().cards;
    if (!asked.length && !fresh) return cards;
    const done = new Set(asked);
    const view = new Map<string, Card>();
    for (const [id, c] of cards) view.set(id, done.has(id) ? { ...c, due: Number.MAX_SAFE_INTEGER } : fresh ? { ...c, due: 0 } : c);
    return view;
  };

  /** Mark your moves at `nodeId` as asked this session. */
  const markAsked = (d: DrillState, t: Chapter, nodeId: string): string[] => {
    const node = t.nodes[nodeId];
    const ids = node.children.map((c) => cardOf(t, node, t.nodes[c])).filter((x): x is string => x != null && !d.asked.includes(x));
    return ids.length ? [...d.asked, ...ids] : d.asked;
  };

  /** The tree to drill next: the one with the most due moves, else a random one. */
  const pickTree = (trees: Chapter[], asked: string[] = []): Chapter | null => {
    if (!trees.length) return null;
    const due = drillCards(asked);
    const cards = trees.some((t) => dueCount(t, due) > 0) ? due : drillCards(asked, true);
    let best: Chapter | null = null;
    let bestN = 0;
    for (const t of trees) {
      const n = dueCount(t, cards);
      if (n > bestN) {
        best = t;
        bestN = n;
      }
    }
    return best ?? trees[Math.floor(Math.random() * trees.length)];
  };

  /** Grade your move `childId` after `parentId` in a drill tree. */
  const grade = (tree: Chapter, parentId: string, childId: string, correct: boolean) => {
    const parent = tree.nodes[parentId];
    const child = tree.nodes[childId];
    const id = cardOf(tree, parent, child);
    if (!id) return;
    const card = review(get().cards.get(id) ?? newCard(tree.side, parent.fen, child.san), correct);
    set((s) => {
      const cards = new Map(s.cards);
      cards.set(id, card);
      return { cards };
    });
    dbm.putCard(card).catch(() => {});
  };

  /** Read chapters and cards (through `load`, so only one read runs at a time). */
  async function loadOnce() {
    try {
      const [chapters, stored] = await Promise.all([dbm.listChapters(), dbm.listCards()]);
      // Cards used to belong to chapter moves; now they belong to positions, so shared lines are drilled once.
      const { cards, stale } = migrateCards(stored, chapters);
      if (stale.length) dbm.replaceCards(stale, cards).catch(() => {});
      const side = get().side;
      const first = sortChapters(chapters.filter((c) => c.side === side))[0];
      set({ chapters, cards: new Map(cards.map((c) => [c.id, c])), loaded: true, chapterId: first?.id ?? null, nodeId: ROOT });
    } catch (e) {
      set({ loaded: true });
      toast.error(`Could not load your repertoire: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return {
    loaded: false,
    chapters: [],
    cards: new Map(),
    side: "white",
    mode: "build",
    chapterId: null,
    nodeId: ROOT,
    trail: {},
    drill: null,
    importTab: null,
    view: "tree",
    setView: (view) => set({ view }),

    load: () => (loading ??= loadOnce().finally(() => (loading = null))),
    setSide: (side) => {
      if (side === get().side) return;
      const first = sideChapters(side)[0];
      set({ side, chapterId: first?.id ?? null, nodeId: ROOT, trail: {}, drill: null, mode: get().mode === "drill" ? "build" : get().mode });
    },
    setMode: (mode) => set({ mode, drill: mode === "build" ? null : get().drill }),
    setImport: (importTab) => set({ importTab }),
    selectChapter: (id) => set({ chapterId: id, nodeId: ROOT, trail: {} }),

    addChapter: (name) => {
      const side = get().side;
      const order = Math.max(-1, ...sideChapters(side).map((c) => c.order)) + 1;
      const ch = emptyChapter(side, name.trim() || "New chapter", order);
      set((s) => ({ chapters: [...s.chapters, ch], chapterId: ch.id, nodeId: ROOT, trail: {} }));
      persist(ch);
      return ch;
    },
    renameChapter: (id, name) => {
      const ch = get().chapters.find((c) => c.id === id);
      if (!ch || !name.trim()) return;
      update({ ...ch, name: name.trim(), updatedAt: Date.now() });
    },
    deleteChapter: async (id) => {
      const ch = get().chapters.find((c) => c.id === id);
      if (!ch) return;
      const wasCurrent = get().chapterId === id;
      await dbm.deleteChapter(id);
      undoToast(`Deleted “${ch.name}”`, () => {
        persist(ch);
        set((s) => ({
          chapters: s.chapters.some((c) => c.id === ch.id) ? s.chapters : [...s.chapters, ch],
          ...(wasCurrent && s.side === ch.side ? { chapterId: ch.id, nodeId: ROOT, trail: {} } : {}),
        }));
      });
      set((s) => {
        const chapters = s.chapters.filter((c) => c.id !== id);
        const cards = new Map([...s.cards].filter(([, c]) => c.chapterId !== id));
        const next = s.chapterId === id ? (sortChapters(chapters.filter((c) => c.side === s.side))[0]?.id ?? null) : s.chapterId;
        return { chapters, cards, chapterId: next, nodeId: s.chapterId === id ? ROOT : s.nodeId };
      });
    },
    deleteAll: async () => {
      const { chapters, cards, chapterId } = get();
      await dbm.clearRepertoire();
      set({ chapters: [], cards: new Map(), chapterId: null, nodeId: ROOT, drill: null, mode: "build" });
      const n = chapters.length;
      undoToast(`Deleted ${n} ${n === 1 ? "chapter" : "chapters"}`, () => {
        const back = [...cards.values()];
        dbm
          .putChapters(chapters)
          .then(() => dbm.replaceCards([], back))
          .catch((e) => toast.error(`Could not restore: ${e instanceof Error ? e.message : String(e)}`));
        set((s) => {
          const ids = new Set(chapters.map((c) => c.id));
          const merged = new Map(s.cards);
          for (const c of back) if (!merged.has(c.id)) merged.set(c.id, c);
          return { chapters: [...s.chapters.filter((c) => !ids.has(c.id)), ...chapters], cards: merged, chapterId: chapterId ?? s.chapterId, nodeId: ROOT, trail: {} };
        });
      });
    },
    moveChapter: (id, dir) => {
      const list = sideChapters(get().side);
      const i = list.findIndex((c) => c.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      const changed = list.map((c, k) => (c.order === k ? c : { ...c, order: k }));
      set((s) => ({ chapters: s.chapters.map((c) => changed.find((x) => x.id === c.id) ?? c) }));
      dbm.putChapters(changed).catch(() => {});
    },

    addLineTo: (side, name, sans) => {
      const have = get().chapters.find((c) => c.side === side && c.name === name && c.nodes[ROOT].fen === START_FEN);
      const base = have ?? emptyChapter(side, name, Math.max(-1, ...sideChapters(side).map((c) => c.order)) + 1);
      const r = addLine(base, ROOT, sans);
      if (r.added < sans.length) return null; // an illegal move: change nothing
      if (have) update(r.chapter);
      else {
        set((s) => ({ chapters: [...s.chapters, r.chapter] }));
        persist(r.chapter);
      }
      return r.chapter;
    },
    importGames: (games, { side, into, source, sources, names }) => {
      if (!games.length) return 0;
      if (into !== "new") {
        let ch = get().chapters.find((c) => c.id === into);
        if (!ch) return 0;
        for (const g of games) ch = mergeGame(ch, g);
        update(ch, { chapterId: ch.id, nodeId: ROOT, trail: {} });
        return games.length;
      }
      let order = Math.max(-1, ...get().chapters.map((c) => c.order)) + 1;
      const made = games.map((g, i) => chapterFromGame(g, side === "auto" ? (gameSide(g) ?? get().side) : side, names?.[i]?.trim() || gameName(g, `Imported chapter ${i + 1}`), order++, sources?.[i] ?? source));
      const firstHere = made.find((c) => c.side === get().side) ?? made[0];
      set((s) => ({ chapters: [...s.chapters, ...made], side: firstHere.side, chapterId: firstHere.id, nodeId: ROOT, trail: {}, mode: "build", drill: null }));
      dbm.putChapters(made).catch((e) => toast.error(`Could not save: ${e instanceof Error ? e.message : String(e)}`));
      return made.length;
    },

    go: (nodeId) => {
      const ch = current();
      if (!ch?.nodes[nodeId]) return;
      // remember the way down so "forward" retraces it
      const parents = parentMap(ch);
      const trail = { ...get().trail };
      let cur = nodeId;
      while (cur !== ROOT) {
        const p = parents.get(cur);
        if (!p) break;
        trail[p] = cur;
        cur = p;
      }
      set({ nodeId, trail });
    },
    play: (san) => {
      const ch = current();
      if (!ch) return false;
      const r = addMove(ch, get().nodeId, san);
      if (!r) return false;
      const trail = { ...get().trail, [get().nodeId]: r.id };
      if (r.chapter !== ch) update(r.chapter, { nodeId: r.id, trail });
      else set({ nodeId: r.id, trail });
      return true;
    },
    back: () => {
      const ch = current();
      if (!ch) return;
      const p = parentMap(ch).get(get().nodeId);
      if (p) set({ nodeId: p });
    },
    forward: () => {
      const ch = current();
      if (!ch) return;
      const node = ch.nodes[get().nodeId];
      const t = get().trail[node.id];
      const next = t && node.children.includes(t) ? t : node.children[0];
      if (next) set({ nodeId: next });
    },
    toStart: () => set({ nodeId: ROOT }),
    toEnd: () => {
      const ch = current();
      if (!ch) return;
      let id = get().nodeId;
      for (;;) {
        const node = ch.nodes[id];
        const t = get().trail[id];
        const next = t && node.children.includes(t) ? t : node.children[0];
        if (!next) break;
        id = next;
      }
      set({ nodeId: id });
    },
    deleteFrom: (nodeId) => {
      const ch = current();
      if (!ch || nodeId === ROOT) return;
      const p = parentMap(ch).get(nodeId) ?? ROOT;
      const parents = parentMap(ch);
      // keep the cursor when it is not inside the removed part
      let inside = false;
      for (let cur: string | undefined = get().nodeId; cur; cur = parents.get(cur)) if (cur === nodeId) inside = true;
      const at = get().nodeId;
      update(deleteNode(ch, nodeId), inside ? { nodeId: p } : {});
      const san = ch.nodes[nodeId]?.san;
      undoToast(san ? `Deleted the line from ${san}` : "Line deleted", () => {
        if (!get().chapters.some((c) => c.id === ch.id)) return;
        update(ch, get().chapterId === ch.id ? { nodeId: at } : {});
      });
    },
    promote: (nodeId) => {
      const ch = current();
      if (ch) update(promote(ch, nodeId));
    },
    setComment: (nodeId, text) => {
      const ch = current();
      if (ch && (ch.nodes[nodeId]?.comment ?? "") !== text.trim()) update(setComment(ch, nodeId, text));
    },
    toggleNag: (nodeId, nag) => {
      const ch = current();
      if (ch) update(toggleNag(ch, nodeId, nag));
    },
    toggleShape: (shape) => {
      const ch = current();
      if (ch) update(toggleShape(ch, get().nodeId, shape));
    },
    clearShapes: () => {
      const ch = current();
      if (ch) update(clearShapes(ch, get().nodeId));
    },

    // ---- drill ----
    startDrill: (scope) => {
      const side = get().side;
      const chapters = scope === "side" ? sideChapters(side) : get().chapters.filter((c) => c.id === scope);
      const name = scope === "side" ? `All ${side} chapters` : (chapters[0]?.name ?? "");
      const trees = drillTrees(chapters, `drill:${scope}`, name);
      set({ mode: "drill", drill: drillLine(scope, trees, pickTree(trees), null) });
    },
    drillMove: (san) => {
      const d = get().drill;
      const t = d?.tree;
      if (!d || !t || (d.phase !== "your-turn" && d.phase !== "wrong")) return;
      const node = t.nodes[d.nodeId];
      const hit = node.children.find((c) => t.nodes[c].san === san);
      const asked = markAsked(d, t, d.nodeId);
      if (!hit) {
        if (!d.graded) for (const c of node.children) grade(t, d.nodeId, c, false);
        set({ drill: { ...d, asked, phase: "wrong", tried: san, graded: true, wrong: d.graded ? d.wrong : d.wrong + 1 } });
        return;
      }
      if (!d.graded) grade(t, d.nodeId, hit, true);
      const correct = d.graded ? d.correct : d.correct + 1;
      const end = t.nodes[hit].children.length === 0;
      set({ drill: { ...d, asked, nodeId: hit, phase: end ? "done" : "opponent", graded: false, tried: null, correct, lines: end ? d.lines + 1 : d.lines } });
    },
    drillOpponent: () => {
      const d = get().drill;
      const t = d?.tree;
      if (!d || !t || d.phase !== "opponent") return;
      const due = drillCards(d.asked);
      const reply = pickReply(t, d.nodeId, dueBelow(t, d.nodeId, due) > 0 ? due : drillCards(d.asked, true));
      if (!reply) {
        set({ drill: { ...d, phase: "done", lines: d.lines + 1 } });
        return;
      }
      const end = t.nodes[reply].children.length === 0;
      set({ drill: skipAsked({ ...d, nodeId: reply, phase: end ? "done" : "your-turn", graded: false, tried: null, lines: end ? d.lines + 1 : d.lines }) });
    },
    drillReveal: () => {
      const d = get().drill;
      const t = d?.tree;
      if (!d || !t || d.phase !== "your-turn") return;
      for (const c of t.nodes[d.nodeId].children) grade(t, d.nodeId, c, false);
      set({ drill: { ...d, asked: markAsked(d, t, d.nodeId), phase: "wrong", tried: null, graded: true, wrong: d.wrong + 1 } });
    },
    drillNext: () => {
      const d = get().drill;
      if (!d) return;
      set({ drill: drillLine(d.scope, d.trees, pickTree(d.trees, d.asked), d) });
    },
    stopDrill: () => set({ mode: "build", drill: null }),
  };
});

/** The current chapter. */
export function useCurrentChapter(): Chapter | null {
  return useRepertoire((s) => s.chapters.find((c) => c.id === s.chapterId) ?? null);
}

/** The side's chapters in order. */
export function useSideChapters(): Chapter[] {
  const chapters = useRepertoire((s) => s.chapters);
  const side = useRepertoire((s) => s.side);
  return sortChapters(chapters.filter((c) => c.side === side));
}

