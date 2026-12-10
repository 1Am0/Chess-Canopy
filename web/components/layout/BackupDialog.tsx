"use client";

import { useState } from "react";
import { create } from "zustand";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { backupFileName, countsOf, decodeBackup, encodeBackup, makeBackup, restoreBackup, type Backup } from "@/lib/backup";

/** A backup file the user picked, waiting for them to confirm the restore. */
const usePendingRestore = create<{ pending: { backup: Backup; file: string } | null; set: (p: { backup: Backup; file: string } | null) => void }>()(
  (set) => ({ pending: null, set: (pending) => set({ pending }) }),
);

const n = (x: number) => x.toLocaleString();
const plural = (x: number, one: string, many = `${one}s`) => `${n(x)} ${x === 1 ? one : many}`;
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Save everything to one file. */
export async function downloadBackup(): Promise<void> {
  try {
    const b = await makeBackup();
    const { blob, ext } = await encodeBackup(b);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = backupFileName(ext);
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    const c = countsOf(b);
    toast.success(`Backed up ${plural(c.games, "game")} and ${plural(c.chapters, "chapter")}.`);
  } catch (e) {
    toast.error(`Could not back up: ${errText(e)}`);
  }
}

/** Open the file picker; a valid backup opens the confirmation dialog. */
export function pickBackupFile(): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".gz,.json,application/json,application/gzip";
  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      usePendingRestore.getState().set({ backup: await decodeBackup(file), file: file.name });
    } catch (e) {
      toast.error(errText(e));
    }
  });
  input.click();
}

/** Mounted once per page: confirms a restore, then reloads so every view reads the restored data. */
export function BackupDialog() {
  const pending = usePendingRestore((s) => s.pending);
  const setPending = usePendingRestore((s) => s.set);
  const [busy, setBusy] = useState(false);
  const c = pending ? countsOf(pending.backup) : null;
  const date = pending?.backup.exportedAt ? new Date(pending.backup.exportedAt).toLocaleDateString(undefined, { dateStyle: "medium" }) : null;

  const restore = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      await restoreBackup(pending.backup);
      location.reload();
    } catch (e) {
      setBusy(false);
      toast.error(`Could not restore: ${errText(e)}`);
    }
  };

  return (
    <Dialog open={!!pending} onOpenChange={(o) => !o && !busy && setPending(null)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl font-semibold tracking-tight">Restore this backup?</DialogTitle>
          <DialogDescription>{date ? `Made on ${date}.` : pending?.file} Anything already here is kept.</DialogDescription>
        </DialogHeader>
        {c && (
          <ul className="space-y-1 text-sm">
            <li>{plural(c.games, "game")} from {plural(c.players, "player")}</li>
            <li>
              {plural(c.chapters, "repertoire chapter")}, {plural(c.cards, "drilled move")}
            </li>
          </ul>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => setPending(null)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void restore()} disabled={busy}>
            {busy ? "Restoring…" : "Restore"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
