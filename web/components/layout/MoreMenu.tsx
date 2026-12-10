"use client";

import Link from "next/link";
import { BookMarked, Compass, Keyboard, Moon, MoreHorizontal, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useExplorerStore } from "@/lib/store";
import { playSound, unlockSound } from "@/lib/sound";
import { useDarkMode } from "@/lib/theme";

/**
 * Phone-only "more" menu: the link to the other page, the sound and dark-mode toggles and the shortcuts help, so the
 * header stays uncluttered.
 */
export function MoreMenu({ page = "explorer", explorerHref, repertoireHref }: { page?: "explorer" | "repertoire"; explorerHref: string; repertoireHref: string }) {
  const on = useExplorerStore((s) => s.soundEnabled);
  const setOn = useExplorerStore((s) => s.setSoundEnabled);
  const setUi = useExplorerStore((s) => s.setUi);
  const [dark, setDark] = useDarkMode();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="chit" size="icon" aria-label="More options" className="size-11 sm:hidden">
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuItem asChild>
          {page === "explorer" ? (
            <Link href={repertoireHref}>
              <BookMarked className="size-4" />
              Repertoire
            </Link>
          ) : (
            <Link href={explorerHref}>
              <Compass className="size-4" />
              Explorer
            </Link>
          )}
        </DropdownMenuItem>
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
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
