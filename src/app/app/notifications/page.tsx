"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { Segmented } from "@/components/app/fields";
import { BackHeader } from "@/components/app/Page";
import Sheet from "@/components/app/Sheet";
import { IconBox, RecordsEmpty, SectionNote, type Tint } from "@/components/app/summary";
import Icon, { type IconName } from "@/components/ra/Icon";
import { Button } from "@/components/ra/ui";
import { clearAll, deleteNotification, markAllAsRead, markAsRead, useNotifications, type InAppNotification, type NotificationType } from "@/lib/client/notifications";

// Same language as "Needs attention" on Home: a soft tint with the glyph in the tone's colour.
const TYPE_TINT: Record<NotificationType, Tint> = { low_stock: "red", mismatch: "amber", debt_reminder: "brand", daily_summary: "green", system: "neutral" };
const TYPE_ICON: Record<NotificationType, IconName> = { low_stock: "package", mismatch: "alert-triangle", debt_reminder: "credit-card", daily_summary: "pie-chart", system: "bell" };

function actionLabel(n: InAppNotification) {
  if (n.href?.includes("stock") || n.type === "low_stock" || n.type === "mismatch") return "View Inventory";
  if (n.href?.includes("debts") || n.type === "debt_reminder") return "View Debts";
  if (n.type === "daily_summary") return "Balance Day";
  return "View Details";
}

/** "5 minutes ago" today, the time yesterday, else "Dec 3". */
function timeLabel(iso: string) {
  const date = new Date(iso);
  const now = new Date();
  const hours = (now.getTime() - date.getTime()) / 3_600_000;
  if (hours < 24) {
    const mins = Math.round(hours * 60);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
    const h = Math.round(hours);
    return `${h} hour${h === 1 ? "" : "s"} ago`;
  }
  const y = new Date();
  y.setDate(now.getDate() - 1);
  if (date.toDateString() === y.toDateString()) return new Intl.DateTimeFormat("en-NG", { hour: "numeric", minute: "2-digit" }).format(date);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date);
}

