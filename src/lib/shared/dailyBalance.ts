/* eslint-disable @typescript-eslint/no-explicit-any -- kept as written in the phone app */
// Copied from the phone app (lib/dailyBalance.ts): the day's figures, worked
// out the same way so the web and the phone always agree. Keep in step.
import { getPaymentBreakdown, isDebtSettlementSale, readBankPaymentNote } from "./records";
import type { CustomerDebt, DailySummary, Expense } from "./types";

const createLocalId = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();

export interface BalanceEntry {
  id: string;
  description: string;
  amount: number;
  type: 'sale' | 'expense' | 'debt_repayment';
  time: string;
  payment_method: string;
  cash_amount?: number;
  transfer_amount?: number;
  discount_amount?: number;
  bank_name?: string;
  payment_account_id?: string;
}

export interface DigitalInflowItem {
  channel: 'transfer' | 'pos';
  bankName: string;
  total: number;
  count: number;
}

export interface DigitalInflowsSummary {
  totalTransfer: number;
  totalPos: number;
  totalDigital: number;
  byBank: DigitalInflowItem[];
  byPos: DigitalInflowItem[];
}

export interface DailyBalanceSnapshot {
  summary: DailySummary;
  entries: BalanceEntry[];
  digitalInflows: DigitalInflowsSummary;
}

function resolveSaleDiscount(sale: any, allSaleItems?: any[]): number {
  const directDiscount = Number(sale?.discount_amount || 0);
  if (directDiscount > 0) return directDiscount;

  const subtotal = Number(sale?.subtotal || 0);
  const totalAmount = Number(sale?.total_amount || 0);
  if (subtotal > totalAmount && totalAmount > 0) {
    const diff = subtotal - totalAmount;
    if (diff > 0) return diff;
  }

  if (Array.isArray(sale?.items) && sale.items.length > 0) {
    const itemsDiscount = sale.items.reduce(
      (sum: number, item: any) => sum + Number(item?.discount_amount || 0),
      0
    );
    if (itemsDiscount > 0) return itemsDiscount;
  }

  if (Array.isArray(allSaleItems) && allSaleItems.length > 0) {
    const matchingItems = allSaleItems.filter((item: any) => item?.sale_id === sale?.id);
    const itemsDiscount = matchingItems.reduce(
      (sum: number, item: any) => sum + Number(item?.discount_amount || 0),
      0
    );
    if (itemsDiscount > 0) return itemsDiscount;
  }

  return 0;
}

