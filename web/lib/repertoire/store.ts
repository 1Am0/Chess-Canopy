"use client";

import { create } from "zustand";
import { toast } from "sonner";
import type { Color } from "../engine/types";
import * as dbm from "../db";
import { cardId, newCard, pickReply, review } from "./drill";
import { chapterFromGame, gameName, gameSide, mergeGame, type ParsedGame } from "./pgn";
import {
  addMove,
  clearShapes,
  deleteNode,
  emptyChapter,
  moverOf,
  parentMap,
  promote,
  setComment,
  toggleNag,
  toggleShape,
} from "./tree";
import { ROOT, type Card, type Chapter, type Shape } from "./types";

export type Mode = "build" | "drill";
export type ImportTab = "studies" | "link" | "pgn";

export interface DrillState {
  /** Chapters in this session (one, or every chapter of the side). */
  scope: string[];
  chapterId: string;
  /** Position on the board. */
  nodeId: string;
  /** your-turn: waiting for your move; opponent: the board is about to reply; wrong: you missed, the answer is shown; done: end of the line. */
  phase: "your-turn" | "opponent" | "wrong" | "done" | "empty";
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
  evalOn: boolean;
  drill: DrillState | null;
  /** The import dialog: closed, or open on a tab. */
  importTab: ImportTab | null;

  load: () => Promise<void>;
  setSide: (side: Color) => void;
  setMode: (mode: Mode) => void;
  setEvalOn: (on: boolean) => void;
  setImport: (tab: ImportTab | null) => void;
  selectChapter: (id: string | null) => void;
  addChapter: (name: string) => Chapter;
  renameChapter: (id: string, name: string) => void;
  deleteChapter: (id: string) => Promise<void>;
  moveChapter: (id: string, dir: -1 | 1) => void;
  importGames: (games: ParsedGame[], opts: { side: Color | "auto"; into: "new" | string; source?: string; sources?: (string | undefined)[] }) => number;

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

  /** Begin a line of a drill in `chapterId` from its root. */
  const drillLine = (scope: string[], chapterId: string, prev: DrillState | null): DrillState => {
    const ch = get().chapters.find((c) => c.id === chapterId)!;
    const base = { scope, chapterId, nodeId: ROOT, graded: false, tried: null, correct: prev?.correct ?? 0, wrong: prev?.wrong ?? 0, lines: prev?.lines ?? 0 };
    const root = ch.nodes[ROOT];
    if (!root.children.length) return { ...base, phase: "empty" };
    const yourTurn = (root.fen.split(" ")[1] === "w") === (ch.side === "white");
    return { ...base, phase: yourTurn ? "your-turn" : "opponent" };
  };

  /** The chapter (in scope) to drill next: the one with the most due moves, else a random one. */
  const pickChapter = (scope: string[]): string | null => {
    const { chapters, cards } = get();
    const list = chapters.filter((c) => scope.includes(c.id) && c.nodes[ROOT].children.length);
    if (!list.length) return null;
    const now = Date.now();
    let best: Chapter | null = null;
    let bestN = 0;
    for (const ch of list) {
      let n = 0;
      for (const node of Object.values(ch.nodes)) {
        if (node.id === ROOT || moverOf(node) !== ch.side) continue;
        const c = cards.get(cardId(ch.id, node.id));
        if (!c || c.due <= now) n++;
      }
      if (n > bestN) {
        best = ch;
        bestN = n;
      }
    }
    return (best ?? list[Math.floor(Math.random() * list.length)]).id;
  };

  const grade = (ch: Chapter, nodeId: string, correct: boolean) => {
    const id = cardId(ch.id, nodeId);
    const card = review(get().cards.get(id) ?? newCard(ch.id, nodeId), correct);
    set((s) => {
      const cards = new Map(s.cards);
      cards.set(id, card);
      return { cards };
    });
    dbm.putCard(card).catch(() => {});
  };

