"use client";

import { useEffect } from "react";
import { requestPersistentStorage } from "@/lib/backup";

/**
 * Once there is something worth keeping (imported games, a repertoire chapter), ask the browser not to clear this
 * site's data when the disk runs low. Chrome, Edge and Safari decide silently; Firefox may ask once.
 */
export function usePersistentStorage(hasData: boolean): void {
  useEffect(() => {
    if (hasData) void requestPersistentStorage();
  }, [hasData]);
}