export function buildSnapshotFromRows(params: {
  businessId: string;
  branchId: string;
  targetDate: string;
  sales: any[];
  expenses: Expense[];
  repayments: any[];
  saleItems: any[];
  existingSummary: DailySummary | null;
  debts?: CustomerDebt[];
  products?: any[];
}): DailyBalanceSnapshot {
  const { businessId, branchId, targetDate, existingSummary } = params;
  const debtMap = new Map((params.debts ?? []).map((debt) => [debt.id, debt]));
  const revenueSales = params.sales.filter((sale: any) => !isDebtSettlementSale(sale.notes));
  const branchRepayments = params.repayments.filter((repayment: any) => {
    const debt = Array.isArray(repayment.debt) ? repayment.debt[0] : repayment.debt;
    const cachedDebt = debtMap.get(repayment.debt_id);
    return (
      (debt?.business_id === businessId && debt?.branch_id === branchId) ||
      (cachedDebt?.business_id === businessId && cachedDebt?.branch_id === branchId)
    );
  });

  const entries: BalanceEntry[] = [
    ...revenueSales.map((sale: any) => {
      const breakdown = getPaymentBreakdown(sale);
      const bankName = sale.bank_name || readBankPaymentNote(sale.notes).bankName;
      const amountPaid = Number(sale.amount_paid ?? sale.total_amount ?? 0);
      return {
        id: sale.id,
        description: sale.customer?.name ? `Sale to ${sale.customer.name}` : 'Walk-in Sale',
        amount: amountPaid,
        type: 'sale' as const,
        time: sale.created_at,
        payment_method: sale.payment_method,
        cash_amount: sale.payment_method === 'mixed' ? breakdown.cash : undefined,
        transfer_amount: sale.payment_method === 'mixed' ? breakdown.transfer : undefined,
        discount_amount: resolveSaleDiscount(sale, params.saleItems),
        bank_name: bankName,
        payment_account_id: sale.payment_account_id,
      };
    }),
    ...params.expenses.map((expense) => ({
      id: expense.id,
      description: expense.description,
      amount: -Number(expense.amount || 0),
      type: 'expense' as const,
      time: expense.created_at,
      payment_method: expense.payment_method,
    })),
    ...branchRepayments.map((repayment: any) => {
      const debt = Array.isArray(repayment.debt) ? repayment.debt[0] : repayment.debt;
      const cachedDebt = debtMap.get(repayment.debt_id);
      const breakdown = getPaymentBreakdown(repayment);
      const bankName = repayment.bank_name || readBankPaymentNote(repayment.notes).bankName;
      const repAmount = Number(repayment.amount || 0);
      return {
        id: repayment.id,
        description: `Debt payment from ${debt?.customer_name ?? cachedDebt?.customer_name ?? 'Customer'}`,
        amount: repAmount,
        type: 'debt_repayment' as const,
        time: repayment.created_at,
        payment_method: repayment.payment_method,
        cash_amount: repayment.payment_method === 'mixed' ? breakdown.cash : undefined,
        transfer_amount: repayment.payment_method === 'mixed' ? breakdown.transfer : undefined,
        bank_name: bankName,
        payment_account_id: repayment.payment_account_id,
      };
    }),
  ].sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());

  const totalSales = revenueSales.reduce((sum: number, sale: any) => sum + Number(sale.amount_paid ?? sale.total_amount ?? 0), 0);
  const totalDiscounts = revenueSales.reduce((sum: number, sale: any) => sum + resolveSaleDiscount(sale, params.saleItems), 0);
  const totalCashSales = revenueSales.reduce((sum: number, sale: any) => {
    const breakdown = getPaymentBreakdown(sale);
    return sum + Number(breakdown.cash || 0);
  }, 0);
  const totalExpenses = params.expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  const totalRepayments = branchRepayments.reduce((sum: number, repayment: any) => sum + Number(repayment.amount || 0), 0);
  const totalCashRepayments = branchRepayments.reduce((sum: number, repayment: any) => {
    const breakdown = getPaymentBreakdown(repayment);
    return sum + Number(breakdown.cash || 0);
  }, 0);
  const saleIds = new Set(revenueSales.map((sale: any) => sale.id));
  const productCostMap = new Map((params.products ?? []).map((p: any) => [p.id, Number(p.cost_price ?? 0)]));
  const totalCOGS = params.saleItems
    .filter((item: any) => saleIds.has(item.sale_id))
    .reduce((sum: number, item: any) => {
      const productCost = productCostMap.get(item.product_id);
      const rawCost = Number(item.cost_price ?? 0);
      const effectiveCost = (productCost !== undefined && productCost > 0)
        ? productCost
        : rawCost;
      return sum + effectiveCost * item.quantity;
    }, 0);
  const grossProfit = (totalSales + totalRepayments) - totalCOGS;
  const netProfit = grossProfit - totalExpenses;
  const cashExpenses = params.expenses
    .filter((expense) => expense.payment_method === 'cash')
    .reduce((sum, expense) => sum + expense.amount, 0);
  const expectedCash = totalCashSales + totalCashRepayments - cashExpenses;
  const actualCash = existingSummary?.cash_in_hand_actual;
  const timestamp = nowIso();

  const summary: DailySummary = existingSummary
    ? {
        ...existingSummary,
        total_sales: totalSales,
        total_expenses: totalExpenses,
        total_purchases: existingSummary.total_purchases ?? 0,
        total_discounts: totalDiscounts > 0 ? totalDiscounts : (existingSummary.total_discounts ?? 0),
        gross_profit: grossProfit,
        net_profit: netProfit,
        cash_in_hand_expected: expectedCash,
        discrepancy: actualCash == null ? 0 : actualCash - expectedCash,
      }
    : {
        id: createLocalId(),
        business_id: businessId,
        branch_id: branchId,
        summary_date: targetDate,
        total_sales: totalSales,
        total_expenses: totalExpenses,
        total_purchases: 0,
        total_discounts: totalDiscounts,
        gross_profit: grossProfit,
        net_profit: netProfit,
        cash_in_hand_expected: expectedCash,
        cash_in_hand_actual: undefined,
        discrepancy: 0,
        notes: '',
        closed_by: undefined,
        is_closed: false,
        created_at: timestamp,
        updated_at: timestamp,
      };

  const bankMap = new Map<string, { total: number; count: number }>();
  const posMap = new Map<string, { total: number; count: number }>();

  const recordInflow = (channel: 'transfer' | 'pos', rawBankName: string | undefined, amount: number) => {
    if (amount <= 0) return;
    const map = channel === 'transfer' ? bankMap : posMap;
    const name = rawBankName?.trim() || (channel === 'transfer' ? 'Unspecified Bank' : 'Unspecified POS');
    const existing = map.get(name) || { total: 0, count: 0 };
    map.set(name, { total: existing.total + amount, count: existing.count + 1 });
  };

  for (const sale of revenueSales) {
    const breakdown = getPaymentBreakdown(sale);
    const saleBank = sale.bank_name || readBankPaymentNote(sale.notes).bankName;
    const method = (sale.payment_method || '').toLowerCase();
    const amountPaid = Number(sale.amount_paid ?? sale.total_amount ?? 0);

    if (method === 'transfer') {
      recordInflow('transfer', saleBank, amountPaid);
    } else if (method === 'pos') {
      recordInflow('pos', saleBank, amountPaid);
    } else if (method === 'mixed') {
      if (breakdown.transfer > 0) {
        recordInflow('transfer', saleBank, breakdown.transfer);
      }
    } else if (method === 'mobile_money') {
      recordInflow('transfer', saleBank || 'Mobile Money', amountPaid);
    }
  }

  for (const repayment of branchRepayments) {
    const breakdown = getPaymentBreakdown(repayment);
    const repBank = repayment.bank_name || readBankPaymentNote(repayment.notes).bankName;
    const method = (repayment.payment_method || '').toLowerCase();
    const repAmount = Number(repayment.amount || 0);

    if (method === 'transfer') {
      recordInflow('transfer', repBank, repAmount);
    } else if (method === 'pos') {
      recordInflow('pos', repBank, repAmount);
    } else if (method === 'mixed') {
      if (breakdown.transfer > 0) {
        recordInflow('transfer', repBank, breakdown.transfer);
      }
    } else if (method === 'mobile_money') {
      recordInflow('transfer', repBank || 'Mobile Money', repAmount);
    }
  }

  const byBank: DigitalInflowItem[] = Array.from(bankMap.entries())
    .map(([bankName, val]) => ({
      channel: 'transfer' as const,
      bankName,
      total: Number(val.total.toFixed(2)),
      count: val.count,
    }))
    .sort((a, b) => b.total - a.total);

  const byPos: DigitalInflowItem[] = Array.from(posMap.entries())
    .map(([bankName, val]) => ({
      channel: 'pos' as const,
      bankName,
      total: Number(val.total.toFixed(2)),
      count: val.count,
    }))
    .sort((a, b) => b.total - a.total);

  const totalTransfer = Number(byBank.reduce((sum, item) => sum + item.total, 0).toFixed(2));
  const totalPos = Number(byPos.reduce((sum, item) => sum + item.total, 0).toFixed(2));

  const digitalInflows: DigitalInflowsSummary = {
    totalTransfer,
    totalPos,
    totalDigital: Number((totalTransfer + totalPos).toFixed(2)),
    byBank,
    byPos,
  };

  return { summary, entries, digitalInflows };
}
