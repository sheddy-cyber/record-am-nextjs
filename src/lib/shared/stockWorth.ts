// Copied from the phone app (lib/stockWorth.ts). Keep in step.
// ============================================================
// RECORD AM - what the stock on hand is worth
// At selling price (what it brings in when sold) and at cost price (what it
// cost the business). No runtime imports: unit-tested from Node.
// ============================================================

interface WorthProduct {
  id: string;
  is_service?: boolean;
  selling_price: number;
  cost_price: number;
  inventory?: { branch_id: string; quantity: number }[];
}

interface WorthMovement {
  product_id: string;
  type: string;
  quantity: number;
}

export interface StockWorth {
  /** Units on hand across all products. */
  items: number;
  /** Stock valued at selling prices. */
  sellingValue: number;
  /** Stock valued at cost prices. */
  costValue: number;
  /** Products in stock with no cost price: the cost value leaves them out. */
  missingCost: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Stock at the branch, optionally as it stood at an earlier moment: pass the
 * stock movements made since then and they are undone.
 */
export function stockWorth(products: WorthProduct[], branchId: string, movementsSince: WorthMovement[] = []): StockWorth {
  let items = 0;
  let sellingValue = 0;
  let costValue = 0;
  let missingCost = 0;
  for (const product of products) {
    if (product.is_service) continue;
    let qty = Number(product.inventory?.find((inv) => inv.branch_id === branchId)?.quantity ?? 0);
    for (const m of movementsSince) {
      if (m.product_id !== product.id) continue;
      if (m.type === 'stock_in') qty -= Number(m.quantity);
      else if (m.type === 'stock_out' || m.type === 'damage' || m.type === 'wastage') qty += Number(m.quantity);
    }
    if (qty <= 0) continue;
    const cost = Number(product.cost_price ?? 0);
    items += qty;
    sellingValue += qty * Number(product.selling_price ?? 0);
    costValue += qty * cost;
    if (!(cost > 0)) missingCost += 1;
  }
  return { items: round2(items), sellingValue: round2(sellingValue), costValue: round2(costValue), missingCost };
}
