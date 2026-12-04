// Copied from the Record Am phone app so voice on the web checks a reading exactly as the phone does. Keep the two in step.
// ============================================================
// RECORD AM - voice drafts
// What a spoken command becomes after checking: one draft per record, shown
// on an editable card and saved only when the user approves it.
// ============================================================

export type VoiceKind = 'sale' | 'add_stock' | 'new_debt' | 'debt_payment' | 'expense';
export type VoicePayMethod = 'cash' | 'transfer' | 'pos' | 'mixed';

/** Facts about a product the interpreter needs (built from the app's catalogue). */
export interface VoiceProduct {
  id: string;
  name: string;
  unit: string;
  sellingPrice: number;
  costPrice: number;
  isService: boolean;
  /** Quantity in stock at the current branch, in the product's own unit. */
  stock: number | null;
}

export interface VoiceCustomer {
  id: string;
  name: string;
  phone?: string;
}

export interface VoiceOpenDebt {
  id: string;
  customerId?: string;
  customerName: string;
  balance: number;
  createdAt: string;
}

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
  priceFrom: 'said' | 'catalogue';
  lineTotal: number;
  available: number | null;
  isService: boolean;
}

export interface SaleDraft {
  kind: 'sale';
  lines: SaleLine[];
  customer: DraftPerson | null;
  paymentMethod: VoicePayMethod;
  paymentAssumed: boolean;
  subtotal: number;
  discount: number;
  total: number;
  amountPaid: number;
  amountOwed: number;
  cashAmount?: number;
  transferAmount?: number;
  dueDate?: string;
  date?: string;
  issues: string[];
  notes: string[];
}

export interface StockLine {
  productId?: string;
  name: string;
  isNew: boolean;
  quantity: number;
  unit: string;
  unitCost: number;
  costFrom: 'said' | 'catalogue';
  sellingPrice: number;
  sellingFrom: 'said' | 'catalogue';
  /** The buying price changed and there is stock at the old price: the owner picks how to value it. */
  costChoiceNeeded: boolean;
  costStrategy?: 'weighted' | 'new' | 'old';
}

export interface StockDraft {
  kind: 'add_stock';
  lines: StockLine[];
  supplier?: string;
  date?: string;
  issues: string[];
  notes: string[];
}

export interface DebtDraft {
  kind: 'new_debt';
  customer: DraftPerson;
  amount: number;
  dueDate?: string;
  note?: string;
  issues: string[];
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
  paymentMethod: VoicePayMethod;
  paymentAssumed: boolean;
  totalOwed: number;
  /** The customer's open debts, oldest first (what an edited amount is spread over). */
  openDebts: { debtId: string; balance: number }[];
  allocations: PaymentAllocation[];
  issues: string[];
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
  notes: string[];
}

export type VoiceDraft = SaleDraft | StockDraft | DebtDraft | PaymentDraft | ExpenseDraft;

export interface VoiceQuestionOption {
  label: string;
  /** Override key and value applied when the option is picked (see interpret overrides). */
  key: string;
  value: string;
}

export interface VoiceQuestion {
  text: string;
  field: string;
  source: 'model' | 'check';
  options?: VoiceQuestionOption[];
}

export interface Interpretation {
  status: 'ready' | 'ask' | 'unsupported';
  drafts: VoiceDraft[];
  question?: VoiceQuestion;
  message?: string;
  suggestion?: string;
}

export type VoiceStage = 'idle' | 'listening' | 'processing' | 'question' | 'review' | 'saving' | 'saved' | 'error';
