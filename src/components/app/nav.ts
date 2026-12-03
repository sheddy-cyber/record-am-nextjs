import type { IconName } from "@/components/ra/Icon";

export type NavItem = { href: string; label: string; icon: IconName; activeIcon: IconName };

/** Desktop sidebar: everything an owner uses daily. */
export const SIDEBAR: NavItem[] = [
  { href: "/app", label: "Home", icon: "home", activeIcon: "home-fill" },
  { href: "/app/sales", label: "Sales", icon: "receipt", activeIcon: "receipt-fill" },
  { href: "/app/stock", label: "Stock", icon: "box", activeIcon: "box-fill" },
  { href: "/app/debts", label: "Debts", icon: "credit-card", activeIcon: "credit-card-fill" },
  { href: "/app/expenses", label: "Expenses", icon: "minus-circle", activeIcon: "minus-circle-fill" },
  { href: "/app/more", label: "More", icon: "grid", activeIcon: "grid-fill" },
];

/** Phone tab bar: the same four tabs as the phone app. */
export const TABS: NavItem[] = [
  { href: "/app", label: "Home", icon: "home", activeIcon: "home-fill" },
  { href: "/app/stock", label: "Stock", icon: "box", activeIcon: "box-fill" },
  { href: "/app/sales", label: "Sales", icon: "receipt", activeIcon: "receipt-fill" },
  { href: "/app/more", label: "More", icon: "grid", activeIcon: "grid-fill" },
];

export const isActive = (pathname: string, href: string) =>
  href === "/app" ? pathname === "/app" : pathname === href || pathname.startsWith(`${href}/`);

/** Debts and Expenses live under More on phones, as in the app. */
export const moreOwns = (pathname: string) => ["/app/more", "/app/debts", "/app/expenses"].some((h) => isActive(pathname, h));
