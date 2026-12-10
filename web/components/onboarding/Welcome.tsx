"use client";

import Link from "next/link";
import { ArrowRight, BookMarked, Compass, Dumbbell, ShieldCheck } from "lucide-react";
import { PaperSheet } from "@/components/paper";
import { usePageHref } from "@/components/layout/Header";
import { ImportForm } from "@/components/players/ImportForm";
import { SamplePreview } from "@/components/onboarding/SamplePreview";
import { pickBackupFile } from "@/components/layout/BackupDialog";

const FEATURES = [
  {
    icon: Compass,
    title: "Explore your games",
    text: "Step through any opening and see how often you reach each position and how you score from it.",
  },
  {
    icon: BookMarked,
    title: "Build a repertoire",
    text: "Write down the lines you want to play, or import them from a PGN or a Lichess study.",
  },
  {
    icon: Dumbbell,
    title: "Drill it",
    text: "The board plays your opponents' replies; spaced repetition brings back the moves you miss.",
  },
];

/**
 * The first screen, shown until any games are imported: what the app does (headline and an example of the explorer),
 * the one thing to do next (import games, the form itself is the call to action), and the second path for people who
 * only want to prepare lines (the repertoire works without games). No tours, no popups.
 */
export function Welcome() {
  const repertoireHref = usePageHref("/repertoire");
  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-1 flex-col px-5 py-8 sm:px-8 sm:py-12 lg:py-14">
      <section className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:gap-14">
        <div className="min-w-0">
          <h1 className="font-serif text-4xl leading-[1.08] font-semibold tracking-tight text-ink [font-variation-settings:'opsz'_72] text-balance sm:text-5xl">
            See how you really score in every opening you play
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            Import your games to explore every position by your own results. Then build a repertoire and drill it until it sticks.
          </p>

          <PaperSheet as="section" aria-labelledby="welcome-import-title" className="mt-8 max-w-xl p-4 sm:p-6">
            <h2 id="welcome-import-title" className="mb-4 text-base font-semibold text-foreground">
              Import your games
            </h2>
            <ImportForm idPrefix="welcome" />
          </PaperSheet>

          <div className="mt-5 max-w-xl space-y-2 text-sm text-muted-foreground">
            <p>
              Only want to prepare lines?{" "}
              <Link href={repertoireHref} className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline">
                Build a repertoire <ArrowRight className="size-3.5" aria-hidden />
              </Link>{" "}
              No games needed.
            </p>
            <p>
              Have a backup file?{" "}
              <button type="button" onClick={pickBackupFile} className="font-medium text-primary underline-offset-4 hover:underline">
                Restore it
              </button>{" "}
              to bring back your games and repertoire.
            </p>
            <p className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              <span>Everything runs in your browser. Your games are never uploaded.</span>
            </p>
          </div>
        </div>

        <div className="min-w-0 lg:pt-2">
          <SamplePreview />
        </div>
      </section>

      <ul className="mt-14 grid gap-6 border-t border-rule pt-8 sm:grid-cols-3 sm:gap-8">
        {FEATURES.map(({ icon: Icon, title, text }) => (
          <li key={title} className="min-w-0">
            <Icon className="size-5 text-primary" aria-hidden />
            <h2 className="mt-2 text-sm font-semibold text-foreground">{title}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{text}</p>
          </li>
        ))}
      </ul>

      <p className="mt-10 text-center text-xs text-muted-foreground">Free and open source (MIT).</p>
    </div>
  );
}
