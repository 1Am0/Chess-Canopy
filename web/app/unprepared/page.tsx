import type { Metadata } from "next";
import { UnpreparedShell } from "@/components/unprepared/UnpreparedShell";

export const metadata: Metadata = {
  title: "Unprepared lines · Chess Canopy",
};

export default function UnpreparedPage() {
  return <UnpreparedShell />;
}
