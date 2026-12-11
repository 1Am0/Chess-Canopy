"use client";

import { useEffect } from "react";
import { useExplorerStore } from "@/lib/store";
import { useRepertoire, type RepertoireState } from "@/lib/repertoire/store";
import { parentMap } from "@/lib/repertoire/tree";
import { ROOT, type Chapter } from "@/lib/repertoire/types";
import { DEFAULT_SOUND_THEME, classifyMove, playSound, setSoundTheme, setSoundsEnabled, unlockSound } from "@/lib/sound";

/** The tree and position the repertoire board shows (the chapter while building, the drill's line while drilling). */
function shown(s: RepertoireState): { tree: Chapter | null; nodeId: string } {
  if (s.mode === "drill") return { tree: s.drill?.tree ?? null, nodeId: s.drill?.nodeId ?? ROOT };
  return { tree: s.chapters.find((c) => c.id === s.chapterId) ?? null, nodeId: s.nodeId };
}

/**
 * Move sounds on the Repertoire page, as on the explorer (hooks/use-move-sounds.ts): playing or stepping forward
 * plays that move's sound, the drill's replies and the moves it plays for you sound too, stepping back and jumps are
 * softer. Switching chapters or starting a drill line is silent. "Mute move sounds" in Settings applies here as well.
 */
export function useRepertoireSounds() {
  const soundEnabled = useExplorerStore((s) => s.soundEnabled);
  useEffect(() => setSoundsEnabled(soundEnabled), [soundEnabled]);
  useEffect(() => setSoundTheme(DEFAULT_SOUND_THEME), []);

  useEffect(() => {
    const unlock = () => unlockSound();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    let prev = shown(useRepertoire.getState());
    return useRepertoire.subscribe((s) => {
      const next = shown(s);
      const before = prev;
      prev = next;
      const t = next.tree;
      if (!t || !before.tree || next.nodeId === before.nodeId) return;
      // another chapter or drill line: only the position matters, so stay quiet when it is a different tree
      if (before.tree.id !== t.id) return;
      const from = t.nodes[before.nodeId];
      const to = t.nodes[next.nodeId];
      if (!to) return;
      if (from?.children.includes(to.id)) return playSound(classifyMove(to.san));
      if (to.children.includes(before.nodeId)) return playSound("move", { soft: true });
      if (to.id === ROOT) return playSound("reset", { soft: true });
      // a jump: forward along the line (the drill playing your move and its reply) sounds like the last move
      const parents = parentMap(t);
      for (let p = parents.get(to.id); p; p = parents.get(p)) if (p === before.nodeId) return playSound(classifyMove(to.san));
      playSound("move", { soft: true });
    });
  }, []);
}
