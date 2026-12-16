"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { ReceiptSheet, type ReceiptBusiness } from "@/components/app/Receipt";
import Sheet from "@/components/app/Sheet";
import Icon from "@/components/ra/Icon";
import { Button, Notice } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { naira } from "@/lib/format";
import { loadReceipt, receiptFromActivity, type ReceiptView } from "@/lib/data/receipts";
import { buildRepaymentDelete, buildSaleDelete, submitBatch } from "@/lib/data/save";
import type { ShownActivity } from "@/lib/data/overlay";

/** Where the edit screen finds the sale when it can't reach the server. */
export const editCopyKey = (saleId: string) => `record-am:edit:${saleId}`;

/** The business details printed on a receipt. */
export function receiptBusiness(b: ReturnType<typeof useBusiness>): ReceiptBusiness {
  return {
    name: b.business.name,
    logoUrl: b.business.logo_url,
    branchName: b.branch.name,
    address: b.branch.address || b.business.address,
    phone: b.branch.phone || b.business.phone,
  };
}

/** Edit, Receipt and Delete for a sale or debt payment, as on the phone app's sale card. */
export default function SaleActions({ a }: { a: ShownActivity }) {
  const b = useBusiness();
  const router = useRouter();
  const [receipt, setReceipt] = useState<{ view: ReceiptView; fromDevice: boolean; checking?: boolean } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isSale = a.kind === "sale";

  if (a.pending)
    return (
      <p className="mt-3 text-[13px] text-ra-stone flex items-center gap-1.5">
        <Icon name="clock" size={14} /> Edit, receipt and delete are available once this has synced.
      </p>
    );

  const business = receiptBusiness(b);

  // Shown at once from the copy on screen, then checked against the server
  // (debt payments made since); saving and sharing wait for that check.
  const openReceipt = async () => {
    setError(null);
    setReceipt({ view: receiptFromActivity(a), fromDevice: false, checking: true });
    try {
      const found = await loadReceipt(a, b.includeCosts);
      setReceipt((r) => (r ? found : r));
    } catch (err) {
      setReceipt(null);
      setError(dbMessage(err as { message?: string }, "The receipt couldn't be prepared right now."));
    }
  };

  const edit = () => {
    const saleId = a.sale_id ?? a.id;
    try {
      sessionStorage.setItem(editCopyKey(saleId), JSON.stringify(a));
    } catch {
      /* the edit screen loads it from the server */
    }
    router.push(`/app/sales/new?edit=${saleId}`);
  };

  const remove = async () => {
    setDeleting(true);
    setError(null);
    try {
      const batch = isSale ? buildSaleDelete(a, b.branch.id, b.products) : buildRepaymentDelete(a);
      await submitBatch(batch, { userId: b.userId, businessId: b.business.id, branchId: b.branch.id });
      setConfirming(false);
      void b.reloadProducts();
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "It couldn't be deleted. Nothing was changed; try again."));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <div className="flex gap-2 mt-3">
        {isSale && (
          <Button size="sm" variant="secondary" icon="edit" onClick={edit} className="flex-1 @[720px]:flex-none @[720px]:min-w-[120px]">
            Edit
          </Button>
        )}
        <Button size="sm" icon="file-text" onClick={openReceipt} className="flex-1 @[720px]:flex-none @[720px]:min-w-[120px]">
          Receipt
        </Button>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setConfirming(true);
          }}
          aria-label={isSale ? "Delete sale" : "Delete payment"}
          className="w-10 h-10 @[720px]:h-[38px] @[720px]:w-auto @[720px]:px-3.5 @[720px]:gap-1.5 @[720px]:text-[14px] @[720px]:font-semibold shrink-0 inline-flex items-center justify-center rounded-[12px] bg-ra-red-tint text-ra-red-text hover:opacity-80"
        >
          <Icon name="trash" size={17} />
          <span className="hidden @[720px]:inline">Delete</span>
        </button>
      </div>
      {error && !confirming ? (
        <div className="mt-2">
          <Notice tone="danger">{error}</Notice>
        </div>
      ) : null}

      {receipt && (
        <ReceiptSheet view={receipt.view} fromDevice={receipt.fromDevice} checking={receipt.checking} business={business} onClose={() => setReceipt(null)} />
      )}

      {confirming && (
        <Sheet title={isSale ? "Delete this sale?" : "Delete this payment?"} onClose={() => setConfirming(false)}>
          <p className="text-[15px] text-ra-graphite mb-5">
            {isSale ? (
              <>
                Sale {a.reference} ({naira(a.total_amount)}) will be removed. Its items go back into stock, and its debt and any payments on that
                debt are removed too. This can&apos;t be undone.
              </>
            ) : (
              <>
                The {naira(a.amount_paid)} payment from {a.customer_name}{" "}will be removed and that amount goes back on what they owe. This can&apos;t be
                undone.
              </>
            )}
          </p>
          {error ? (
            <div className="mb-4">
              <Notice tone="danger">{error}</Notice>
            </div>
          ) : null}
          <div className="flex gap-2.5">
            <Button variant="secondary" full onClick={() => setConfirming(false)}>
              Keep it
            </Button>
            <Button variant="danger" full loading={deleting} onClick={remove}>
              Delete
            </Button>
          </div>
        </Sheet>
      )}
    </>
  );
}
