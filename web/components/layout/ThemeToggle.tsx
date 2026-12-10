"use client";

import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RAIL_LABEL_LG } from "@/components/layout/rail";
import { useDarkMode } from "@/lib/theme";

/** Header button: switch between light and dark mode. */
export function ThemeToggle({ className, label }: { className?: string; label?: string }) {
  const [dark, setDark] = useDarkMode();
  return (
    <Button
      variant="chit"
      size="icon"
      className={className}
      aria-label="Dark mode"
      aria-pressed={dark}
      title={dark ? "Dark mode on (click for light)" : "Dark mode off (click for dark)"}
      onClick={() => setDark(!dark)}
    >
      {dark ? <Moon /> : <Sun />}
      {label && <span className={RAIL_LABEL_LG}>{label}</span>}
    </Button>
  );
}
