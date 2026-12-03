import { EmptyState, PageHeader } from "@/components/app/Page";

export default function SalesPage() {
  return (
    <>
      <PageHeader title="Sales" subtitle="Record a sale and see today's receipts." />
      <EmptyState icon="receipt" title="Sales are coming next" body="Recording sales, receipts and sales history will open here." />
    </>
  );
}
