// Copied from the Record Am phone app (lib/voice/engine) so voice on the web understands
// sentences exactly as the phone does. Keep the two in step.
// ============================================================
// RECORD AM - voice engine: what goes on the confirmation card
// One draft per record. Every figure says where it came from: said, taken
// from the product list, or worked out, so the card can label it.
// ============================================================

import type { PayMethod } from './command';

export type VoiceKind = 'sale' | 'add_stock' | 'new_debt' | 'debt_payment' | 'expense';
export type VoicePayMethod = PayMethod;
/** Where a figure on the card came from. */
export type Origin = 'said' | 'catalogue' | 'worked_out' | 'assumed';

export interface DraftPerson {
  id?: string;
  name: string;
  isNew: boolean;
}

export interface SaleLine {
  productId: string;
  name: string;
  quantity: number;
  unit: string;
  unitLabel: string;
  stockFactor: number;
  stockQty: number;
  unitPrice: number;
  priceFrom: Origin;
  /** The product list's price for one of this unit. */
  listPrice: number;
  lineTotal: number;
  available: number | null;
  isService: boolean;
}

/** A bank account or POS terminal the shop is paid into (set up in Settings). */
export interface EngineAccount {
  id: string;
  name: string;
  /** What it takes: transfers, POS payments, or both. */
  channel: 'transfer' | 'pos' | 'both';
}

/** The account a transfer or POS payment went into, as the forms record it. */
export type DraftAccount = EngineAccount;

export interface SaleDraft {
  kind: 'sale';
  lines: SaleLine[];
  customer: DraftPerson | null;
  paymentMethod: VoicePayMethod;
  paymentAssumed: boolean;
  /** Transfer or POS: the account paid into; a split: the account the transfer part went into. */
  account?: DraftAccount | null;
  subtotal: number;
  discount: number;
  total: number;
  amountPaid: number;
  amountOwed: number;
  paidFrom: Origin;
  owedFrom: Origin;
  cashAmount?: number;
  transferAmount?: number;
  dueDate?: string;
  date?: string;
  note?: string;
  /** Stop the save until fixed (shown in red). */
  issues: string[];
  /** Looks wrong: shown in amber, the user checks before saving. */
  warnings: string[];
  /** What was assumed or worked out. */
  notes: string[];
}

export interface StockLine {
  productId?: string;
  name: string;
  isNew: boolean;
  quantity: number;
  unit: string;
  unitCost: number;
  costFrom: Origin;
  sellingPrice: number;
  sellingFrom: Origin;
  /** The buying price changed and there is stock at the old price: the owner picks how to value it. */
  costChoiceNeeded: boolean;
  costStrategy?: 'weighted' | 'new' | 'old';
  lineCost: number;
}

export interface StockDraft {
  kind: 'add_stock';
  lines: StockLine[];
  supplier?: string;
  supplierId?: string;
  totalCost: number;
  amountPaid: number;
  amountOwed: number;
  paidFrom: Origin;
  date?: string;
  issues: string[];
  warnings: string[];
  notes: string[];
}

export interface DebtDraft {
  kind: 'new_debt';
  customer: DraftPerson;
  amount: number;
  dueDate?: string;
  note?: string;
  /** What they owed before this. */
  owedBefore: number;
  issues: string[];
  warnings: string[];
  notes: string[];
}

export interface PaymentAllocation {
  debtId: string;
  amount: number;
  balanceBefore: number;
}

export interface PaymentDraft {
  kind: 'debt_payment';
  customer: DraftPerson;
  amount: number;
  amountFrom: Origin;
  paymentMethod: VoicePayMethod;
  paymentAssumed: boolean;
  /** Transfer or POS: the account paid into; a split: the account the transfer part went into. */
  account?: DraftAccount | null;
  cashAmount?: number;
  transferAmount?: number;
  totalOwed: number;
  /** The customer's open debts, oldest first (what an edited amount is spread over). */
  openDebts: { debtId: string; balance: number }[];
  allocations: PaymentAllocation[];
  issues: string[];
  warnings: string[];
  notes: string[];
}

export interface ExpenseDraft {
  kind: 'expense';
  amount: number;
  category: string;
  description: string;
  paymentMethod: VoicePayMethod;
  paymentAssumed: boolean;
  date?: string;
  issues: string[];
  warnings: string[];
  notes: string[];
}

export type VoiceDraft = SaleDraft | StockDraft | DebtDraft | PaymentDraft | ExpenseDraft;

/** What an answer fills: a field of one command (and item). */
export interface Slot {
  field:
    | 'action'
    | 'items'
    | 'product'
    | 'quantity'
    | 'unit'
    | 'price'
    | 'price_basis'
    | 'cost'
    | 'selling_price'
    | 'total'
    | 'discount'
    | 'paid'
    | 'owed'
    | 'split'
    | 'person'
    | 'supplier'
    | 'amount'
    | 'description'
    | 'date'
    | 'due_date'
    | 'which_number';
  cmd: number;
  item?: number;
}

export interface VoiceQuestionOption {
  label: string;
  /** Applied to the slot when picked: a product or customer id, 'new', a number, or a word. */
  value: string;
}

export interface VoiceQuestion {
  text: string;
  slot: Slot;
  options?: VoiceQuestionOption[];
}
