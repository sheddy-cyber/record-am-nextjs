// Copied from the Record Am phone app (constants/index.ts) so both apps offer
// the same choices and store the same values. Keep the two in step.
import type { PaymentMethod } from "./types";

export const CURRENCY_SYMBOL = "₦";

export const EXPENSE_CATEGORIES = [
  { value: "rent", label: "Rent / Shop Rent" },
  { value: "electricity", label: "Electricity / NEPA Bill" },
  { value: "transport", label: "Transport / Logistics" },
  { value: "salary", label: "Staff Salary" },
  { value: "supplies", label: "Office Supplies" },
  { value: "maintenance", label: "Maintenance / Repairs" },
  { value: "marketing", label: "Marketing / Advertising" },
  { value: "internet", label: "Internet / Data" },
  { value: "water", label: "Water Bill" },
  { value: "security", label: "Security" },
  { value: "damage", label: "Damaged Goods / Loss" },
  { value: "other", label: "Other Expense" },
];

export const PRODUCT_UNITS = [
  { value: "piece", label: "Piece / Item" },
  { value: "page", label: "Page" },
  { value: "dozen", label: "Dozen (12)" },
  { value: "carton", label: "Carton" },
  { value: "pack", label: "Pack" },
  { value: "bag", label: "Bag" },
  { value: "kg", label: "Kilogram (kg)" },
  { value: "g", label: "Gram (g)" },
  { value: "litre", label: "Litre (L)" },
  { value: "ml", label: "Millilitre (ml)" },
  { value: "bottle", label: "Bottle" },
  { value: "tin", label: "Tin / Can" },
  { value: "roll", label: "Roll" },
  { value: "yard", label: "Yard" },
  { value: "metre", label: "Metre (m)" },
  { value: "hour", label: "Hour (Services)" },
  { value: "session", label: "Session (Services)" },
];

/** The sale screen's choices (components/sales/SaleCheckoutCard.tsx). */
export const SALE_PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "transfer", label: "Transfer" },
  { value: "pos", label: "POS" },
  { value: "mobile_money", label: "Mobile money" },
  { value: "mixed", label: "Split" },
];

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  cash: "Cash",
  transfer: "Transfer",
  pos: "POS",
  mobile_money: "Mobile money",
  mixed: "Split",
  other: "Other",
};
