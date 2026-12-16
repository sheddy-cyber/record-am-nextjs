"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { Pill, PillRow } from "@/components/app/DateRangeFilter";
import { PageHeader } from "@/components/app/Page";
import { LoadError, SavedCopyNote } from "@/components/app/records";
import Sheet from "@/components/app/Sheet";
import Avatar from "@/components/app/Avatar";
import { AccountTotal, ListColumns, RecordsEmpty, SearchBox, SectionNote, StatStrip, SummaryBand, Toolbar } from "@/components/app/summary";
import { showToast } from "@/components/app/Toast";
import Icon, { type IconName } from "@/components/ra/Icon";
import { Badge, Button, ButtonLink } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { naira } from "@/lib/format";
import { overlayDebts, type ShownDebt } from "@/lib/data/overlay";
import { fetchCustomers, fetchOpenDebts } from "@/lib/data/queries";
import { buildDebtDelete, buildDebtForgive, buildDebtSaleDelete, submitBatch } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import { cleanSaleNotes } from "@/lib/shared/records";

type Filter = "all" | "overdue" | "due_soon" | "partial";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "overdue", label: "Overdue" },
  { key: "due_soon", label: "Due soon" },
  { key: "partial", label: "Part paid" },
];

// Wide screens: customer, status, owed at first, paid, balance (and the payment button outside the row).
const COLS = "grid-cols-[minmax(0,1.5fr)_minmax(0,1.1fr)_120px_110px_120px_162px] !pr-0";
const COLS_ROW = "xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1.1fr)_120px_110px_120px]";

const longDate = (d: Date) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(d);
const wholeDays = (a: Date, b: Date) => Math.trunc((a.getTime() - b.getTime()) / 86_400_000);

/** Overdue, due today, due within a week or later: the phone's due-date wording. */
function dueInfo(dueDate?: string) {
  if (!dueDate) return null;
  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) return null;
  const days = wholeDays(due, new Date());
  if (days < 0) {
    const n = Math.abs(days);
    return { overdue: true, label: `Overdue by ${n} ${n === 1 ? "day" : "days"}` };
  }
  if (days === 0) return { soon: true, label: "Due today" };
  if (days <= 7) return { soon: true, label: `Due in ${days} ${days === 1 ? "day" : "days"}` };
  return { label: `Due ${longDate(due)}` };
}