  return {
    loaded: false,
    chapters: [],
    cards: new Map(),
    side: "white",
    mode: "build",
    chapterId: null,
    nodeId: ROOT,
    trail: {},
    evalOn: false,
    drill: null,
    importTab: null,

    load: async () => {
      try {
        const [chapters, cards] = await Promise.all([dbm.listChapters(), dbm.listCards()]);
        const side = get().side;
        const first = sortChapters(chapters.filter((c) => c.side === side))[0];
        set({ chapters, cards: new Map(cards.map((c) => [c.id, c])), loaded: true, chapterId: first?.id ?? null, nodeId: ROOT });
      } catch (e) {
        set({ loaded: true });
        toast.error(`Could not load your repertoire: ${e instanceof Error ? e.message : String(e)}`);
      }
    },

    setSide: (side) => {
      if (side === get().side) return;
      const first = sideChapters(side)[0];
      set({ side, chapterId: first?.id ?? null, nodeId: ROOT, trail: {}, drill: null, mode: get().mode === "drill" ? "build" : get().mode });
    },
    setMode: (mode) => set({ mode, drill: mode === "build" ? null : get().drill }),
    setEvalOn: (evalOn) => set({ evalOn }),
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
      await dbm.deleteChapter(id);
      set((s) => {
        const chapters = s.chapters.filter((c) => c.id !== id);
        const cards = new Map([...s.cards].filter(([, c]) => c.chapterId !== id));
        const next = s.chapterId === id ? (sortChapters(chapters.filter((c) => c.side === s.side))[0]?.id ?? null) : s.chapterId;
        return { chapters, cards, chapterId: next, nodeId: s.chapterId === id ? ROOT : s.nodeId };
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

    importGames: (games, { side, into, source, sources }) => {
      if (!games.length) return 0;
      if (into !== "new") {
        let ch = get().chapters.find((c) => c.id === into);
        if (!ch) return 0;
        for (const g of games) ch = mergeGame(ch, g);
        update(ch, { chapterId: ch.id, nodeId: ROOT, trail: {} });
        return games.length;
      }
      let order = Math.max(-1, ...get().chapters.map((c) => c.order)) + 1;
      const made = games.map((g, i) => chapterFromGame(g, side === "auto" ? (gameSide(g) ?? get().side) : side, gameName(g, `Imported chapter ${i + 1}`), order++, sources?.[i] ?? source));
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
      update(deleteNode(ch, nodeId), inside ? { nodeId: p } : {});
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
      const ids = scope === "side" ? sideChapters(get().side).map((c) => c.id) : [scope];
      const chapterId = pickChapter(ids);
      if (!chapterId) {
        set({ mode: "drill", drill: { scope: ids, chapterId: ids[0] ?? "", nodeId: ROOT, phase: "empty", graded: false, tried: null, correct: 0, wrong: 0, lines: 0 } });
        return;
      }
      set({ mode: "drill", drill: drillLine(ids, chapterId, null) });
    },
    drillMove: (san) => {
      const d = get().drill;
      if (!d || (d.phase !== "your-turn" && d.phase !== "wrong")) return;
      const ch = get().chapters.find((c) => c.id === d.chapterId);
      if (!ch) return;
      const node = ch.nodes[d.nodeId];
      const hit = node.children.find((c) => ch.nodes[c].san === san);
      if (!hit) {
        if (!d.graded) for (const c of node.children) grade(ch, c, false);
        set({ drill: { ...d, phase: "wrong", tried: san, graded: true, wrong: d.graded ? d.wrong : d.wrong + 1 } });
        return;
      }
      if (!d.graded) grade(ch, hit, true);
      const after = ch.nodes[hit];
      const correct = d.graded ? d.correct : d.correct + 1;
      const end = after.children.length === 0;
      set({ drill: { ...d, nodeId: hit, phase: end ? "done" : "opponent", graded: false, tried: null, correct, lines: end ? d.lines + 1 : d.lines } });
    },
    drillOpponent: () => {
      const d = get().drill;
      if (!d || d.phase !== "opponent") return;
      const ch = get().chapters.find((c) => c.id === d.chapterId);
      if (!ch) return;
      const reply = pickReply(ch, d.nodeId, get().cards);
      if (!reply) {
        set({ drill: { ...d, phase: "done", lines: d.lines + 1 } });
        return;
      }
      const end = ch.nodes[reply].children.length === 0;
      set({ drill: { ...d, nodeId: reply, phase: end ? "done" : "your-turn", graded: false, tried: null, lines: end ? d.lines + 1 : d.lines } });
    },
    drillReveal: () => {
      const d = get().drill;
      if (!d || d.phase !== "your-turn") return;
      const ch = get().chapters.find((c) => c.id === d.chapterId);
      if (!ch) return;
      for (const c of ch.nodes[d.nodeId].children) grade(ch, c, false);
      set({ drill: { ...d, phase: "wrong", tried: null, graded: true, wrong: d.wrong + 1 } });
    },
    drillNext: () => {
      const d = get().drill;
      if (!d) return;
      const chapterId = pickChapter(d.scope);
      if (!chapterId) return;
      set({ drill: drillLine(d.scope, chapterId, d) });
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

