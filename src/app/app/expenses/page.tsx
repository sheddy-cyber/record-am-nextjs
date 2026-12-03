"use client";

import { useState } from "react";
import { useBusiness } from "@/components/app/Business";
import { Segmented } from "@/components/app/fields";
import { PageHeader } from "@/components/app/Page";
import { EmptyRow, ListCard, LoadError } from "@/components/app/records";
import Icon from "@/components/ra/Icon";
import { ButtonLink } from "@/components/ra/ui";
import { dayOf, naira } from "@/lib/format";
import { fetchExpenses, localDateString } from "@/lib/data/queries";
import { useLoader } from "@/lib/data/useLoader";
import { EXPENSE_CATEGORIES, PAYMENT_METHOD_LABEL } from "@/lib/shared/constants";

type Period = "today" | "week" | "month";
const categoryLabel = (v: string) => EXPENSE_CATEGORIES.find((c) => c.value === v)?.label ?? v;

function periodRange(p: Period) {
  const to = new Date();
  const from = new Date();
  if (p === "week") from.setDate(from.getDate() - 6);
  if (p === "month") from.setDate(1);
  return { from: localDateString(from), to: localDateString(to) };
}

export default function ExpensesPage() {
  const b = useBusiness();
  const [period, setPeriod] = useState<Period>("today");
  const list = useLoader(`expenses:${b.branch.id}:${period}`, () => {
    const { from, to } = periodRange(period);
    return fetchExpenses(b.business.id, b.branch.id, from, to);
  });
  const total = (list.data ?? []).reduce((s, e) => s + Number(e.amount), 0);

  return (
    <>
      <PageHeader
        title="Expenses"
        subtitle={list.data ? `${naira(total)} spent` : "Rent, transport, salaries and more."}
        actions={
          <ButtonLink href="/app/expenses/new" icon="plus">
            Record expense
          </ButtonLink>
        }
      />
      <div className="max-w-[420px] mb-5">
        <Segmented
          label="Period"
          value={period}
          onChange={setPeriod}
          options={[
            { value: "today", label: "Today" },
            { value: "week", label: "Last 7 days" },
            { value: "month", label: "This month" },
          ]}
        />
      </div>
      {list.error && <LoadError message="Couldn't load expenses." onRetry={list.reload} />}
      <ListCard title="Expenses" empty={list.data && list.data.length === 0 ? <EmptyRow text="No expenses in this period." /> : undefined}>
        {(list.data ?? []).map((e) => (
          <li key={e.id} className="flex items-center gap-3 px-4 py-3.5 border-b border-ra-line-soft last:border-0">
            <span className="w-10 h-10 rounded-[12px] bg-ra-amber-tint text-ra-amber-text inline-flex items-center justify-center shrink-0">
              <Icon name="minus-circle" size={20} />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-[15px] font-medium truncate">{e.description || categoryLabel(e.category)}</span>
              <span className="block text-[13px] text-ra-stone truncate">
                {categoryLabel(e.category)} · {PAYMENT_METHOD_LABEL[e.payment_method] ?? e.payment_method} · {dayOf(e.expense_date)}
              </span>
            </span>
            <span className="text-[15px] font-semibold ra-num">{naira(e.amount)}</span>
          </li>
        ))}
      </ListCard>
    </>
  );
}
