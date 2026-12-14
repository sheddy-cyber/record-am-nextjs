"use client";

import { useMemo, useState } from "react";
import Icon from "@/components/ra/Icon";
import { Button } from "@/components/ra/ui";
import { generateInventoryStockHTML, printHtml } from "@/lib/client/printStock";
import { branchStock } from "@/lib/data/queries";
import { useBusiness } from "./Business";
import Sheet from "./Sheet";
import { showToast } from "./Toast";

type Kind = "all" | "low_and_out";

/** The phone's "Print Stock Sheet": every item, or only low and out, on A4 for a stock count. */
export default function PrintStockSheet({ initial, onClose }: { initial: Kind; onClose: () => void }) {
  const b = useBusiness();
  const [kind, setKind] = useState<Kind>(initial);
  const stats = useMemo(() => {
    const physical = b.products.filter((p) => !p.is_service);
    let low = 0;
    let out = 0;
    for (const p of physical) {
      const st = branchStock(p, b.branch.id);
      if (st <= 0) out++;
      else if (st <= Number(p.reorder_level ?? 0)) low++;
    }
    return { physical, low, out };
  }, [b.products, b.branch.id]);

  const html = () => {
    const target = kind === "all" ? stats.physical : stats.physical.filter((p) => branchStock(p, b.branch.id) <= Number(p.reorder_level ?? 0));
    if (target.length === 0) {
      showToast("No Items Found", kind === "all" ? "There are no physical products in inventory to print." : "There are currently no low stock or out of stock items to print.", "info");
      return null;
    }
    return generateInventoryStockHTML({
      business: { name: b.business.name, address: b.business.address, phone: b.business.phone },
      branch: { name: b.branch.name },
      filterType: kind,
      items: [...target]
        .sort((x, y) => x.name.localeCompare(y.name))
        .map((p) => ({ name: p.name, quantity: branchStock(p, b.branch.id), unit: p.unit || "units", reorderLevel: Number(p.reorder_level ?? 0), category: p.category?.name })),
      totalProducts: stats.physical.length,
      lowStockCount: stats.low,
      outOfStockCount: stats.out,
    });
  };

  const option = (value: Kind, title: string, detail: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={kind === value}
      onClick={() => setKind(value)}
      className={`w-full flex items-center gap-3 p-3 rounded-[14px] border text-left mb-2 ${kind === value ? "border-ra-ink bg-ra-wash" : "border-ra-line hover:bg-ra-wash"}`}
    >
      <span className={`w-5 h-5 rounded-full border-2 inline-flex items-center justify-center ${kind === value ? "border-ra-ink" : "border-ra-line-strong"}`}>
        {kind === value && <span className="w-2.5 h-2.5 rounded-full bg-ra-ink" />}
      </span>
      <span className="flex-1">
        <span className="block text-[14px] font-medium">{title}</span>
        <span className="block text-[12px] text-ra-stone">{detail}</span>
      </span>
    </button>
  );

  return (
    <Sheet title="Print Stock Sheet" onClose={onClose}>
      <p className="text-[14px] text-ra-graphite -mt-3 mb-4">Double-column A4 tabular list</p>
      <p className="text-[13px] font-medium text-ra-graphite mb-2">Select which items to include:</p>
      <div role="radiogroup" aria-label="Items to include">
        {option("all", "All Stock Items", `Full inventory catalog (${stats.physical.length} items)`)}
        {option("low_and_out", "Low & Out of Stock Items", `Only depleted and low items (${stats.low + stats.out} items)`)}
      </div>
      <p className="flex items-start gap-2 rounded-[12px] bg-ra-paper-deep p-3 text-[12px] text-ra-graphite mt-2 mb-5">
        <Icon name="file-text" size={14} className="mt-px text-ra-stone" />
        Runs in double columns on A4 paper (~75 items per page) for quick physical stock taking. To keep a PDF, choose &ldquo;Save as PDF&rdquo; in the print window.
      </p>
      <div className="flex flex-col gap-2">
        <Button
          variant="accent"
          icon="printer"
          full
          onClick={() => {
            const page = html();
            if (page) {
              printHtml(page);
              onClose();
            }
          }}
        >
          Print Stock Sheet
        </Button>
        <Button
          variant="secondary"
          icon="share-2"
          full
          onClick={() => {
            // Browsers make PDFs from the print window ("Save as PDF").
            const page = html();
            if (page) {
              printHtml(page);
              onClose();
            }
          }}
        >
          Share as PDF
        </Button>
      </div>
    </Sheet>
  );
}
