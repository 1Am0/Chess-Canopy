"use client";

import Link from "next/link";
import { BookMarked, Compass } from "lucide-react";
import { DueBadge, useDueTotal } from "@/components/layout/DueBadge";
import { useExplorerStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { ImportIndicator } from "@/components/players/ImportIndicator";
import { PlayerSwitcher } from "@/components/players/PlayerSwitcher";
import { Logo } from "@/components/layout/Logo";
import { MoreMenu } from "@/components/layout/MoreMenu";
import { TornEdge } from "@/components/paper";
import { RAIL_BTN, RAIL_LABEL_LG } from "@/components/layout/rail";
import { cn } from "@/lib/utils";

/** The current page's rail link: pressed into the strip. */
const ACTIVE = "bg-[color-mix(in_oklab,var(--primary)_14%,transparent)] text-ink border-[color-mix(in_oklab,var(--primary)_45%,transparent)]";


/**
 * Link to the other page with the viewed side. The side is only in the address bar once it was chosen (or came from a
 * `?side=` link), and then it is the store's side, so that is what the link carries; otherwise the shared, persisted
 * store already holds it.
 */
export function usePageHref(path: "/" | "/repertoire" | "/unprepared"): string {
  const side = useExplorerStore((s) => s.filters.color ?? "white");
  const explicit = useExplorerStore((s) => s.sideExplicit);
  return explicit ? `${path}?side=${side}` : path;
}

export function Header({ showTools, page = "explorer" }: { showTools: boolean; page?: "explorer" | "repertoire" }) {
  const repertoireHref = usePageHref("/repertoire");
  const due = useDueTotal();
  const explorerHref = usePageHref("/");
  // The player picker (and the games import inside it) only affects the explorer. The desktop rail keeps it on both
  // pages so the rail never changes; the phone/tablet top bar drops it on the repertoire page.
  const explorerOnly = page === "repertoire" ? "max-lg:hidden" : "";

  return (
    <header
      className="paper-scope rail sticky top-0 z-20 bg-[var(--strip)] forced-colors:border-b lg:h-dvh lg:w-14 lg:shrink-0 lg:overflow-visible"
      style={{ backgroundImage: "var(--sheet-tile)" }}
    >
      {/* a torn strip of cream paper laid across the top of the desk */}
      <TornEdge seed={11} className="lg:hidden" />
      {/*
        Desktop: a 56px rail that grows to 224px on hover or focus (width only; the content is laid out for the open width
        and clipped, so nothing re-wraps). The edge shadow is a separate element that only changes opacity.
      */}
      <div
        style={{ backgroundImage: "var(--sheet-tile)" }}
        className="mx-auto max-w-[1600px] lg:absolute lg:inset-y-0 lg:left-0 lg:mx-0 lg:w-14 lg:max-w-none lg:border-r lg:border-rule lg:bg-[var(--strip)] lg:rail-open:w-56 lg:transition-[width] lg:duration-200 lg:ease-out motion-reduce:transition-none"
      >
        <div className="flex h-14 items-center gap-2 px-3 sm:px-4 lg:h-full lg:flex-col lg:items-stretch lg:gap-3 lg:overflow-hidden lg:px-2 lg:py-4">
          <div className="mr-1 flex shrink-0 items-center gap-2 text-primary lg:pl-[5.5px]">
            <Logo className="size-7" />
            <span className="hidden whitespace-nowrap font-serif text-xl leading-none font-semibold tracking-tight text-foreground sm:inline lg:opacity-0 lg:transition-opacity lg:duration-150 lg:rail-open:opacity-100 lg:rail-open:delay-75">Chess Canopy</span>
          </div>
          {showTools && <div className={cn("min-w-0 shrink lg:shrink-0", explorerOnly)} data-testid="player-switcher"><PlayerSwitcher /></div>}
          <div className="ml-auto flex shrink-0 items-center gap-1.5 max-sm:gap-2 lg:ml-0 lg:min-h-0 lg:flex-1 lg:flex-col lg:items-stretch">
            {showTools && <ImportIndicator />}
            {/* The two pages, always in the same place; the current one is marked. */}
            <Button asChild variant="chit" size="sm" className={cn("max-sm:hidden", RAIL_BTN, page === "explorer" && ACTIVE)}>
              <Link href={explorerHref} aria-label="Explorer" aria-current={page === "explorer" ? "page" : undefined}>
                <Compass />
                <span className={RAIL_LABEL_LG}>Explorer</span>
              </Link>
            </Button>
            <Button asChild variant="chit" size="sm" className={cn("max-sm:hidden", RAIL_BTN, page === "repertoire" && ACTIVE)}>
              <Link
                href={repertoireHref}
                aria-label={due > 0 ? `Repertoire, ${due} due` : "Repertoire"}
                aria-current={page === "repertoire" ? "page" : undefined}
                className="relative"
              >
                <BookMarked />
                <span className={RAIL_LABEL_LG}>Repertoire</span>
                <DueBadge count={due} className="absolute -top-1 -right-1 lg:top-0.5 lg:right-auto lg:left-[22px]" />
              </Link>
            </Button>
            {/* Settings sits at the foot of the rail, apart from the two pages; in the top bar it ends the row. */}
            <div className="lg:mt-auto">
              <MoreMenu page={page} explorerHref={explorerHref} repertoireHref={repertoireHref} due={due} />
            </div>
          </div>
        </div>
        {/* soft shadow on the open rail's right edge, so it reads as a drawer laid over the board */}
        <span
          aria-hidden
          className="pointer-events-none absolute top-0 left-full hidden h-full w-4 bg-gradient-to-r from-[color-mix(in_oklab,var(--shadow-ink)_30%,transparent)] to-transparent opacity-0 transition-opacity duration-200 motion-reduce:transition-none lg:block lg:rail-open:opacity-100"
        />
      </div>
    </header>
  );
}
