import type { IconName } from "@/components/ra/Icon";

export type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  activeIcon: IconName;
  /** Only for roles that see costs. */
  costs?: boolean;
  /** Other screens that belong to this item. */
  also?: string[];
  /** Only for the owner. */
  owner?: boolean;
  /** Only for owners and managers. */
  manager?: boolean;
  /** A live count shown beside it. */
  badge?: "stock" | "debts" | "requests";
};

export type NavGroup = { label?: string; items: NavItem[] };

/** Desktop sidebar: the day's work first, then reports, people and the business itself. */
export const SIDEBAR_GROUPS: NavGroup[] = [
  {
    items: [
      { href: "/app", label: "Home", icon: "home", activeIcon: "home-fill" },
      { href: "/app/sales", label: "Sales", icon: "receipt", activeIcon: "receipt-fill" },
      { href: "/app/stock", label: "Stock", icon: "box", activeIcon: "box-fill", badge: "stock" },
      { href: "/app/debts", label: "Debts", icon: "credit-card", activeIcon: "credit-card-fill", badge: "debts" },
      { href: "/app/expenses", label: "Expenses", icon: "minus-circle", activeIcon: "minus-circle-fill" },
      { href: "/app/market-list", label: "Market list", icon: "shopping-cart", activeIcon: "shopping-cart", badge: "requests" },
    ],
  },
  {
    label: "Reports",
    items: [
      { href: "/app/balance", label: "Daily balance", icon: "sliders", activeIcon: "sliders" },
      { href: "/app/analytics", label: "Analytics", icon: "bar-chart", activeIcon: "bar-chart", owner: true },
    ],
  },
  {
    label: "People",
    items: [
      { href: "/app/customers", label: "Customers", icon: "users", activeIcon: "users" },
      { href: "/app/suppliers", label: "Suppliers", icon: "truck", activeIcon: "truck", costs: true, also: ["/app/purchases"] },
    ],
  },
  {
    label: "Business",
    items: [
      { href: "/app/team", label: "Team", icon: "shield", activeIcon: "shield", manager: true },
      { href: "/app/branches", label: "Branches", icon: "map-pin", activeIcon: "map-pin", owner: true },
      { href: "/app/settings", label: "Settings", icon: "settings", activeIcon: "settings", manager: true },
      { href: "/app/more", label: "More tools", icon: "grid", activeIcon: "grid-fill" },
    ],
  },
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
export const moreOwns = (pathname: string) =>
  ["/app/more", "/app/debts", "/app/expenses", "/app/market-list", "/app/appearance", "/app/about", "/app/balance", "/app/analytics", "/app/customers", "/app/suppliers", "/app/purchases", "/app/sync", "/app/import", "/app/team", "/app/branches", "/app/settings", "/app/profile"].some((h) => isActive(pathname, h));
