"use client";

import { db } from "@/lib/client/db";
import type { Branch, Business, UserRole } from "@/lib/shared/types";

export interface BusinessContext {
  business: Business;
  branches: Branch[];
  branch: Branch;
  role: UserRole;
  staffId: string | null;
}

const branchPrefKey = (userId: string, businessId: string) => `record-am:active-branch:${userId}:${businessId}`;
const ctxKey = (userId: string) => `record-am:ctx:${userId}`;

/** Owners and managers see costs and profit; cashiers don't (as in the phone app). */
export const canViewCosts = (role: UserRole | null | undefined) => role === "owner" || role === "manager" || role === "auditor";
export const canManageStock = (role: UserRole | null | undefined) => role === "owner" || role === "manager";
export const canManagePurchases = canManageStock;

/**
 * The business, branch and role for this account, resolved the same way as
 * the phone app's start-up: the active membership; owners work in the branch
 * they last chose (else the main branch), staff in the branch they're assigned
 * to, and only see that branch.
 */
export async function loadBusinessContext(userId: string): Promise<BusinessContext | null> {
  // The membership, its business with that business's branches, and the
  // assigned branch, in one request (opening the app waits on this).
  const { data: membership, error } = await db()
    .from("business_members")
    .select("*, businesses(*, all_branches:branches(*)), branches(*)")
    .eq("user_id", userId)
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!membership) return null;

  const { all_branches: branchRows, ...business } = membership.businesses as Business & { all_branches?: Branch[] };
  const role = membership.role as UserRole;
  const assigned = (membership.branches as Branch | null) ?? null;

  // Main branch first, then oldest first.
  const all = ((branchRows ?? []) as Branch[])
    .filter((b) => b.is_active !== false)
    .sort((a, b) => Number(Boolean(b.is_main)) - Number(Boolean(a.is_main)) || String(a.created_at).localeCompare(String(b.created_at)));

  let branch: Branch | undefined;
  let branches: Branch[];
  if (role === "owner") {
    const preferred = readPref(branchPrefKey(userId, business.id));
    branch =
      (preferred ? all.find((b) => b.id === preferred) : undefined) ??
      (assigned ? all.find((b) => b.id === assigned.id) : undefined) ??
      all.find((b) => b.is_main) ??
      all[0];
    branches = all;
  } else {
    branch = (assigned ? all.find((b) => b.id === assigned.id) ?? assigned : undefined) ?? all.find((b) => b.is_main) ?? all[0];
    branches = branch ? [branch] : [];
  }
  if (!branch) return null;

  const ctx: BusinessContext = { business, branches, branch, role, staffId: (membership as { staff_id?: string }).staff_id ?? null };
  writePref(ctxKey(userId), JSON.stringify(ctx));
  return ctx;
}

/** Last context seen on this device, to paint instantly and to work offline. */
export function readCachedContext(userId: string): BusinessContext | null {
  try {
    const raw = readPref(ctxKey(userId));
    return raw ? (JSON.parse(raw) as BusinessContext) : null;
  } catch {
    return null;
  }
}

export function rememberBranch(userId: string, ctx: BusinessContext, branchId: string): BusinessContext {
  const branch = ctx.branches.find((b) => b.id === branchId) ?? ctx.branch;
  writePref(branchPrefKey(userId, ctx.business.id), branch.id);
  const next = { ...ctx, branch };
  writePref(ctxKey(userId), JSON.stringify(next));
  return next;
}

function readPref(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writePref(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}
