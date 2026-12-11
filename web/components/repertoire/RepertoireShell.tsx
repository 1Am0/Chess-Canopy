"use client";

import { useEffect } from "react";
import { useAppBootstrap } from "@/hooks/use-app-bootstrap";
import { useRepertoireSounds } from "@/hooks/use-repertoire-sounds";
import { useExplorerStore } from "@/lib/store";
import { useRepertoire } from "@/lib/repertoire/store";
import { Header } from "@/components/layout/Header";
import { BOARD_COLUMN, LoadingShell } from "@/components/layout/AppShell";
import { ImportProvider } from "@/components/players/ImportProvider";
import { ImportDialog } from "@/components/players/ImportDialog";
import { PlayerManager } from "@/components/players/PlayerManager";
import { FilterSheet } from "@/components/filters/FilterSheet";
import { BackupDialog } from "@/components/layout/BackupDialog";
import { ShortcutsDialog } from "@/components/layout/ShortcutsDialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { RepBoardColumn } from "@/components/repertoire/RepBoardColumn";
import { RepPanel } from "@/components/repertoire/RepPanel";
import { RepImportDialog } from "@/components/repertoire/RepImportDialog";
import { finishLogin } from "@/lib/repertoire/lichess-auth";
import { toast } from "sonner";
import { usePersistentStorage } from "@/hooks/use-persistent-storage";

/** The Repertoire page: your hand-built openings, in the explorer's frame (desk, rail, board column and sheet). */
export function RepertoireShell() {
  useAppBootstrap();
  useRepertoireSounds();
  const ready = useExplorerStore((s) => s.ready);
  const hasPlayers = useExplorerStore((s) => s.players.length > 0);
  const loaded = useRepertoire((s) => s.loaded);
  const load = useRepertoire((s) => s.load);
  const hasChapters = useRepertoire((s) => s.chapters.length > 0);
  usePersistentStorage(hasChapters || (ready && hasPlayers));

  useEffect(() => {
    if (!useRepertoire.getState().loaded) void load();
  }, [load]);

  // Back from Lichess's approval page: finish connecting and reopen the study picker.
  useEffect(() => {
    void finishLogin().then((r) => {
      if (!r) return;
      if (r.ok) toast.success(`Connected to Lichess as ${r.username}.`);
      else toast.error(r.error);
      useRepertoire.getState().setImport("studies");
    });
  }, []);

  return (
    <TooltipProvider>
      <ImportProvider>
        <div className="flex min-h-dvh flex-col desk overflow-x-clip lg:h-dvh lg:flex-row lg:overflow-hidden">
          <Header showTools={ready && hasPlayers} page="repertoire" />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:overflow-y-auto">
            {!(ready && loaded) ? (
              <LoadingShell />
            ) : (
              <main
                className={`mx-auto grid min-h-0 w-full max-w-[1600px] flex-1 grid-cols-1 lg:grid-cols-[auto_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] ${BOARD_COLUMN}`}
              >
                <section aria-label="Board" className="px-3 pt-4 pb-2 sm:px-4 lg:h-full lg:overflow-hidden lg:pt-4 lg:pr-4 lg:pb-3">
                  <RepBoardColumn />
                </section>
                <aside aria-label="Repertoire" className="flex min-w-0 flex-col px-3 pb-6 sm:px-4 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pt-[18px] lg:pb-5 lg:pl-1">
                  <RepPanel />
                </aside>
              </main>
            )}
          </div>
          <RepImportDialog />
          <ImportDialog />
          <PlayerManager />
          <FilterSheet />
          <ShortcutsDialog />
        <BackupDialog />
        </div>
      </ImportProvider>
    </TooltipProvider>
  );
}
