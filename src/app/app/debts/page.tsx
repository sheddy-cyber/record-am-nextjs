import { EmptyState, PageHeader } from "@/components/app/Page";

export default function DebtsPage() {
  return (
    <>
      <PageHeader title="Debts" subtitle="Who owes you, and what's been paid back." />
      <EmptyState icon="credit-card" title="Debts are coming next" body="Customer balances, repayments and reminders will open here." />
    </>
  );
}
