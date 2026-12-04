"use client";

import { useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { PageHeader } from "@/components/app/Page";
import { LoadError } from "@/components/app/records";
import Sheet from "@/components/app/Sheet";
import Icon from "@/components/ra/Icon";
import { Badge, Button, Field, Notice, TextInput, inputClass } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { count, naira, parseAmount } from "@/lib/format";
import { branchStock } from "@/lib/data/queries";
import { buildBranchDelete, buildBranchMain, buildBranchOpen, buildBranchSave, buildStockTransfer, submitBatch, type Batch } from "@/lib/data/save";
import { fetchAllBranches, fetchBranchToday, fetchUnitsByBranch } from "@/lib/data/team";
import { useLoader } from "@/lib/data/useLoader";
import type { Branch } from "@/lib/shared/types";

/** The phone's Branches screen (owner only): every branch today, switch, add, edit, close, delete, move stock. */
export default function BranchesPage() {
  const b = useBusiness();
  const isOwner = b.role === "owner";
  const list = useLoader(isOwner ? `branches-all:${b.business.id}` : null, () => fetchAllBranches(b.business.id));
  const ids = (list.data ?? []).map((x) => x.id).join(",");
  const today = useLoader(isOwner && ids ? `branch-today:${b.business.id}:${ids}` : null, () => fetchBranchToday(b.business.id, ids.split(",")));
  const units = useLoader(isOwner ? `branch-units:${b.business.id}` : null, () => fetchUnitsByBranch(b.business.id));
  const [form, setForm] = useState<Branch | "new" | null>(null);
  const [menu, setMenu] = useState<Branch | null>(null);
  const [confirm, setConfirm] = useState<{ kind: "close" | "delete"; branch: Branch } | null>(null);
  const [moving, setMoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const all = list.data ?? [];
  const open = all.filter((x) => x.is_active !== false);
  const closed = all.filter((x) => x.is_active === false);
  const totals = useMemo(() => {
    const t = { revenue: 0, sales: 0, units: 0 };
    for (const x of open) {
      t.revenue += today.data?.[x.id]?.revenue ?? 0;
      t.sales += today.data?.[x.id]?.count ?? 0;
      t.units += units.data?.[x.id] ?? 0;
    }
    return t;
  }, [open, today.data, units.data]);

  if (!isOwner)
    return (
      <>
        <PageHeader title="Branches" />
        <Notice tone="info">Only the owner manages branches.</Notice>
      </>
    );

  const run = async (batch: Batch, done: string, after?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await submitBatch(batch, { userId: b.userId, businessId: b.business.id, branchId: b.branch.id });
      await Promise.all([list.reload(), b.reloadContext()]);
      void today.reload();
      setNotice(done);
      after?.();
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "That couldn't be saved. Try again."));
    } finally {
      setBusy(false);
      setConfirm(null);
      setMenu(null);
    }
  };

  const switchTo = (x: Branch) => {
    b.switchBranch(x.id);
    setNotice(`You are now working in ${x.name}.`);
  };

  return (
    <>
      <PageHeader
        title="Branches"
        subtitle="Stock, sales and debts are kept separately for each branch."
        actions={
          <>
            {open.length > 1 && (
              <Button variant="secondary" icon="refresh-cw" onClick={() => setMoving(true)}>
                Move stock
              </Button>
            )}
            <Button icon="plus" onClick={() => setForm("new")}>
              Add branch
            </Button>
          </>
        }
      />
      {list.error && !list.data && <LoadError message="Couldn't load branches." onRetry={list.reload} />}
      {notice && (
        <div className="mb-4 max-w-[720px]">
          <Notice tone="success">{notice}</Notice>
        </div>
      )}
      {error && (
        <div className="mb-4 max-w-[720px]">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}

      <div className="rounded-[22px] bg-ra-paper-deep p-5 mb-5 max-w-[720px]">
        <p className="text-[13.5px] font-medium text-ra-graphite">All branches today</p>
        <p className="text-[32px] font-semibold tracking-[-1px] ra-num">{today.data ? naira(totals.revenue) : "–"}</p>
        <p className="text-[14px] text-ra-stone">
          {totals.sales} {totals.sales === 1 ? "sale" : "sales"} · {open.length} {open.length === 1 ? "branch" : "branches"} · {count(totals.units)} units in stock
        </p>
      </div>

      {!list.data && !list.error ? (
        <p className="text-[14px] text-ra-stone">Loading branches…</p>
      ) : (
        <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {[...open, ...closed].map((x) => {
            const here = x.id === b.branch.id;
            const s = today.data?.[x.id];
            const isClosed = x.is_active === false;
            return (
              <li key={x.id} className={`rounded-[18px] border p-4 ${isClosed ? "bg-ra-paper-deep border-ra-line-soft" : "bg-ra-card border-ra-line"}`}>
                <div className="flex items-start gap-3">
                  <span className="w-10 h-10 rounded-[12px] bg-ra-brand-tint text-ra-brand-text inline-flex items-center justify-center shrink-0">
                    <Icon name="home" size={19} />
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="flex items-center gap-2 flex-wrap">
                      <span className="text-[16px] font-semibold truncate">{x.name}</span>
                      {x.is_main && <Badge tone="brand">Main</Badge>}
                      {here && !isClosed && <Badge tone="success">You&apos;re here</Badge>}
                      {isClosed && <Badge tone="neutral">Closed</Badge>}
                    </p>
                    <p className="text-[13px] text-ra-stone truncate">
                      {x.address || "No address yet"}
                      {x.phone ? ` · ${x.phone}` : ""}
                    </p>
                  </div>
                  <button type="button" aria-label={`${x.name} options`} onClick={() => setMenu(x)} className="w-9 h-9 rounded-[10px] inline-flex items-center justify-center text-ra-graphite hover:bg-ra-wash">
                    <Icon name="more" size={18} />
                  </button>
                </div>
                {!isClosed && (
                  <div className="grid grid-cols-4 gap-2 mt-3">
                    {[
                      { v: s ? naira(s.revenue) : "–", l: "today" },
                      { v: s ? String(s.count) : "–", l: s?.count === 1 ? "sale" : "sales" },
                      { v: count(units.data?.[x.id] ?? 0), l: "units" },
                      { v: s ? String(s.staff) : "–", l: "staff" },
                    ].map((f) => (
                      <div key={f.l} className="rounded-[12px] bg-ra-paper-deep px-2.5 py-2 min-w-0">
                        <p className="text-[14.5px] font-semibold ra-num truncate">{f.v}</p>
                        <p className="text-[11.5px] text-ra-stone">{f.l}</p>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex gap-2 mt-3">
                  {isClosed ? (
                    <Button size="sm" variant="secondary" full loading={busy} onClick={() => run(buildBranchOpen(x.id, true, x.name), `${x.name} reopened.`)}>
                      Reopen
                    </Button>
                  ) : here ? (
                    <p className="text-[13px] text-ra-stone py-1.5">Records you add now go to this branch.</p>
                  ) : (
                    <Button size="sm" variant="secondary" full onClick={() => switchTo(x)}>
                      Switch to {x.name}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {menu && (
        <Sheet title={menu.name} onClose={() => setMenu(null)}>
          <div className="rounded-[16px] border border-ra-line overflow-hidden">
            {[
              { show: true, icon: "edit" as const, label: "Edit details", onClick: () => { setForm(menu); setMenu(null); } },
              { show: !menu.is_main && menu.is_active !== false, icon: "check-circle" as const, label: "Make this the main branch", onClick: () => run(buildBranchMain(b.business.id, menu.id, menu.name), `${menu.name} is now your main branch.`) },
              { show: !menu.is_main && menu.is_active !== false, icon: "x" as const, label: "Close branch", onClick: () => setConfirm({ kind: "close", branch: menu }) },
              { show: !menu.is_main, icon: "trash" as const, label: "Delete branch", onClick: () => setConfirm({ kind: "delete", branch: menu }), danger: true },
            ]
              .filter((o) => o.show)
              .map((o) => (
                <button key={o.label} type="button" disabled={busy} onClick={o.onClick} className={`w-full flex items-center gap-3 px-4 py-3.5 text-left text-[15px] hover:bg-ra-wash border-b border-ra-line-soft last:border-0 ${o.danger ? "text-ra-red-text" : ""}`}>
                  <Icon name={o.icon} size={19} /> {o.label}
                </button>
              ))}
          </div>
          {menu.is_main && <p className="text-[13px] text-ra-stone mt-3">The main branch can&apos;t be closed or deleted. Make another branch the main branch first.</p>}
        </Sheet>
      )}

      {confirm && (
        <Sheet title={confirm.kind === "close" ? `Close ${confirm.branch.name}?` : `Delete ${confirm.branch.name}?`} onClose={() => setConfirm(null)}>
          <p className="text-[15px] text-ra-graphite mb-5">
            {confirm.kind === "close"
              ? "It disappears from the branch switcher and staff lists, and staff working there move to the main branch. All of its sales and records are kept, and you can reopen it at any time."
              : "Only a branch with no sales, debts, expenses, goods bought or closed days can be deleted. This can't be undone."}
          </p>
          <div className="flex gap-2.5">
            <Button variant="secondary" full onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              full
              loading={busy}
              onClick={() =>
                confirm.kind === "close"
                  ? run(buildBranchOpen(confirm.branch.id, false, confirm.branch.name), `${confirm.branch.name} closed. Its sales and records are kept.`, () => {
                      if (confirm.branch.id === b.branch.id) {
                        const main = open.find((x) => x.is_main);
                        if (main) b.switchBranch(main.id);
                      }
                    })
                  : run(buildBranchDelete(b.business.id, confirm.branch.id, confirm.branch.name), `${confirm.branch.name} deleted.`)
              }
            >
              {confirm.kind === "close" ? "Close branch" : "Delete"}
            </Button>
          </div>
        </Sheet>
      )}

      {form && <BranchForm branch={form === "new" ? null : form} onClose={() => setForm(null)} onSaved={(msg) => { setForm(null); setNotice(msg); void list.reload(); void b.reloadContext(); }} />}
      {moving && <MoveStock branches={open} onClose={() => setMoving(false)} onDone={(msg) => { setMoving(false); setNotice(msg); void units.reload(); }} />}
    </>
  );
}

function BranchForm({ branch, onClose, onSaved }: { branch: Branch | null; onClose: () => void; onSaved: (msg: string) => void }) {
  const b = useBusiness();
  const [name, setName] = useState(branch?.name ?? "");
  const [address, setAddress] = useState(branch?.address ?? "");
  const [phone, setPhone] = useState(branch?.phone ?? "");
  const [makeMain, setMakeMain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const batch = buildBranchSave({ id: branch?.id, businessId: b.business.id, name, address, phone, makeMain: !branch && makeMain });
      await submitBatch(batch, { userId: b.userId, businessId: b.business.id, branchId: b.branch.id });
      onSaved(branch ? "Branch updated." : `${name.trim()} is ready. Assign staff to it from Team.`);
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The branch couldn't be saved. Try again."));
      setBusy(false);
    }
  };
  return (
    <Sheet title={branch ? "Edit branch" : "New branch"} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4">
        {!branch && <p className="text-[14px] text-ra-stone -mt-2">Stock, sales and debts are tracked separately for each branch.</p>}
        <Field id="bn" label="Name" required className="mb-0">
          <TextInput id="bn" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Yaba" maxLength={60} autoFocus />
        </Field>
        <Field id="ba" label="Address (optional)" className="mb-0">
          <TextInput id="ba" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, market or plaza" maxLength={160} />
        </Field>
        <Field id="bp" label="Phone (optional)" className="mb-0">
          <TextInput id="bp" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0801 234 5678" maxLength={20} />
        </Field>
        {!branch && (
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input type="checkbox" checked={makeMain} onChange={(e) => setMakeMain(e.target.checked)} className="w-4 h-4 mt-0.5 accent-[var(--ra-brand)]" />
            <span>
              <span className="block text-[14.5px] font-medium">Make this the main branch</span>
              <span className="block text-[13px] text-ra-stone">The main branch is the default for new staff.</span>
            </span>
          </label>
        )}
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" size="lg" full loading={busy}>
          {branch ? "Save changes" : "Add branch"}
        </Button>
      </form>
    </Sheet>
  );
}

/** "Move stock" between two open branches; both sides are recorded in stock history. */
function MoveStock({ branches, onClose, onDone }: { branches: Branch[]; onClose: () => void; onDone: (msg: string) => void }) {
  const b = useBusiness();
  const [fromId, setFromId] = useState(b.branch.id);
  const [toId, setToId] = useState(branches.find((x) => x.id !== b.branch.id)?.id ?? "");
  const [productId, setProductId] = useState("");
  const [query, setQuery] = useState("");
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stocked = b.products.filter((p) => !p.is_service);
  const product = stocked.find((p) => p.id === productId);
  const available = product ? branchStock(product, fromId) : 0;
  const results = stocked.filter((p) => !query.trim() || p.name.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8);
  const n = parseAmount(qty);

  const save = async () => {
    setError(null);
    if (!product) return setError("Choose the product to move.");
    if (fromId === toId) return setError("Choose two different branches.");
    if (!(n > 0)) return setError("Enter how many to move.");
    if (n > available) return setError(`Only ${count(available)} ${product.unit} at ${branches.find((x) => x.id === fromId)?.name}.`);
    setBusy(true);
    try {
      await submitBatch(
        buildStockTransfer({ businessId: b.business.id, productId: product.id, fromBranchId: fromId, toBranchId: toId, quantity: n, notes: note, productName: product.name }),
        { userId: b.userId, businessId: b.business.id, branchId: b.branch.id },
      );
      void b.reloadProducts();
      onDone(`${count(n)} ${product.unit} of ${product.name} moved to ${branches.find((x) => x.id === toId)?.name}.`);
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "The stock couldn't be moved. Try again."));
      setBusy(false);
    }
  };

  const pick = (label: string, value: string, set: (v: string) => void, exclude?: string) => (
    <Field id={label} label={label} className="mb-0">
      <select id={label} value={value} onChange={(e) => set(e.target.value)} className={inputClass}>
        {branches
          .filter((x) => x.id !== exclude)
          .map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
      </select>
    </Field>
  );

  return (
    <Sheet title="Move stock" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          {pick("From", fromId, setFromId)}
          {pick("To", toId, setToId, fromId)}
        </div>
        {product ? (
          <div className="flex items-center justify-between gap-3 rounded-[14px] bg-ra-paper-deep px-4 py-3">
            <span>
              <span className="block text-[15px] font-medium">{product.name}</span>
              <span className="block text-[13px] text-ra-stone">
                {count(available)} {product.unit} at {branches.find((x) => x.id === fromId)?.name}
              </span>
            </span>
            <Button size="sm" variant="secondary" onClick={() => setProductId("")}>
              Change
            </Button>
          </div>
        ) : (
          <div>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products" aria-label="Search products" className={inputClass} />
            <ul className="mt-2 rounded-[14px] border border-ra-line overflow-hidden">
              {results.map((p) => (
                <li key={p.id} className="border-b border-ra-line-soft last:border-0">
                  <button type="button" onClick={() => setProductId(p.id)} className="w-full flex justify-between gap-3 px-4 py-2.5 text-left text-[14.5px] hover:bg-ra-wash">
                    <span className="truncate">{p.name}</span>
                    <span className="text-ra-stone ra-num shrink-0">{count(branchStock(p, fromId))}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <Field id="mq" label="Quantity" className="mb-0">
          <input id="mq" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^0-9.]/g, ""))} className={`${inputClass} ra-num`} />
        </Field>
        <Field id="mnote" label="Note (optional)" className="mb-0">
          <TextInput id="mnote" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Weekend restock for Yaba" maxLength={200} />
        </Field>
        {error && <Notice tone="danger">{error}</Notice>}
        <Button size="lg" full loading={busy} onClick={save}>
          Move stock
        </Button>
      </div>
    </Sheet>
  );
}
