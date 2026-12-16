"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { Segmented } from "@/components/app/fields";
import { PageHeader, Panel, TwoColumn } from "@/components/app/Page";
import { LoadError, SavedCopyNote } from "@/components/app/records";
import Sheet from "@/components/app/Sheet";
import { AccountTotal, RecordsEmpty, SearchBox, SectionNote, StatStrip } from "@/components/app/summary";
import { useToast } from "@/components/app/Toast";
import Icon, { type IconName } from "@/components/ra/Icon";
import { Badge, Button, Field, Notice, TextInput } from "@/components/ra/ui";
import { dbMessage } from "@/lib/client/db";
import { buildRequestDelete, buildRequestSave, buildRequestStatus, fetchRequests, overlayRequests, telUrl, whatsAppUrl } from "@/lib/data/requests";
import { submitBatch } from "@/lib/data/save";
import { useLoader } from "@/lib/data/useLoader";
import type { CustomerRequest } from "@/lib/shared/types";

type Tab = "pending" | "bought" | "all";
type Shown = CustomerRequest & { pending?: boolean };

const shortDate = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(iso));
const notedAt = (iso: string) =>
  `${shortDate(iso)}, ${new Intl.DateTimeFormat("en-NG", { hour: "numeric", minute: "2-digit" }).format(new Date(iso))}`;

/** "3 days", "5 hours": how long the oldest request has waited. */
function waited(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  const units: [number, string][] = [
    [31536000, "year"],
    [2592000, "month"],
    [86400, "day"],
    [3600, "hour"],
    [60, "minute"],
  ];
  for (const [size, name] of units) {
    const n = Math.round(s / size);
    if (s >= size) return `${n} ${name}${n === 1 ? "" : "s"}`;
  }
  const n = Math.round(s);
  return `${n} second${n === 1 ? "" : "s"}`;
}

