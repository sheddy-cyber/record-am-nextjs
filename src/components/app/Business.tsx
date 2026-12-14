"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import BrandMark from "@/components/ra/BrandMark";
import Icon from "@/components/ra/Icon";
import { Button } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import {
  canManageStock,
  canViewCosts,
  loadBusinessContext,
  readCachedContext,
  rememberBranch,
  type BusinessContext,
} from "@/lib/data/context";
import { fetchActivities, fetchCustomers, fetchExpenses, fetchOpenDebts, fetchProducts, fetchSuppliers } from "@/lib/data/queries";
import { announceDataChanged, setLoaderAccount, useLoader, warmLoader } from "@/lib/data/useLoader";
import { db } from "@/lib/client/db";
import { startAutoSync, useOutbox, type OutboxItem } from "@/lib/data/outbox";
import { fetchPaymentAccounts } from "@/lib/data/paymentAccounts";
import { fetchRequests } from "@/lib/data/requests";
import { overlayProducts, pendingIn } from "@/lib/data/overlay";
import type { Category, Product } from "@/lib/shared/types";
import { useAppSession } from "./AppSession";
import GetStarted from "./GetStarted";

interface BusinessValue extends BusinessContext {
  userId: string;
  userName: string;
  includeCosts: boolean;
  canManageStock: boolean;
  /** Products as the server last sent them, with records waiting on this device applied. */
  products: Product[];
  /** Records for this branch still waiting on this device to sync. */
  pending: OutboxItem[];
  productsLoading: boolean;
  /** True once products have arrived (from the server or this device). */
  productsReady: boolean;
  productsError: string | null;
  reloadProducts: () => Promise<void>;
  switchBranch: (branchId: string) => void;
  /** Reads the business, branches and role again (after a settings change). */
  reloadContext: () => Promise<void>;
}

const BusinessCtx = createContext<BusinessValue | null>(null);

export function useBusiness() {
  const v = useContext(BusinessCtx);
  if (!v) throw new Error("useBusiness must be used inside BusinessProvider");
  return v;
}

export function BusinessProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAppSession();
  // Device copies and the outbox belong to this account.
  setLoaderAccount(session.userId);
  const [ctx, setCtx] = useState<BusinessContext | null>(() => readCachedContext(session.userId));
  const [state, setState] = useState<"loading" | "ready" | "none" | "error">(ctx ? "ready" : "loading");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await loadBusinessContext(session.userId);
      setCtx(next);
      setState(next ? "ready" : "none");
      setError(null);
    } catch (err) {
      // Offline or a hiccup: keep working with what this device last saw.
      setError(dbMessage(err as { message?: string }));
      setState((s) => (s === "ready" ? "ready" : "error"));
    }
  }, [session.userId]);

  useEffect(() => {
    // Starts the load; state is set when it answers.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const includeCosts = canViewCosts(ctx?.role);
  const products = useLoader(ctx ? `products:${ctx.business.id}:${includeCosts}` : null, () =>
    fetchProducts(ctx!.business.id, includeCosts),
  );

  useEffect(() => startAutoSync(session.userId), [session.userId]);

  // Keep what the recording screens need on this device, so they open offline
  // even if they weren't visited while online. Same keys as the screens use.
  // Started a few seconds in, so the screen being opened loads first.
  const bizId = ctx?.business.id;
  const branchId = ctx?.branch.id;
  useEffect(() => {
    if (!bizId || !branchId || !navigator.onLine) return;
    const timer = setTimeout(() => {
      void warmLoader(`customers:${bizId}`, () => fetchCustomers(bizId));
      void warmLoader(`debts:${branchId}`, () => fetchOpenDebts(bizId, branchId));
      const ownOnly = ctx?.role === "owner" || ctx?.role === "manager" ? undefined : session.userId;
      void warmLoader(`expenses:${branchId}:${ownOnly ?? "all"}`, () => fetchExpenses(bizId, branchId, undefined, undefined, ownOnly));
      void warmLoader(`requests:${branchId}`, () => fetchRequests(bizId, branchId));
      void warmLoader(`payment-accounts:${bizId}`, () => fetchPaymentAccounts(bizId));
      // The Sales tab opens on all history, the latest 50 records.
      void warmLoader(`activity:${branchId}:all:${includeCosts}`, () => fetchActivities(bizId, branchId, { limit: 50, includeCosts }));
      if (canManageStock(ctx?.role)) {
        void warmLoader(`suppliers:${bizId}`, () => fetchSuppliers(bizId));
        void warmLoader(`categories:${bizId}`, async () => {
          const { data, error } = await db().from("categories").select("*").eq("business_id", bizId).order("name");
          if (error) throw error;
          return (data ?? []) as Category[];
        });
      }
    }, 5000);
    return () => clearTimeout(timer);
  }, [bizId, branchId, includeCosts, ctx?.role, session.userId]);
  const outbox = useOutbox();
  const pending = useMemo(() => (ctx ? pendingIn(outbox.items, ctx.business.id, ctx.branch.id) : []), [outbox.items, ctx]);
  const shownProducts = useMemo(
    () => (ctx ? overlayProducts(products.data ?? [], pendingIn(outbox.items, ctx.business.id), ctx.branch.id, includeCosts) : []),
    [products.data, outbox.items, ctx, includeCosts],
  );

  const switchBranch = useCallback(
    (branchId: string) => {
      setCtx((c) => (c ? rememberBranch(session.userId, c, branchId) : c));
      announceDataChanged();
    },
    [session.userId],
  );

  if (state === "loading") {
    return (
      <div className="min-h-[60dvh] flex items-center justify-center" aria-busy="true">
        <div className="animate-pulse">
          <BrandMark size={52} />
        </div>
      </div>
    );
  }
  if (state === "none") return <GetStarted userId={session.userId} onDone={load} />;

  if (state === "error" || !ctx) {
    return (
      <Centered
        icon="wifi-off"
        title="Couldn't load your business"
        body={error ?? "Check your connection and try again."}
        action={<Button onClick={load} icon="refresh-cw">Try again</Button>}
      />
    );
  }

  return (
    <BusinessCtx.Provider
      value={{
        ...ctx,
        userId: session.userId,
        userName: session.fullName,
        includeCosts,
        canManageStock: canManageStock(ctx.role),
        products: shownProducts,
        pending,
        productsLoading: products.loading && !products.data,
        productsReady: products.data !== undefined,
        productsError: products.error,
        reloadProducts: products.reload,
        switchBranch,
        reloadContext: load,
      }}
    >
      {children}
    </BusinessCtx.Provider>
  );
}

function Centered({ icon, title, body, action }: { icon: "box" | "wifi-off"; title: string; body: string; action: React.ReactNode }) {
  return (
    <div className="min-h-[60dvh] flex items-center justify-center">
      <div className="max-w-[420px] text-center">
        <span className="w-14 h-14 rounded-[18px] bg-ra-paper-deep inline-flex items-center justify-center mb-5">
          <Icon name={icon} size={26} />
        </span>
        <h1 className="text-[22px] font-semibold tracking-[-0.4px]">{title}</h1>
        <p className="text-[15px] leading-[21px] text-ra-graphite mt-2 mb-6">{body}</p>
        {action}
      </div>
    </div>
  );
}
