"use client";

import { useEffect, useRef } from "react";
import { checkDailySummary, checkLowStock, checkOverdueDebts, maybeAutoClose } from "@/lib/client/notifications";
import { fetchDayBalance } from "@/lib/data/balance";
import { buildDayClose, submitBatch } from "@/lib/data/save";
import { useBusiness } from "./Business";

/**
 * Runs the phone's notification checks while the app is open: stock alerts
 * whenever products change, overdue debts on opening, and the evening
 * reminder to close the day and the automatic day close (checked every few
 * minutes).
 */
export default function AlertChecks() {
  const b = useBusiness();
  const { userId, business, branch, includeCosts, products, productsReady } = b;

  useEffect(() => {
    if (!productsReady) return;
    checkLowStock(userId, business.id, branch.id, branch.name, products);
  }, [userId, business.id, branch.id, branch.name, products, productsReady]);

  useEffect(() => {
    if (!navigator.onLine) return;
    void checkOverdueDebts(userId, business.id).catch(() => undefined);
  }, [userId, business.id]);

  // Closing waits for the products (their costs go into the day's figures).
  const productsRef = useRef(products);
  useEffect(() => {
    productsRef.current = products;
  });
  useEffect(() => {
    if (!productsReady) return;
    const run = () => {
      if (!navigator.onLine) return;
      void maybeAutoClose({
        userId,
        businessId: business.id,
        branchId: branch.id,
        loadDay: (date) => fetchDayBalance(business.id, branch.id, date, includeCosts, productsRef.current),
        close: (summary, notes) => submitBatch(buildDayClose({ summary, actualCash: summary.cash_in_hand_expected, notes, userId }), { userId, businessId: business.id, branchId: branch.id }),
      }).catch(() => undefined);
    };
    run();
    const timer = setInterval(run, 5 * 60_000);
    return () => clearInterval(timer);
  }, [userId, business.id, branch.id, includeCosts, productsReady]);

  useEffect(() => {
    const run = () => navigator.onLine && void checkDailySummary(userId, business.id, branch.id, includeCosts).catch(() => undefined);
    run();
    const timer = setInterval(run, 5 * 60_000);
    return () => clearInterval(timer);
  }, [userId, business.id, branch.id, includeCosts]);

  return null;
}