/** The phone's Market list: what customers asked you to stock. */
export default function MarketListPage() {
  const b = useBusiness();
  const router = useRouter();
  const toast = useToast();
  const list = useLoader(`requests:${b.branch.id}`, () => fetchRequests(b.business.id, b.branch.id));
  const requests = useMemo(() => (list.data ? overlayRequests(list.data, b.pending) : undefined), [list.data, b.pending]);

  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<Tab>("pending");
  const [selected, setSelected] = useState<Shown | null>(null);
  const [removing, setRemoving] = useState<Shown | null>(null);
  const [adding, setAdding] = useState<string | null>(null);

  // Opened from Stock or a sale's product search ("Add … to market list").
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (params.get("add") === "1") setAdding(params.get("item") ?? "");
  }, []);

  const stats = useMemo(() => {
    let pendingCount = 0;
    let boughtCount = 0;
    let withContact = 0;
    let oldest: string | null = null;
    for (const r of requests ?? []) {
      if (r.status === "pending") {
        pendingCount++;
        if (!oldest || r.created_at < oldest) oldest = r.created_at;
        if (r.customer_phone) withContact++;
      } else if (r.status === "bought") boughtCount++;
    }
    return { pendingCount, boughtCount, withContact, oldest };
  }, [requests]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (requests ?? []).filter((r) => {
      if (tab === "pending" && r.status !== "pending") return false;
      if (tab === "bought" && r.status !== "bought") return false;
      if (!q) return true;
      return r.item_name.toLowerCase().includes(q) || (r.customer_name ?? "").toLowerCase().includes(q) || (r.notes ?? "").toLowerCase().includes(q) || (r.customer_phone ?? "").includes(q);
    });
  }, [requests, tab, search]);

  const ctx = { userId: b.userId, businessId: b.business.id, branchId: b.branch.id };

  const toggle = async (r: Shown) => {
    const next = r.status === "bought" ? "pending" : "bought";
    try {
      if ((await submitBatch(buildRequestStatus(r, next), ctx)) === "synced")
        toast.show(next === "bought" ? "Marked as bought" : "Moved back to needed", next === "bought" ? `"${r.item_name}" has been purchased.` : undefined);
    } catch (err) {
      toast.show("Couldn't update", dbMessage(err as { message?: string }, "Could not update request status."), "danger");
    }
  };

  const remove = async (r: Shown) => {
    try {
      if ((await submitBatch(buildRequestDelete(r), ctx)) === "synced") toast.show("Item removed from list");
    } catch (err) {
      toast.show("Couldn't remove", dbMessage(err as { message?: string }, "Could not remove item."), "danger");
    }
    setRemoving(null);
  };

  const addToStock = (r: Shown) =>
    router.push(`/app/stock/new?name=${encodeURIComponent(r.item_name)}${r.quantity_needed ? `&quantity=${encodeURIComponent(r.quantity_needed)}` : ""}`);

  const total = requests?.length ?? 0;

  return (
    <>
      <PageHeader
        title="Market list"
        subtitle="What customers asked you to stock"
        actions={
          <Button icon="plus" onClick={() => setAdding("")} className="xl:hidden">
            Add
          </Button>
        }
      />
      {list.error && !requests && <LoadError message="Couldn't load your market list." onRetry={list.reload} />}
      <SavedCopyNote at={list.savedAt} />

      <TwoColumn
        asideFirst
        aside={
          <>
            <div className="xl:rounded-[20px] xl:bg-ra-card xl:border xl:border-ra-line xl:p-5">
        <AccountTotal
          label="To buy"
          display={`${stats.pendingCount} ${stats.pendingCount === 1 ? "item" : "items"}`}
          note={
            stats.pendingCount === 0
              ? "Nothing waiting. Note requests here as customers ask."
              : stats.withContact > 0
                ? `${stats.withContact} ${stats.withContact === 1 ? "customer is" : "customers are"} waiting to hear back`
                : "For your next trip to the market"
          }
        />
        <StatStrip
          className="mt-[18px]"
          loading={!requests}
          stats={[
            { label: "Follow-ups", value: String(stats.withContact) },
            { label: "Bought", value: String(stats.boughtCount) },
            { label: "Oldest wait", value: stats.oldest ? waited(stats.oldest) : "—" },
          ]}
        />

            </div>
            <Panel title="Add to market list" className="hidden xl:block">
              <AddRequestForm />
            </Panel>
          </>
        }
      >
        <SearchBox value={search} onChange={setSearch} placeholder="Search item, customer or note" className="mb-3" />
        <div className="mb-4">
          <Segmented
            label="Show"
            value={tab}
            onChange={setTab}
            options={[
              { value: "pending", label: `Needed (${stats.pendingCount})` },
              { value: "bought", label: `Bought (${stats.boughtCount})` },
              { value: "all", label: `All (${total})` },
            ]}
          />
        </div>

        {!requests ? (
          !list.error && <p className="text-[14px] text-ra-stone">Loading your market list…</p>
        ) : shown.length === 0 ? (
          <RecordsEmpty
            icon="shopping-bag"
            title={search ? "No matching requests" : tab === "pending" ? "Nothing to buy" : tab === "bought" ? "Nothing bought yet" : "Your market list is empty"}
            text={search ? "Try another word or a customer name." : "When a customer asks for something you don’t stock, note it here so you remember at the market."}
            action={
              <Button size="sm" variant="secondary" icon="plus" onClick={() => setAdding(search.trim())}>
                {search ? `Add "${search.trim()}"` : "Add a request"}
              </Button>
            }
          />
        ) : (
          <>
            <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
              {shown.map((r) => {
                const bought = r.status === "bought";
                const detail = [r.quantity_needed, r.customer_name || (r.customer_phone ? "Customer" : null), shortDate(r.created_at)].filter(Boolean).join(" · ");
                return (
                  <li key={r.id} className="flex items-center gap-1.5 border-b border-ra-line-soft last:border-0 pl-2 pr-3.5 min-h-[62px] hover:bg-ra-wash">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={bought}
                      aria-label={bought ? "Mark as still needed" : "Mark as bought"}
                      onClick={() => toggle(r)}
                      className={`w-9 h-9 shrink-0 inline-flex items-center justify-center rounded-full ${bought ? "text-ra-green" : "text-ra-pebble hover:text-ra-stone"}`}
                    >
                      <Icon name={bought ? "check-circle" : "circle"} size={24} />
                    </button>
                    <button type="button" onClick={() => setSelected(r)} className="flex-1 min-w-0 flex items-center gap-2.5 py-3 text-left" aria-label={`${r.item_name}${bought ? ", bought" : ""}. ${detail}. Opens options for this request`}>
                      <span className="flex-1 min-w-0">
                        <span className={`block text-[15px] font-medium tracking-[-0.15px] line-clamp-2 ${bought ? "text-ra-stone line-through" : ""}`}>{r.item_name}</span>
                        <span className="block text-[12.5px] text-ra-stone truncate mt-0.5">{detail}</span>
                        {r.notes ? <span className="block text-[12.5px] text-ra-stone truncate">{r.notes}</span> : null}
                      </span>
                      {r.pending ? <Badge tone="warning">Not synced</Badge> : null}
                      {r.customer_phone && !bought ? <Icon name="phone" size={15} className="text-ra-brand-text" /> : null}
                      <Icon name="chevron-right" size={16} className="text-ra-pebble" />
                    </button>
                  </li>
                );
              })}
            </ul>
            <SectionNote>Tick the circle when you&apos;ve bought it. Tap a request to contact the customer or add it to stock.</SectionNote>
          </>
        )}
      </TwoColumn>

      {selected && (
        <Sheet title={selected.item_name} onClose={() => setSelected(null)}>
          <p className="text-[14px] text-ra-graphite -mt-3 mb-4">
            {[selected.quantity_needed, selected.customer_name, `Noted ${notedAt(selected.created_at)}`].filter(Boolean).join(" · ")}
          </p>
          {selected.notes ? <p className="mb-3 text-[14px] leading-[20px] text-ra-graphite">{selected.notes}</p> : null}
          <ul className="rounded-[18px] border border-ra-line overflow-hidden mb-3">
            <ActionRow
              icon={selected.status === "bought" ? "rotate-ccw" : "check-circle"}
              title={selected.status === "bought" ? "Move back to needed" : "Mark as bought"}
              onClick={() => {
                const r = selected;
                setSelected(null);
                void toggle(r);
              }}
            />
            {selected.customer_phone ? (
              <ActionRow
                icon="message-circle"
                title="Message on WhatsApp"
                subtitle={`Tell ${selected.customer_name || "the customer"} it's in stock`}
                href={whatsAppUrl(selected.customer_phone, selected.customer_name, selected.item_name, b.business.name || "Our Store")}
              />
            ) : null}
            {selected.customer_phone ? <ActionRow icon="phone" title="Call" subtitle={selected.customer_phone} href={telUrl(selected.customer_phone)} /> : null}
            {b.canManageStock ? (
              <ActionRow
                icon="package"
                title="Add to stock"
                subtitle="Create the product with this name"
                onClick={() => {
                  const r = selected;
                  setSelected(null);
                  addToStock(r);
                }}
              />
            ) : null}
          </ul>
          <ul className="rounded-[18px] border border-ra-line overflow-hidden">
            <ActionRow
              icon="trash-2"
              title="Remove from list"
              danger
              onClick={() => {
                const r = selected;
                setSelected(null);
                setRemoving(r);
              }}
            />
          </ul>
        </Sheet>
      )}

      {removing && (
        <Sheet title="Remove from list?" onClose={() => setRemoving(null)}>
          <p className="text-[15px] text-ra-graphite mb-5">&ldquo;{removing.item_name}&rdquo; will be removed from your market list.</p>
          <div className="flex gap-2.5">
            <Button variant="secondary" full onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button variant="danger" full onClick={() => remove(removing)}>
              Remove
            </Button>
          </div>
        </Sheet>
      )}

      {adding !== null && <AddRequest initialItem={adding} onClose={() => setAdding(null)} />}
    </>
  );
}

