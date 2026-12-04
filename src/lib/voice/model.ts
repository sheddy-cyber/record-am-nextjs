// Copied from the Record Am phone app so voice on the web checks a reading exactly as the phone does. Keep the two in step. (types from supabase/functions/voice-agent/core.ts)
export const EXPENSE_CATEGORY_VALUES = [
  'rent',
  'electricity',
  'transport',
  'salary',
  'supplies',
  'maintenance',
  'marketing',
  'internet',
  'water',
  'security',
  'damage',
  'other',
] as const;

export const ACTION_KINDS = ['sale', 'add_stock', 'new_debt', 'debt_payment', 'expense'] as const;
export const PAYMENT_VALUES = ['cash', 'transfer', 'pos', 'mixed', 'credit'] as const;
export const PRICE_BASIS = ['each', 'line_total'] as const;
export const MISSING_FIELDS = ['quantity', 'price', 'amount', 'person', 'product', 'unit', 'date', 'due_date', 'kind', 'which_number', 'other'] as const;

export type ActionKind = (typeof ACTION_KINDS)[number];

export interface ModelItem {
  spoken_name: string;
  product_id: string | null;
  quantity: number | null;
  quantity_words: string | null;
  unit: string | null;
  price: number | null;
  price_words: string | null;
  price_basis: 'each' | 'line_total' | null;
  selling_price: number | null;
  selling_price_words: string | null;
}

export interface ModelAction {
  kind: ActionKind;
  items: ModelItem[];
  person: string | null;
  person_id: string | null;
  supplier: string | null;
  amount: number | null;
  amount_words: string | null;
  payment_method: 'cash' | 'transfer' | 'pos' | 'mixed' | 'credit' | null;
  amount_paid: number | null;
  amount_paid_words: string | null;
  cash_part: number | null;
  cash_part_words: string | null;
  transfer_part: number | null;
  transfer_part_words: string | null;
  discount: number | null;
  discount_words: string | null;
  discount_percent: number | null;
  date: string | null;
  date_words: string | null;
  due_date: string | null;
  due_date_words: string | null;
  category: (typeof EXPENSE_CATEGORY_VALUES)[number] | null;
  description: string | null;
}

export interface ModelResult {
  outcome: 'actions' | 'ask' | 'unsupported';
  actions: ModelAction[];
  question: string | null;
  missing: string | null;
  unsupported_reason: string | null;
  suggestion: string | null;
}

// ─── Strict output schema ───────────────────────────────────────────────────
export interface CatalogProduct {
  id: string;
  name: string;
  unit: string;
  price: number;
}
export interface CatalogCustomer {
  id: string;
  name: string;
  owes?: number;
}
export interface VoiceTurn {
  transcript: string;
  result: ModelResult | null;
}

