"use client";

import { clearLocalData } from "./clearLocalData";

/**
 * Who is signed in on this device, kept so the app can open offline.
 * It holds identity only (no business data) and is deleted on sign-out and
 * whenever the server says the account no longer has access. It never grants
 * access on its own: every data request is still checked by the server.
 */
export interface LocalSession {
  userId: string;
  email: string;
  fullName: string;
  isAdmin: boolean;
  /** When the server last confirmed this account is approved (ms). */
  verifiedAt: number;
}

const KEY = "record-am:session";
/** Offline use is allowed for this long after the last successful check. */
export const OFFLINE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

export function readLocalSession(): LocalSession | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as LocalSession;
    return s && typeof s.userId === "string" && typeof s.verifiedAt === "number" ? s : null;
  } catch {
    return null;
  }
}

function writeLocalSession(s: LocalSession) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage full or blocked: the app still works online */
  }
}

export type VerifyResult =
  | { kind: "approved"; session: LocalSession }
  | { kind: "signed-out" }
  | { kind: "blocked" }
  | { kind: "unreachable" };

/** Asks the server who is signed in. Never cached. */
export async function verifySession(): Promise<VerifyResult> {
  let res: Response;
  try {
    res = await fetch("/api/me", { cache: "no-store", credentials: "same-origin" });
  } catch {
    return { kind: "unreachable" };
  }
  if (res.status === 401) return { kind: "signed-out" };
  if (res.status === 403) return { kind: "blocked" };
  if (!res.ok) return { kind: "unreachable" };
  const me = (await res.json()) as SignedInAs;
  return { kind: "approved", session: await rememberSignIn(me) };
}

export interface SignedInAs {
  userId: string;
  email: string;
  fullName?: string;
  isAdmin?: boolean;
}

/**
 * Keeps who the server confirmed is signed in (from /api/me, or straight
 * from sign-in so the app opens without asking again).
 */
export async function rememberSignIn(me: SignedInAs): Promise<LocalSession> {
  const previous = readLocalSession();
  // A different account on this browser: drop the previous person's local data first.
  if (previous && previous.userId !== me.userId) await clearLocalData("/app", { keepOutbox: true });
  const session: LocalSession = {
    userId: me.userId,
    email: me.email,
    fullName: me.fullName ?? "",
    isAdmin: Boolean(me.isAdmin),
    verifiedAt: Date.now(),
  };
  writeLocalSession(session);
  return session;
}