function ActionRow({ icon, title, subtitle, onClick, href, danger }: { icon: IconName; title: string; subtitle?: string; onClick?: () => void; href?: string; danger?: boolean }) {
  const inner = (
    <>
      <span className={`w-9 h-9 rounded-[11px] inline-flex items-center justify-center shrink-0 ${danger ? "bg-ra-red-tint text-ra-red-text" : "bg-ra-paper-deep text-ra-ink"}`}>
        <Icon name={icon} size={18} />
      </span>
      <span className="flex-1 min-w-0">
        <span className={`block text-[15px] font-medium ${danger ? "text-ra-red-text" : ""}`}>{title}</span>
        {subtitle ? <span className="block text-[12.5px] text-ra-stone truncate">{subtitle}</span> : null}
      </span>
      {!danger && <Icon name="chevron-right" size={16} className="text-ra-pebble" />}
    </>
  );
  const cls = "w-full flex items-center gap-3 px-3.5 py-2.5 text-left hover:bg-ra-wash min-h-[56px]";
  return (
    <li className="border-b border-ra-line-soft last:border-0">
      {href ? (
        <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className={cls}>
          {inner}
        </a>
      ) : (
        <button type="button" onClick={onClick} className={cls}>
          {inner}
        </button>
      )}
    </li>
  );
}

