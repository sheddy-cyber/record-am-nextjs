// The phone's expense category look (app/(app)/record-expense.tsx): each
// category has an icon and a tint pair, so lists read the same on both apps.
import type { IconName } from "@/components/ra/Icon";
import type { Tint } from "./summary";
import { EXPENSE_CATEGORIES } from "@/lib/shared/constants";

export type CategoryMeta = { label: string; icon: IconName; tint: Tint };

const META: Record<string, CategoryMeta> = {
  rent: { label: "Rent", icon: "home", tint: "plum" },
  electricity: { label: "Electricity", icon: "zap", tint: "amber" },
  transport: { label: "Transport", icon: "truck", tint: "blue" },
  salary: { label: "Salary", icon: "users", tint: "green" },
  supplies: { label: "Supplies", icon: "package", tint: "brand" },
  maintenance: { label: "Maintenance", icon: "tool", tint: "neutral" },
  marketing: { label: "Marketing", icon: "volume-2", tint: "plum" },
  internet: { label: "Internet", icon: "wifi", tint: "blue" },
  water: { label: "Water", icon: "droplet", tint: "blue" },
  security: { label: "Security", icon: "shield", tint: "neutral" },
  damage: { label: "Damaged goods", icon: "x-octagon", tint: "red" },
  other: { label: "Other", icon: "tag", tint: "neutral" },
};

export function expenseCategoryMeta(category: string): CategoryMeta {
  const key = (category || "").toLowerCase();
  return META[key] ?? { label: category ? category.charAt(0).toUpperCase() + category.slice(1) : "Expense", icon: "tag", tint: "neutral" };
}

/** The phone's longer payment method names (constants PAYMENT_METHODS). */
export const EXPENSE_PAYMENT_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "transfer", label: "Bank Transfer" },
  { value: "pos", label: "POS / Card" },
  { value: "mixed", label: "Mixed Payment" },
] as const;

/** The name of a record's payment method, including ones no longer offered (mobile money). */
export function expensePaymentLabel(method: string | null | undefined): string {
  if (!method) return "";
  return EXPENSE_PAYMENT_METHODS.find((m) => m.value === method)?.label ?? (method === "mobile_money" ? "Mobile Money" : method === "other" ? "Other" : method);
}

export const EXPENSE_CATEGORY_CHOICES = EXPENSE_CATEGORIES;
