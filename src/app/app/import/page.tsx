"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { Segmented } from "@/components/app/fields";
import { PageHeader } from "@/components/app/Page";
import PurchaseFields from "@/components/app/PurchaseFields";
import Icon from "@/components/ra/Icon";
import { Badge, Button, ButtonLink, Notice } from "@/components/ra/ui";
import { db, dbMessage } from "@/lib/client/db";
import { downloadTemplate, readSpreadsheet } from "@/lib/client/spreadsheet";
import { count, naira } from "@/lib/format";
import { buildSalesImport, buildStockImport, groupReceipts, readSaleRows, readStockRows, SALES_TEMPLATE, STOCK_TEMPLATE, stockImportProblem, type SaleRow, type StockRow } from "@/lib/data/imports";
import { fetchCustomers, fetchSuppliers } from "@/lib/data/queries";
import { submitBatch, type PurchaseChoice } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import { PAYMENT_METHOD_LABEL } from "@/lib/shared/constants";
import type { Category } from "@/lib/shared/types";

type Kind = "stock" | "sales";

/** The phone's "Import from Excel": a stock list, or past sales. */
export default function ImportPage() {
  const b = useBusiness();
  const [kind, setKind] = useState<Kind>("stock");
  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get("type");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (k === "sales" || k === "stock") setKind(k);
  }, []);

  if (!b.canManageStock)
    return (
      <>
        <PageHeader title="Import from Excel" />
        <Notice tone="info">Only the owner or a manager can import a stock list or past sales.</Notice>
      </>
    );
  return (
    <>
      <PageHeader title="Import from Excel" subtitle={`Into ${b.branch.name}. Excel (.xlsx) or CSV; your file stays on this computer until you import.`} />
      <div className="max-w-[420px] mb-6">
        <Segmented
          label="What to import"
          value={kind}
          onChange={(k) => {
            setKind(k);
            window.history.replaceState(null, "", `?type=${k}`);
          }}
          options={[
            { value: "stock", label: "Stock list" },
            { value: "sales", label: "Past sales" },
          ]}
        />
      </div>
      {kind === "stock" ? <StockImport key="stock" /> : <SalesImport key="sales" />}
    </>
  );
}

function Step({ n, title, detail, children }: { n: number; title: string; detail: string; children?: React.ReactNode }) {
  return (
    <section className="rounded-[18px] bg-ra-card border border-ra-line p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="w-7 h-7 rounded-full bg-ra-brand-tint text-ra-brand-text text-[13px] font-semibold inline-flex items-center justify-center shrink-0">{n}</span>
        <div className="flex-1 min-w-0">
          <p className="text-[15.5px] font-semibold">{title}</p>
          <p className="text-[13.5px] text-ra-stone">{detail}</p>
          {children ? <div className="mt-3">{children}</div> : null}
        </div>
      </div>
    </section>
  );
}

function FilePick({ fileName, busy, onFile }: { fileName: string | null; busy: boolean; onFile: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
      className={`rounded-[16px] border-2 border-dashed px-4 py-6 text-center transition-colors ${over ? "border-ra-brand bg-ra-accent-wash" : "border-ra-line"}`}
    >
      <Icon name="upload-cloud" size={26} className="mx-auto text-ra-stone" />
      <p className="text-[14.5px] mt-2">{fileName ? <strong>{fileName}</strong> : "Drop your file here, or"}</p>
      <Button size="sm" variant="secondary" className="mt-2" loading={busy} onClick={() => input.current?.click()}>
        {fileName ? "Choose another file" : "Choose a file"}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onFile(f);
        }}
      />
    </div>
  );
}

function Counts({ ok, warn, bad }: { ok: number; warn: number; bad: number }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Badge tone="success">{ok} ready</Badge>
      {warn > 0 && <Badge tone="warning">{warn} with a note</Badge>}
      {bad > 0 && <Badge tone="danger">{bad} can&apos;t be imported</Badge>}
    </div>
  );
}