function AddRequest({ initialItem, onClose }: { initialItem: string; onClose: () => void }) {
  return (
    <Sheet title="Add to market list" onClose={onClose}>
      <p className="text-[14px] text-ra-graphite -mt-3 mb-4">Something a customer asked for</p>
      <AddRequestForm initialItem={initialItem} onSaved={onClose} autoFocus />
    </Sheet>
  );
}

/** The add form: in a sheet on phones, always open in the side panel on wide screens. */
function AddRequestForm({ initialItem = "", onSaved, autoFocus }: { initialItem?: string; onSaved?: () => void; autoFocus?: boolean }) {
  const b = useBusiness();
  const toast = useToast();
  const [item, setItem] = useState(initialItem);
  const [quantity, setQuantity] = useState("");
  const [customer, setCustomer] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item.trim()) return setError("Type what the customer asked for.");
    setBusy(true);
    setError(null);
    try {
      const batch = buildRequestSave({
        businessId: b.business.id,
        branchId: b.branch.id,
        userId: b.userId,
        userName: b.userName,
        itemName: item,
        quantityNeeded: quantity,
        customerName: customer,
        customerPhone: phone,
        notes,
      });
      if ((await submitBatch(batch, { userId: b.userId, businessId: b.business.id, branchId: b.branch.id })) === "synced")
        toast.show("Added to your market list", `"${batch.request.item_name}" has been noted down.`);
      setItem("");
      setQuantity("");
      setCustomer("");
      setPhone("");
      setNotes("");
      onSaved?.();
    } catch (err) {
      setError(dbMessage(err as { message?: string }, "Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save}>
      <Field id={`${id}-i`} label="Item" required>
        <TextInput id={`${id}-i`} value={item} onChange={(e) => setItem(e.target.value)} autoFocus={autoFocus} placeholder="e.g. Peak Milk 400g, size 43 shoe" />
      </Field>
      <Field id={`${id}-q`} label="How many (optional)">
        <TextInput id={`${id}-q`} value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="e.g. 2 packs, 5 cartons" />
      </Field>
      <Field id={`${id}-c`} label="Customer name (optional)">
        <TextInput id={`${id}-c`} value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="e.g. Mama Chinedu" />
      </Field>
      <Field id={`${id}-p`} label="Customer phone (optional)">
        <TextInput id={`${id}-p`} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="So you can tell them when it's in" />
      </Field>
      <Field id={`${id}-n`} label="Note (optional)">
        <TextInput id={`${id}-n`} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Blue only, prefers Dutch brand" />
      </Field>
      {error && <Notice tone="danger" className="mb-4">{error}</Notice>}
      <Button type="submit" full loading={busy}>
        Save
      </Button>
    </form>
  );
}
