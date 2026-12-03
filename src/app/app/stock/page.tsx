import { EmptyState, PageHeader } from "@/components/app/Page";

export default function StockPage() {
  return (
    <>
      <PageHeader title="Stock" subtitle="Your products, quantities and restocks." />
      <EmptyState icon="box" title="Stock is coming next" body="Your product list, adding stock and stock history will open here." />
    </>
  );
}
