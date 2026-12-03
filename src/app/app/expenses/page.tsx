import { EmptyState, PageHeader } from "@/components/app/Page";

export default function ExpensesPage() {
  return (
    <>
      <PageHeader title="Expenses" subtitle="Rent, transport, salaries and more." />
      <EmptyState icon="minus-circle" title="Expenses are coming next" body="Recording and reviewing your business expenses will open here." />
    </>
  );
}
