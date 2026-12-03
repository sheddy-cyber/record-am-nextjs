"use client";

import { createContext, useContext } from "react";
import type { LocalSession } from "@/lib/client/session";

export const AppSessionContext = createContext<{ session: LocalSession; online: boolean } | null>(null);

export function useAppSession() {
  const v = useContext(AppSessionContext);
  if (!v) throw new Error("useAppSession must be used inside AppShell");
  return v;
}

export const firstName = (s: LocalSession) => (s.fullName || s.email.split("@")[0]).split(/\s+/)[0];

export const initials = (s: LocalSession) => {
  const parts = (s.fullName || s.email).replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "R";
};