function age(created: string) {
  const days = wholeDays(new Date(), new Date(created));
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

const isPartial = (d: ShownDebt) => d.status === "partial" || Number(d.amount_paid || 0) > 0;

function statusOf(d: ShownDebt) {
  const due = dueInfo(d.due_date);
  if (due?.overdue) return { text: due.label, cls: "text-ra-red-text" };
  if (due?.soon) return { text: due.label, cls: "text-ra-amber-text" };
  if (due) return { text: due.label, cls: "text-ra-stone" };
  return { text: `Since ${age(d.created_at)}`, cls: "text-ra-stone" };
}

/** The friendly reminder the phone shares, word for word. */
function reminderText(name: string, balance: number, business: string, dueDate?: string) {
  return (
    `Dear *${name}*,\n\nThis is a friendly reminder from *${business}*.\n\n` +
    `You have an outstanding balance of *${naira(balance)}*` +
    (dueDate ? ` which was due on *${new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" }).format(new Date(dueDate))}*` : "") +
    `.\n\nPlease make payment at your earliest convenience.\n\nThank you.\n_${business}_`
  );
}

/** The phone's Debts screen: who owes you, what's overdue, and what to do about it. */
export default function DebtsPage() {
  const b = useBusiness();
  const router = useRouter();
  const loaded = useLoader(`debts:${b.branch.id}`, () => fetchOpenDebts(b.business.id, b.branch.id));
  const customers = useLoader(`customers:${b.business.id}`, () => fetchCustomers(b.business.id));
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<ShownDebt | null>(null);
  const [deciding, setDeciding] = useState<ShownDebt | null>(null);

  const debts = useMemo(() => (loaded.data ? overlayDebts(loaded.data, b.pending) : undefined), [loaded.data, b.pending]);
  const total = (debts ?? []).reduce((s, d) => s + Number(d.balance || 0), 0);
  const summary = useMemo(() => {
    let overdue = 0;
    let dueSoon = 0;
    let partial = 0;
    for (const d of debts ?? []) {
      const due = dueInfo(d.due_date);
      if (due?.overdue) overdue += Number(d.balance || 0);
      else if (due?.soon) dueSoon += Number(d.balance || 0);
      if (isPartial(d)) partial += 1;
    }
    return { overdue, dueSoon, partial };
  }, [debts]);

  const listed = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (debts ?? [])
      .filter((d) => !q || (d.customer_name || "").toLowerCase().includes(q) || (d.customer_phone || "").includes(q) || (d.notes || "").toLowerCase().includes(q))
      .filter((d) => {
        if (filter === "all") return true;
        const due = dueInfo(d.due_date);
        if (filter === "overdue") return Boolean(due?.overdue);
        if (filter === "due_soon") return Boolean(due?.soon);
        return isPartial(d);
      })
      .sort((x, y) => Number(y.balance || 0) - Number(x.balance || 0));
  }, [debts, search, filter]);

  const phoneFor = (d: ShownDebt) => (customers.data ?? []).find((c) => c.id === d.customer_id)?.phone || d.customer_phone;

  const remind = async (d: ShownDebt) => {
    const phone = phoneFor(d);
    if (!phone) return showToast("No phone number", "Add a phone number to this customer to send a WhatsApp reminder.", "info");
    const text = reminderText(d.customer_name, Number(d.balance), b.business.name ?? "", d.due_date);
    if (navigator.share) {
      try {
        await navigator.share({ title: `Debt Reminder - ${d.customer_name}`, text });
        return;
      } catch {
        /* cancelled or not allowed: fall back to WhatsApp */
      }
    }
    let clean = phone.replace(/[^0-9+]/g, "");
    if (clean.startsWith("+")) clean = clean.slice(1);
    else if (clean.startsWith("0")) clean = `234${clean.slice(1)}`;
    window.open(`https://wa.me/${clean}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };

  return (
    <>
      <PageHeader
        title="Debts"
        subtitle={debts ? `${debts.length} ${debts.length === 1 ? "debt" : "debts"}` : "Who owes you, and what's been paid."}
        actions={
          <ButtonLink href="/app/debts/new" icon="plus">
            Record debt
          </ButtonLink>
        }
      />
      {loaded.error && !debts && <LoadError message="Couldn't load debts." onRetry={loaded.reload} />}
      <SavedCopyNote at={loaded.savedAt} />

      <div>
        {!debts ? (
          !loaded.error && <p className="text-[14px] text-ra-stone">Loading debts…</p>
        ) : debts.length === 0 ? (
          <div className="pt-6">
            <RecordsEmpty
              icon="check-circle"
              title="No one owes you"
              text="When you sell on credit, the debt shows up here until it's paid."
              action={
                <ButtonLink href="/app/debts/new" size="sm" variant="secondary">
                  Record a debt
                </ButtonLink>
              }
            />
          </div>
        ) : (
          <>
            <SummaryBand
              total={<AccountTotal label="Owed to you" amount={total} note={`Across ${debts.length} ${debts.length === 1 ? "debt" : "debts"}`} />}
              stats={
                <StatStrip
                  stats={[
                    { label: "Overdue", value: naira(summary.overdue), tone: summary.overdue > 0 ? "danger" : undefined },
                    { label: "Due this week", value: naira(summary.dueSoon) },
                    { label: "Part paid", value: String(summary.partial) },
                  ]}
                />
              }
            />
            <Toolbar className="mt-6 mb-4">
              <SearchBox value={search} onChange={setSearch} placeholder="Search name, phone or note" className="xl:max-w-[420px]" />
              <PillRow label="Show">
                {FILTERS.map((f) => (
                  <Pill key={f.key} label={f.label} active={filter === f.key} onClick={() => setFilter(f.key)} />
                ))}
              </PillRow>
            </Toolbar>

            {listed.length === 0 ? (
              <RecordsEmpty
                icon="search"
                title="No matching debts"
                text={search ? "Nothing matches your search." : "No debts in this group right now."}
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setSearch("");
                      setFilter("all");
                    }}
                  >
                    Show all debts
                  </Button>
                }
              />
            ) : (
              <>
                <div className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
                  <ListColumns
                    className={COLS}
                    columns={[{ label: "Customer" }, { label: "Status" }, { label: "Owed at first", align: "right" }, { label: "Paid", align: "right" }, { label: "Balance", align: "right" }, { label: "" }]}
                  />
                  <ul>
                    {listed.map((d) => {
                      const status = statusOf(d);
                      return (
                        <li key={d.id} className="border-b border-ra-line-soft last:border-0 flex items-stretch hover:bg-ra-wash">
                          <button
                            type="button"
                            onClick={() => setSelected(d)}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setDeciding(d);
                            }}
                            aria-label={`${d.customer_name}, owes ${naira(d.balance)}. ${status.text}`}
                            className={`flex-1 min-w-0 flex items-center gap-3 px-3.5 xl:pl-4 xl:pr-3 py-3 text-left xl:grid ${COLS_ROW}`}
                          >
                            <span className="flex items-center gap-3 min-w-0 flex-1">
                              <Avatar name={d.customer_name} size={38} />
                              <span className="min-w-0">
                                <span className="block text-[15px] font-medium truncate">{d.customer_name}</span>
                                <span className={`block text-[12.5px] truncate xl:hidden ${status.cls}`}>{status.text}</span>
                                <span className="hidden xl:block text-[12.5px] text-ra-stone truncate">{d.customer_phone || (d.sale_id ? "From a sale" : "Recorded debt")}</span>
                              </span>
                            </span>
                            <span className={`hidden xl:block text-[13.5px] truncate ${status.cls}`}>
                              {d.pending ? <Badge tone="warning">Not synced</Badge> : status.text}
                            </span>
                            <span className="hidden xl:block text-right text-[14px] ra-num text-ra-graphite">{naira(d.original_amount)}</span>
                            <span className="hidden xl:block text-right text-[14px] ra-num text-ra-graphite">{Number(d.amount_paid) > 0 ? naira(d.amount_paid) : "—"}</span>
                            <span className="text-right shrink-0">
                              <span className="block text-[15px] font-semibold ra-num">{naira(d.balance)}</span>
                              <span className="block text-[12.5px] text-ra-stone ra-num xl:hidden">
                                {d.pending ? <Badge tone="warning">Not synced</Badge> : isPartial(d) ? `of ${naira(d.original_amount)}` : "Not paid yet"}
                              </span>
                            </span>
                          </button>
                          <span className="hidden xl:flex w-[162px] shrink-0 items-center justify-end pr-3">
                            <ButtonLink href={`/app/debts/pay?id=${encodeURIComponent(d.id)}`} size="sm" variant="tinted" icon="cash">
                              Record payment
                            </ButtonLink>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <SectionNote className="text-center">
                  <span className="xl:hidden">Tap a debt to record a payment or send a reminder.</span>
                  <span className="hidden xl:inline">Click a debt for reminders, the customer, or to forgive or delete it. Right-click for forgive or delete.</span>
                </SectionNote>
              </>
            )}
          </>
        )}
      </div>

      {selected && (
        <Sheet title={selected.customer_name} onClose={() => setSelected(null)}>
          <p className="text-[14px] text-ra-graphite -mt-3 mb-4 ra-num">
            Owes {naira(selected.balance)} · {statusOf(selected).text}
          </p>
          {(isPartial(selected) || cleanSaleNotes(selected.notes)) && (
            <div className="rounded-[14px] bg-ra-paper-deep p-3 mb-3">
              {isPartial(selected) && (
                <p className="text-[14px] font-medium ra-num">
                  Paid {naira(selected.amount_paid)} of {naira(selected.original_amount)}
                </p>
              )}
              {cleanSaleNotes(selected.notes) ? <p className="text-[13.5px] text-ra-graphite mt-1">{cleanSaleNotes(selected.notes)}</p> : null}
            </div>
          )}
          <ul className="rounded-[18px] border border-ra-line overflow-hidden mb-3">
            <SheetRow icon="cash" title="Record a payment" subtitle="Part or all of what's owed" onClick={() => router.push(`/app/debts/pay?id=${encodeURIComponent(selected.id)}`)} />
            <SheetRow
              icon="message-circle"
              title="Send a reminder"
              subtitle={phoneFor(selected) ? `On WhatsApp to ${phoneFor(selected)}` : "Needs a phone number"}
              onClick={() => void remind(selected)}
            />
            {selected.customer_id ? <SheetRow icon="user" title="Open customer" onClick={() => router.push(`/app/customers/view?id=${encodeURIComponent(selected.customer_id!)}`)} /> : null}
          </ul>
          <ul className="rounded-[18px] border border-ra-line overflow-hidden">
            <SheetRow
              icon="trash-2"
              title="Forgive or delete debt"
              danger
              onClick={() => {
                const d = selected;
                setSelected(null);
                setDeciding(d);
              }}
            />
          </ul>
        </Sheet>
      )}

      {deciding && <ForgiveOrDelete debt={deciding} onClose={() => setDeciding(null)} />}
    </>
  );
}

/** Forgive the debt, or delete it (with its sale, if it came from one), as the phone asks. */
function ForgiveOrDelete({ debt, onClose }: { debt: ShownDebt; onClose: () => void }) {
  const b = useBusiness();
  const [busy, setBusy] = useState<"forgive" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const owed = naira(debt.balance);
  const ctx = { userId: b.userId, businessId: b.business.id, branchId: b.branch.id };

  const run = async (kind: "forgive" | "delete") => {
    setBusy(kind);
    setError(null);
    try {
      if (kind === "forgive") {
        if ((await submitBatch(buildDebtForgive(debt), ctx)) === "synced") showToast("Debt forgiven", `${owed} written off. Earlier payments stay on record.`);
      } else if (debt.sale_id) {
        if ((await submitBatch(buildDebtSaleDelete(debt), ctx)) === "synced") showToast("Debt and related sale deleted", "Items have been returned to inventory.");
      } else if ((await submitBatch(buildDebtDelete(debt.id, debt.customer_name, { withPayments: true, balance: Number(debt.balance) }), ctx)) === "synced") {
        showToast("Debt deleted");
      }
      onClose();
    } catch (err) {
      setError(dbMessage(err as { message?: string }, kind === "forgive" ? "Unable to forgive debt. Please try again." : "Unable to delete. Please try again."));
      setBusy(null);
    }
  };

  return (
    <Sheet title="Forgive or delete?" onClose={onClose}>
      <p className="text-[15px] text-ra-graphite mb-3">
        What should happen to {debt.customer_name}&apos;s debt of {owed}?
      </p>
      <ul className="text-[14px] text-ra-graphite mb-5 flex flex-col gap-2 list-disc pl-5">
        {debt.sale_id ? (
          <>
            <li>
              <strong className="text-ra-ink">Forgive debt:</strong> write off what is owed. The sale and any payments stay on record, marked forgiven.
            </li>
            <li>
              <strong className="text-ra-ink">Delete debt and sale:</strong> the sale was cancelled. Both are deleted and the items go back into stock.
            </li>
          </>
        ) : (
          <>
            <li>
              <strong className="text-ra-ink">Forgive:</strong> write it off. It stays on record with any payments, marked forgiven.
            </li>
            <li>
              <strong className="text-ra-ink">Delete:</strong> it was recorded by mistake. It is removed with its payments. This cannot be undone.
            </li>
          </>
        )}
      </ul>
      {error && <p className="mb-4 text-[14px] text-ra-red-text">{error}</p>}
      <div className="flex flex-col gap-2.5">
        <Button full loading={busy === "forgive"} disabled={Boolean(busy)} onClick={() => run("forgive")}>
          {debt.sale_id ? "Forgive debt" : "Forgive"}
        </Button>
        <Button variant="danger" full loading={busy === "delete"} disabled={Boolean(busy)} onClick={() => run("delete")}>
          {debt.sale_id ? "Delete debt and sale" : "Delete"}
        </Button>
        <Button variant="secondary" full disabled={Boolean(busy)} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </Sheet>
  );
}

function SheetRow({ icon, title, subtitle, onClick, danger }: { icon: IconName; title: string; subtitle?: string; onClick: () => void; danger?: boolean }) {
  return (
    <li className="border-b border-ra-line-soft last:border-0">
      <button type="button" onClick={onClick} className="w-full flex items-center gap-3 px-3.5 py-2.5 min-h-[56px] text-left hover:bg-ra-wash">
        <span className={`w-9 h-9 rounded-[11px] inline-flex items-center justify-center shrink-0 ${danger ? "bg-ra-red-tint text-ra-red-text" : "bg-ra-paper-deep text-ra-ink"}`}>
          <Icon name={icon} size={18} />
        </span>
        <span className="flex-1 min-w-0">
          <span className={`block text-[15px] font-medium ${danger ? "text-ra-red-text" : ""}`}>{title}</span>
          {subtitle ? <span className="block text-[12.5px] text-ra-stone truncate">{subtitle}</span> : null}
        </span>
        {!danger && <Icon name="chevron-right" size={16} className="text-ra-pebble" />}
      </button>
    </li>
  );
}