const statusTone = (s: "valid" | "warning" | "error") => (s === "error" ? "danger" : s === "warning" ? "warning" : "success");

/** Saves batches one after another, reporting progress. */
async function saveAll(batches: { id: string }[], save: (i: number) => Promise<unknown>, onProgress: (done: number) => void) {
  for (let i = 0; i < batches.length; i++) {
    await save(i);
    onProgress(i + 1);
  }
}

// ─── Stock list ─────────────────────────────────────────────────────────────

function StockImport() {
  const b = useBusiness();
  const suppliers = useLoader(`suppliers:${b.business.id}`, () => fetchSuppliers(b.business.id));
  const categories = useLoader(`categories:${b.business.id}`, async () => {
    const { data, error } = await db().from("categories").select("*").eq("business_id", b.business.id).order("name");
    if (error) throw error;
    return (data ?? []) as Category[];
  });
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<StockRow[]>([]);
  const [reading, setReading] = useState(false);
  const [addToExisting, setAddToExisting] = useState(true);
  const [purchase, setPurchase] = useState<PurchaseChoice>({ record: true, supplierName: "", paidInFull: true });
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<{ created: number; restocked: number; skipped: number; queued: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const read = async (file: File) => {
    setError(null);
    setResult(null);
    setReading(true);
    try {
      const raw = await readSpreadsheet(file);
      if (!raw.length) throw new Error("The file doesn't have any product rows under the header row.");
      setFileName(file.name);
      setRows(readStockRows(raw, b.products));
    } catch (err) {
      setError((err as Error).message || "The file couldn't be read. Check it's an Excel (.xlsx) or CSV file.");
    } finally {
      setReading(false);
    }
  };

  const ok = rows.filter((r) => r.status === "valid").length;
  const warn = rows.filter((r) => r.status === "warning").length;
  const bad = rows.filter((r) => r.status === "error").length;
  const usable = rows.filter((r) => r.status !== "error" && (!r.existing || addToExisting));

  const run = async () => {
    setError(null);
    if (usable.length === 0) return setError("There are no products to import. Check the rows marked in red.");
    const problem = stockImportProblem(purchase);
    if (problem) return setError(problem);
    const plan = buildStockImport({
      businessId: b.business.id,
      branchId: b.branch.id,
      userId: b.userId,
      rows,
      addToExisting,
      categories: categories.data ?? [],
      purchase,
      suppliers: suppliers.data ?? [],
    });
    setProgress({ done: 0, total: plan.batches.length });
    let queued = false;
    try {
      await saveAll(
        plan.batches,
        async (i) => {
          const state = await submitBatch(plan.batches[i], { userId: b.userId, businessId: b.business.id, branchId: b.branch.id });
          if (state === "queued") queued = true;
        },
        (done) => setProgress({ done, total: plan.batches.length }),
      );
      void b.reloadProducts();
      setResult({ created: plan.created, restocked: plan.restocked, skipped: plan.skipped, queued });
      setRows([]);
      setFileName(null);
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The import stopped part-way. What was saved before the problem is kept; check Stock before importing again."));
    } finally {
      setProgress(null);
    }
  };

  if (result)
    return (
      <div className="max-w-[560px]">
        <Notice tone="success">
          {`${result.created} new ${result.created === 1 ? "product" : "products"} added`}
          {result.restocked ? `, ${result.restocked} you already had updated` : ""}
          {result.skipped ? `, ${result.skipped} skipped because you already have them` : ""}.
          {result.queued ? " Some of it is saved on this device and will sync when you're back online." : ""}
        </Notice>
        <div className="flex gap-2.5 mt-4">
          <ButtonLink href="/app/stock">Go to stock</ButtonLink>
          <Button variant="secondary" onClick={() => setResult(null)}>
            Import another file
          </Button>
        </div>
      </div>
    );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-5 items-start">
      <div className="flex flex-col gap-4">
        <Step n={1} title="Start from the template" detail="Columns for name, category, unit, cost and selling price, quantity, reorder level and barcode, with examples.">
          <Button size="sm" variant="secondary" icon="download" onClick={() => downloadTemplate("RecordAm_Stock_Import_Template.xlsx", "Stock Template", STOCK_TEMPLATE.headers, STOCK_TEMPLATE.rows, STOCK_TEMPLATE.widths)}>
            Download template (.xlsx)
          </Button>
        </Step>
        <Step n={2} title="Choose your file" detail="Your own column names work too: Item, Qty, Price, Cost and so on.">
          <FilePick fileName={fileName} busy={reading} onFile={read} />
        </Step>
        {rows.length > 0 && (
          <Step n={3} title="Check and import" detail={`${rows.length} ${rows.length === 1 ? "row" : "rows"} read.`}>
            <div className="flex flex-col gap-3">
              <Counts ok={ok} warn={warn} bad={bad} />
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input type="checkbox" checked={addToExisting} onChange={(e) => setAddToExisting(e.target.checked)} className="w-4 h-4 mt-0.5 accent-[var(--ra-brand)]" />
                <span>
                  <span className="block text-[14.5px] font-medium">Add to products you already have</span>
                  <span className="block text-[13px] text-ra-stone">Their quantity goes up by the amount in the file. Off: those rows are skipped.</span>
                </span>
              </label>
              <PurchaseFields value={purchase} onChange={setPurchase} suppliers={suppliers.data ?? []} />
              {error && <Notice tone="danger">{error}</Notice>}
              <Button size="lg" full loading={Boolean(progress)} disabled={usable.length === 0} onClick={run}>
                {progress ? `Importing… ${progress.done} of ${progress.total}` : `Import ${usable.length} ${usable.length === 1 ? "product" : "products"}`}
              </Button>
            </div>
          </Step>
        )}
        {error && rows.length === 0 && <Notice tone="danger">{error}</Notice>}
      </div>

      {rows.length > 0 && (
        <div className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden min-w-0">
          <div className="overflow-x-auto">
            <table className="w-full text-[13.5px]">
              <thead className="text-left text-[12px] uppercase tracking-[0.5px] text-ra-stone border-b border-ra-line">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Row</th>
                  <th className="px-3 py-2.5 font-medium">Product</th>
                  <th className="px-3 py-2.5 font-medium text-right">Qty</th>
                  <th className="px-3 py-2.5 font-medium text-right">Cost</th>
                  <th className="px-3 py-2.5 font-medium text-right">Price</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.row} className="border-b border-ra-line-soft last:border-0 align-top">
                    <td className="px-3 py-2.5 text-ra-stone ra-num">{r.row}</td>
                    <td className="px-3 py-2.5">
                      <span className="font-medium">{r.name || "—"}</span>
                      <span className="block text-[12px] text-ra-stone">
                        {[r.unit, r.categoryName, r.barcode].filter(Boolean).join(" · ")}
                        {r.existing ? " · already in your products" : ""}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right ra-num">{count(r.quantity)}</td>
                    <td className="px-3 py-2.5 text-right ra-num">{naira(r.costPrice)}</td>
                    <td className="px-3 py-2.5 text-right ra-num">{naira(r.sellingPrice)}</td>
                    <td className="px-3 py-2.5">
                      <Badge tone={statusTone(r.status)}>{r.status === "valid" ? (r.existing ? (addToExisting ? "Add stock" : "Skip") : "New") : r.status === "warning" ? "Check" : "Error"}</Badge>
                      {r.message && <span className="block text-[12px] text-ra-stone mt-1">{r.message}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Past sales ─────────────────────────────────────────────────────────────

function SalesImport() {
  const b = useBusiness();
  const customers = useLoader(`customers:${b.business.id}`, () => fetchCustomers(b.business.id));
  const [fileName, setFileName] = useState<string | null>(null);
  const [raw, setRaw] = useState<Awaited<ReturnType<typeof readSpreadsheet>>>([]);
  const [reading, setReading] = useState(false);
  const [deductStock, setDeductStock] = useState(false);
  const [autoCreate, setAutoCreate] = useState(true);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<{ receipts: number; items: number; newProducts: number; queued: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rows: SaleRow[] = useMemo(() => readSaleRows(raw, b.products, autoCreate), [raw, b.products, autoCreate]);
  const receipts = useMemo(() => groupReceipts(rows), [rows]);
  const ok = rows.filter((r) => r.status === "valid").length;
  const warn = rows.filter((r) => r.status === "warning").length;
  const bad = rows.filter((r) => r.status === "error").length;
  const owed = receipts.reduce((s, r) => s + r.amountOwed, 0);
  const total = receipts.reduce((s, r) => s + r.totalAmount, 0);

  const read = async (file: File) => {
    setError(null);
    setResult(null);
    setReading(true);
    try {
      const data = await readSpreadsheet(file);
      if (!data.length) throw new Error("No sales rows were found in this file.");
      setFileName(file.name);
      setRaw(data);
    } catch (err) {
      setError((err as Error).message || "The file couldn't be read. Check it's an Excel (.xlsx) or CSV file.");
    } finally {
      setReading(false);
    }
  };

  const run = async () => {
    setError(null);
    if (receipts.length === 0) return setError("There are no sales ready to import.");
    const plan = buildSalesImport({ businessId: b.business.id, branchId: b.branch.id, userId: b.userId, receipts, products: b.products, customers: customers.data ?? [], deductStock, autoCreate });
    setProgress({ done: 0, total: plan.batches.length });
    let queued = false;
    try {
      await saveAll(
        plan.batches,
        async (i) => {
          const state = await submitBatch(plan.batches[i], { userId: b.userId, businessId: b.business.id, branchId: b.branch.id });
          if (state === "queued") queued = true;
        },
        (done) => setProgress({ done, total: plan.batches.length }),
      );
      void b.reloadProducts();
      setResult({ receipts: plan.batches.length, items: plan.items, newProducts: plan.newProducts, queued });
      setRaw([]);
      setFileName(null);
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The import stopped part-way. Sales saved before the problem are kept; check Sales before importing again."));
    } finally {
      setProgress(null);
    }
  };

  if (result)
    return (
      <div className="max-w-[560px]">
        <Notice tone="success">
          {`${result.receipts} ${result.receipts === 1 ? "sale" : "sales"} imported (${result.items} ${result.items === 1 ? "line" : "lines"})`}
          {result.newProducts ? `, and ${result.newProducts} new ${result.newProducts === 1 ? "product" : "products"} added` : ""}.
          {result.queued ? " Some of it is saved on this device and will sync when you're back online." : ""}
        </Notice>
        <div className="flex gap-2.5 mt-4">
          <ButtonLink href="/app/sales">Go to sales</ButtonLink>
          <Button variant="secondary" onClick={() => setResult(null)}>
            Import another file
          </Button>
        </div>
      </div>
    );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-5 items-start">
      <div className="flex flex-col gap-4">
        <Step n={1} title="Start from the template" detail="One line per item sold. Lines with the same sale number and date become one receipt.">
          <Button size="sm" variant="secondary" icon="download" onClick={() => downloadTemplate("RecordAm_Sales_Import_Template.xlsx", "Sales Template", SALES_TEMPLATE.headers, SALES_TEMPLATE.rows, SALES_TEMPLATE.widths)}>
            Download template (.xlsx)
          </Button>
        </Step>
        <Step n={2} title="Choose your file" detail="Dates like 2026-10-15 or 15/10/2026. Payment can say cash, transfer, POS, mixed or credit.">
          <FilePick fileName={fileName} busy={reading} onFile={read} />
        </Step>
        {rows.length > 0 && (
          <Step n={3} title="Check and import" detail={`${rows.length} ${rows.length === 1 ? "line" : "lines"} → ${receipts.length} ${receipts.length === 1 ? "receipt" : "receipts"}, ${naira(total)}${owed > 0 ? `, ${naira(owed)} owed` : ""}.`}>
            <div className="flex flex-col gap-3">
              <Counts ok={ok} warn={warn} bad={bad} />
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input type="checkbox" checked={autoCreate} onChange={(e) => setAutoCreate(e.target.checked)} className="w-4 h-4 mt-0.5 accent-[var(--ra-brand)]" />
                <span>
                  <span className="block text-[14.5px] font-medium">Add products that aren&apos;t in your list</span>
                  <span className="block text-[13px] text-ra-stone">Added with no cost price. Off: those lines are left out.</span>
                </span>
              </label>
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input type="checkbox" checked={deductStock} onChange={(e) => setDeductStock(e.target.checked)} className="w-4 h-4 mt-0.5 accent-[var(--ra-brand)]" />
                <span>
                  <span className="block text-[14.5px] font-medium">Take these sales out of stock</span>
                  <span className="block text-[13px] text-ra-stone">Leave off for old sales your stock count already reflects.</span>
                </span>
              </label>
              {error && <Notice tone="danger">{error}</Notice>}
              <Button size="lg" full loading={Boolean(progress)} disabled={receipts.length === 0} onClick={run}>
                {progress ? `Importing… ${progress.done} of ${progress.total}` : `Import ${receipts.length} ${receipts.length === 1 ? "sale" : "sales"}`}
              </Button>
            </div>
          </Step>
        )}
        {error && rows.length === 0 && <Notice tone="danger">{error}</Notice>}
      </div>

      {rows.length > 0 && (
        <div className="flex flex-col gap-4 min-w-0">
          <div className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
            <p className="px-4 pt-3.5 pb-2 text-[13px] font-semibold uppercase tracking-[0.6px] text-ra-stone">Receipts to create</p>
            <ul>
              {receipts.slice(0, 50).map((r) => (
                <li key={`${r.saleNumber}-${r.dateLabel}`} className="flex items-center gap-3 px-4 py-2.5 border-t border-ra-line-soft text-[14px]">
                  <span className="flex-1 min-w-0">
                    <span className="block font-medium truncate">
                      {r.saleNumber} · {r.customerName || "Walk-in"}
                    </span>
                    <span className="block text-[12.5px] text-ra-stone truncate">
                      {r.dateLabel} · {PAYMENT_METHOD_LABEL[r.paymentMethod] ?? r.paymentMethod} · {r.items.map((i) => `${count(i.quantity)}x ${i.productName}`).join(", ")}
                    </span>
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block font-semibold ra-num">{naira(r.totalAmount)}</span>
                    {r.amountOwed > 0 ? <Badge tone="danger">Owes {naira(r.amountOwed)}</Badge> : <Badge tone="success">Paid</Badge>}
                  </span>
                </li>
              ))}
            </ul>
            {receipts.length > 50 && <p className="px-4 py-2.5 text-[13px] text-ra-stone border-t border-ra-line-soft">…and {receipts.length - 50} more.</p>}
          </div>
          {bad + warn > 0 && (
            <div className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
              <p className="px-4 pt-3.5 pb-2 text-[13px] font-semibold uppercase tracking-[0.6px] text-ra-stone">Lines to check</p>
              <ul>
                {rows
                  .filter((r) => r.status !== "valid")
                  .slice(0, 50)
                  .map((r) => (
                    <li key={r.row} className="flex items-center gap-3 px-4 py-2.5 border-t border-ra-line-soft text-[13.5px]">
                      <span className="text-ra-stone ra-num w-10">Row {r.row}</span>
                      <span className="flex-1 min-w-0 truncate">{r.productName || "—"}</span>
                      <Badge tone={statusTone(r.status)}>{r.message}</Badge>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </div>
      )}
      <p className="text-[12.5px] text-ra-stone xl:col-span-2">
        Sales are recorded in {b.branch.name}.{" "}
        <Link href="/app/sales" className="text-ra-brand-text font-medium">
          See sales
        </Link>
      </p>
    </div>
  );
}
