// Copied from the Record Am phone app (lib/customerNames.ts) so both apps save and read
// records identically. Keep the two in step when either changes.

// ============================================================
// RECORD AM - Customer names
// One customer per name in a business. "Ada Obi", "ada obi" and
// " Ada  Obi " are the same person, so every place that looks a customer
// up by name, or saves a new one, compares names through `customerNameKey`.
// Kept free of app imports so it can be tested with `npm test`.
// ============================================================

export interface NamedCustomer {
  id: string;
  name: string;
  phone?: string | null;
  is_active?: boolean | null;
}

/** The form of a name used to compare it: trimmed, single-spaced, lower case. */
export function customerNameKey(name: string | null | undefined): string {
  return String(name ?? '')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** A name as it should be saved: trimmed and single-spaced, case kept. */
export function tidyCustomerName(name: string | null | undefined): string {
  return String(name ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * The saved customer with this name, if there is one. `exceptId` leaves out
 * the customer being renamed, so keeping their own name is not a clash.
 */
export function findCustomerByName<T extends NamedCustomer>(
  customers: readonly T[],
  name: string | null | undefined,
  exceptId?: string,
): T | undefined {
  const key = customerNameKey(name);
  if (!key) return undefined;
  return customers.find((c) => c && c.id !== exceptId && c.is_active !== false && customerNameKey(c.name) === key);
}

const digits = (value: string | null | undefined) => String(value ?? '').replace(/\D/g, '');

/**
 * Saved customers that match what has been typed, best first: names that
 * start with it, then names with a word that starts with it, then names that
 * contain it, then phone numbers that contain the typed digits.
 */
export function suggestCustomers<T extends NamedCustomer>(
  customers: readonly T[],
  query: string,
  limit = 5,
): T[] {
  const key = customerNameKey(query);
  if (!key) return [];
  const queryDigits = digits(query);
  const ranked: { customer: T; rank: number }[] = [];
  for (const c of customers) {
    if (!c || c.is_active === false) continue;
    const name = customerNameKey(c.name);
    let rank = -1;
    if (name.startsWith(key)) rank = 0;
    else if (name.split(' ').some((word) => word.startsWith(key))) rank = 1;
    else if (name.includes(key)) rank = 2;
    else if (queryDigits.length >= 3 && digits(c.phone).includes(queryDigits)) rank = 3;
    if (rank >= 0) ranked.push({ customer: c, rank });
  }
  ranked.sort((a, b) => a.rank - b.rank || a.customer.name.localeCompare(b.customer.name));
  return ranked.slice(0, limit).map((r) => r.customer);
}

/** Merges customer lists from the store and the offline cache, one row per id. */
export function mergeCustomerLists<T extends NamedCustomer>(...lists: (readonly T[] | null | undefined)[]): T[] {
  const byId = new Map<string, T>();
  for (const list of lists) for (const c of list ?? []) if (c?.id && !byId.has(c.id)) byId.set(c.id, c);
  return [...byId.values()];
}
