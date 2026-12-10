"use client";

import { useEffect, useMemo, useState } from "react";
import { useRepertoire } from "@/lib/repertoire/store";
import { cardIds, dueIn } from "@/lib/repertoire/drill";
import { cn } from "@/lib/utils";

/** Repertoire moves due for review, both sides, shared lines counted once (as the drill asks them). */
export function useDueTotal(): number {
  const loaded = useRepertoire((s) => s.loaded);
  const chapters = useRepertoire((s) => s.chapters);
  const cards = useRepertoire((s) => s.cards);
  // moves fall due while the page stays open: look again each minute
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!loaded) void useRepertoire.getState().load();
  }, [loaded]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const ids = useMemo(() => cardIds(chapters), [chapters]);
  return useMemo(() => dueIn(ids, cards, now), [ids, cards, now]);
}

/** A small count on the Repertoire link, so you can see a review is waiting without opening the page. */
export function DueBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      data-testid="due-badge"
      className={cn(
        "pointer-events-none inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 font-sans text-[10px] leading-none font-semibold text-primary-foreground tabular-nums",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