/** The phone's Notifications screen: stock alerts, overdue debts and daily reminders kept on this device. */
export default function NotificationsPage() {
  const b = useBusiness();
  const router = useRouter();
  const all = useNotifications(b.userId);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [deleting, setDeleting] = useState<InAppNotification | null>(null);
  const [clearing, setClearing] = useState(false);
  const unread = all.filter((n) => !n.read).length;
  const shown = filter === "unread" ? all.filter((n) => !n.read) : all;

  const sections = useMemo(() => {
    const today = new Date().toDateString();
    const y = new Date();
    y.setDate(y.getDate() - 1);
    const groups: { title: string; items: InAppNotification[] }[] = [];
    for (const n of shown) {
      const d = new Date(n.createdAt).toDateString();
      const title = d === today ? "Today" : d === y.toDateString() ? "Yesterday" : "Earlier";
      const last = groups[groups.length - 1];
      if (last?.title === title) last.items.push(n);
      else groups.push({ title, items: [n] });
    }
    return groups;
  }, [shown]);

  const open = (n: InAppNotification) => {
    markAsRead(b.userId, n.id);
    if (n.href) router.push(n.href);
    else if (n.type === "debt_reminder") router.push("/app/debts");
    else if (n.type === "daily_summary") router.push("/app/balance?close=1");
    else if (n.type === "low_stock" || n.type === "mismatch") router.push("/app/stock");
  };

  return (
    <div className="max-w-[720px]">
      <BackHeader
        href="/app"
        title="Notifications"
        subtitle={unread > 0 ? `${unread} unread` : "All caught up"}
        actions={
          unread > 0 ? (
            <Button variant="tinted" size="sm" onClick={() => markAllAsRead(b.userId)}>
              Mark all read
            </Button>
          ) : undefined
        }
      />

      {all.length > 0 && (
        <div className="mb-6 max-w-[420px]">
          <Segmented
            label="Show"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: `All (${all.length})` },
              { value: "unread", label: `Unread (${unread})` },
            ]}
          />
        </div>
      )}

      {all.length === 0 ? (
        <div className="pt-6">
          <RecordsEmpty icon="bell-off" title="All caught up" text="Stock alerts, sync warnings and daily reminders will appear here." />
        </div>
      ) : filter === "unread" && unread === 0 ? (
        <div className="pt-6">
          <RecordsEmpty
            icon="check-circle"
            title="No unread notifications"
            text="You've seen everything recent."
            action={
              <Button size="sm" variant="secondary" onClick={() => setFilter("all")}>
                Show all
              </Button>
            }
          />
        </div>
      ) : (
        <>
          {sections.map((s) => (
            <section key={s.title} className="mb-6">
              <h2 className="text-[13px] font-semibold uppercase tracking-[0.6px] text-ra-stone mb-2 px-1">{s.title}</h2>
              <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
                {s.items.map((n) => (
                  <li key={n.id} className="group flex items-stretch border-b border-ra-line-soft last:border-0">
                    <button
                      type="button"
                      onClick={() => open(n)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setDeleting(n);
                      }}
                      aria-label={`${n.read ? "" : "Unread. "}${n.title}. ${n.body}. ${actionLabel(n)}`}
                      className="flex-1 min-w-0 flex items-center gap-3 px-3.5 py-3 text-left hover:bg-ra-wash"
                    >
                      <IconBox icon={TYPE_ICON[n.type] ?? "bell"} tint={TYPE_TINT[n.type] ?? "neutral"} />
                      <span className="flex-1 min-w-0">
                        <span className="flex items-baseline gap-2">
                          <span className={`flex-1 min-w-0 truncate text-[15px] ${n.read ? "" : "font-semibold"}`}>{n.title}</span>
                          <span className="text-[12px] text-ra-stone shrink-0">{timeLabel(n.createdAt)}</span>
                        </span>
                        <span className={`block text-[13.5px] leading-[19px] line-clamp-2 mt-0.5 ${n.read ? "text-ra-stone" : "text-ra-graphite"}`}>{n.body}</span>
                      </span>
                      <Icon name="chevron-right" size={16} className="text-ra-pebble" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(n)}
                      aria-label={`Delete "${n.title}"`}
                      className="w-11 shrink-0 inline-flex items-center justify-center text-ra-pebble hover:text-ra-red-text hover:bg-ra-wash sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                    >
                      <Icon name="trash-2" size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <ul className="rounded-[18px] bg-ra-card border border-ra-line overflow-hidden">
            <li>
              <button type="button" onClick={() => setClearing(true)} className="w-full flex items-center gap-3 px-3.5 py-3 text-left hover:bg-ra-wash text-ra-red-text">
                <span className="w-9 h-9 rounded-[11px] bg-ra-red-tint inline-flex items-center justify-center">
                  <Icon name="trash-2" size={18} />
                </span>
                <span className="text-[15px] font-medium">Clear all notifications</span>
              </button>
            </li>
          </ul>
          <SectionNote>Use the bin beside a notification, or right-click it, to delete it.</SectionNote>
        </>
      )}

      {deleting && (
        <Sheet title="Delete notification?" onClose={() => setDeleting(null)}>
          <p className="text-[15px] text-ra-graphite mb-5">&ldquo;{deleting.title}&rdquo; will be removed from your list.</p>
          <div className="flex gap-2.5">
            <Button variant="secondary" full onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              full
              onClick={() => {
                deleteNotification(b.userId, deleting.id);
                setDeleting(null);
              }}
            >
              Delete
            </Button>
          </div>
        </Sheet>
      )}
      {clearing && (
        <Sheet title="Clear all notifications?" onClose={() => setClearing(false)}>
          <p className="text-[15px] text-ra-graphite mb-5">Every notification will be removed from your list.</p>
          <div className="flex gap-2.5">
            <Button variant="secondary" full onClick={() => setClearing(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              full
              onClick={() => {
                clearAll(b.userId);
                setClearing(false);
              }}
            >
              Clear all
            </Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
