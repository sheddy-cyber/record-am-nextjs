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
  { value: "mixed", label: "Split" },
];

/** Names for every method a record can carry, including mobile money, which is no longer offered. */
export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  cash: "Cash",
  transfer: "Transfer",
  pos: "POS",
  mobile_money: "Mobile money",
  mixed: "Split",
  other: "Other",
};

/** Business types, as the phone's settings list them (constants BUSINESS_TYPES). */
export const BUSINESS_TYPES: { value: string; label: string }[] = [
  { value: "provisions", label: "Provisions / Supermarket" },
  { value: "pharmacy", label: "Pharmacy / Chemist" },
  { value: "cyber_cafe", label: "Cyber Cafe / ICT Services" },
  { value: "salon", label: "Salon / Barber Shop" },
  { value: "fashion", label: "Fashion / Clothing" },
  { value: "electronics", label: "Electronics / Gadgets" },
  { value: "food", label: "Food / Restaurant" },
  { value: "hardware", label: "Hardware / Building" },
  { value: "cosmetics", label: "Cosmetics / Beauty" },
  { value: "stationery", label: "Stationery / Books" },
  { value: "other", label: "Other Business" },
];

/** What each staff role may do, as the phone's team member screen explains it. */
export const ROLE_OPTIONS: { role: "manager" | "cashier" | "auditor"; title: string; badge: string; summary: string; permissions: { text: string; allowed: boolean }[] }[] = [
  {
    role: "manager",
    title: "Manager",
    badge: "Full access",
    summary: "Runs the shop day to day: sales, stock, expenses and reports.",
    permissions: [
      { text: "Record sales, log expenses and restock inventory", allowed: true },
      { text: "View profit, product margins and stock history", allowed: true },
      { text: "Delete the business or remove the business owner", allowed: false },
    ],
  },
  {
    role: "cashier",
    title: "Cashier",
    badge: "Front desk",
    summary: "Serves customers: records sales, takes payments, logs small expenses.",
    permissions: [
      { text: "Record sales, collect payments and issue receipts", allowed: true },
      { text: "Log business expenses", allowed: true },
      { text: "View cost prices or business profit", allowed: false },
    ],
  },
  {
    role: "auditor",
    title: "Auditor",
    badge: "Read only",
    summary: "Can see everything to check the books, but cannot change anything.",
    permissions: [
      { text: "Review sales, receipts, debts and expenses", allowed: true },
      { text: "Print reports and check stock history", allowed: true },
      { text: "Create, change or delete any records or stock", allowed: false },
    ],
  },
];

export const ROLE_LABEL: Record<string, string> = { owner: "Owner", manager: "Manager", cashier: "Cashier", auditor: "Auditor" };
