"use client";

import Link from "next/link";
import { BookMarked, Compass, Download, Keyboard, Moon, Settings, Upload, Volume2, VolumeX } from "lucide-react";
import { downloadBackup, pickBackupFile } from "@/components/layout/BackupDialog";
import { DueBadge } from "@/components/layout/DueBadge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useMediaQuery } from "@/hooks/use-media-query";
import { RAIL_BTN, RAIL_LABEL_LG } from "@/components/layout/rail";
import { useExplorerStore } from "@/lib/store";
import { playSound, unlockSound } from "@/lib/sound";
import { useDarkMode } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * Settings: the low-frequency preferences (move sounds, dark mode), the shortcuts help and backup/restore, in one menu at the foot of
 * the desktop rail and at the end of the phone/tablet top bar, like the settings cog on chess.com and the user menu on
 * Lichess. On phones, where the rail's page links are hidden, it also holds the link to the other page.
 */
export function MoreMenu({ page = "explorer", explorerHref, repertoireHref, due = 0 }: { page?: "explorer" | "repertoire"; explorerHref: string; repertoireHref: string; due?: number }) {
  const on = useExplorerStore((s) => s.soundEnabled);
  const setOn = useExplorerStore((s) => s.setSoundEnabled);
  const setUi = useExplorerStore((s) => s.setUi);
  const [dark, setDark] = useDarkMode();
  // the desktop rail opens it beside its foot; the top bar drops it down
  const rail = useMediaQuery("(min-width: 64rem)");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="chit" size="icon" aria-label="Settings" className={cn("max-sm:size-11", RAIL_BTN)}>
          <Settings />
          <span className={RAIL_LABEL_LG}>Settings</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side={rail ? "right" : "bottom"} sideOffset={rail ? 10 : 4} className="min-w-52">
        <div className="sm:hidden">
          <DropdownMenuItem asChild>
            {page === "explorer" ? (
              <Link href={repertoireHref}>
                <BookMarked className="size-4" />
                Repertoire
                <DueBadge count={due} className="ml-auto" />
              </Link>
            ) : (
              <Link href={explorerHref}>
                <Compass className="size-4" />
                Explorer
              </Link>
            )}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </div>
        <DropdownMenuCheckboxItem
          checked={!on}
          onCheckedChange={(muted) => {
            unlockSound();
            setOn(!muted);
            if (!muted) playSound("move");
          }}
        >
          {on ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
          Mute move sounds
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem checked={dark} onCheckedChange={setDark}>
          <Moon className="size-4" />
          Dark mode
        </DropdownMenuCheckboxItem>
        <DropdownMenuItem onSelect={() => setUi({ shortcutsOpen: true })}>
          <Keyboard className="size-4" />
          Keyboard shortcuts
          <kbd className="ml-auto font-mono text-[11px] text-muted-foreground">?</kbd>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void downloadBackup()}>
          <Download className="size-4" />
          Back up data
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => pickBackupFile()}>
          <Upload className="size-4" />
          Restore from backup…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
