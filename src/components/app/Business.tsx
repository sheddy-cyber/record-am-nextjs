"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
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
import { fetchProducts } from "@/lib/data/queries";
import { announceDataChanged, useLoader } from "@/lib/data/useLoader";
import type { Product } from "@/lib/shared/types";
import { useAppSession } from "./AppSession";

interface BusinessValue extends BusinessContext {
  userId: string;
  userName: string;
  includeCosts: boolean;
  canManageStock: boolean;
  products: Product[];
  productsLoading: boolean;
  productsError: string | null;
  reloadProducts: () => Promise<void>;
  switchBranch: (branchId: string) => void;
}

const BusinessCtx = createContext<BusinessValue | null>(null);

export function useBusiness() {
  const v = useContext(BusinessCtx);
  if (!v) throw new Error("useBusiness must be used inside BusinessProvider");
  return v;
}

export function BusinessProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAppSession();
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
  if (state === "none") {
    return (
      <Centered
        icon="box"
        title="No business on this account yet"
        body="Set up your business, or join one with a staff ID, in the Record Am phone app first. It will appear here straight away."
        action={<Button onClick={load} icon="refresh-cw">Check again</Button>}
      />
    );
  }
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
        products: products.data ?? [],
        productsLoading: products.loading && !products.data,
        productsError: products.error,
        reloadProducts: products.reload,
        switchBranch,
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
