// Copied from the Record Am phone app (lib/noteTags.ts) so both apps save and read
// records identically. Keep the two in step when either changes.

/**
 * Record Am keeps a little machine-readable data in a record's note, as tags
 * like `[record-am-bank]:name=Moniepoint,id=…` or `[record-am-unit]:pack`.
 * People must never see those. stripNoteTags returns only what was typed.
 *
 * Any `[record-am-…]` tag is removed, with its `:value` if it has one, so a
 * new tag never leaks onto a receipt either. `[Debt Forgiven]` is an older
 * marker; the screens say "Debt forgiven" themselves.
 *
 * Kept free of app imports so it can be unit tested with plain Node.
 */
const INTERNAL_TAG = /\[record-am-[a-z0-9-]+\](?::\S*)?/gi;
const LEGACY_MARKERS = /\[Debt Forgiven\]/gi;

export function stripNoteTags(notes?: string | null): string {
  if (typeof notes !== 'string' || !notes) return '';
  return notes
    .replace(INTERNAL_TAG, ' ')
    .replace(LEGACY_MARKERS, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ─── Forgiven debts ──────────────────────────────────────────────────────────
// Forgiving a debt keeps it (so its earlier payments stay on record) and tags
// the debt's and the sale's notes with how much was written off and when:
//   [record-am-forgiven]:amount=5500,at=2026-11-29T10:00:00.000Z
export const FORGIVEN_TAG = '[record-am-forgiven]';

/** `notes` with the forgiven tag added (any earlier forgiven tag is replaced). */
export function addForgivenTag(notes: string | null | undefined, amount: number, at: string): string {
  const kept = (typeof notes === 'string' ? notes : '')
    .replace(/\[record-am-forgiven\](?::\S*)?/gi, ' ')
    .replace(/\[Debt Forgiven\]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const safeAmount = Math.round((Number(amount) || 0) * 100) / 100;
  const tag = `${FORGIVEN_TAG}:amount=${safeAmount},at=${at}`;
  return kept ? `${kept} ${tag}` : tag;
}

/**
 * Whether the notes mark a forgiven debt, and how much and when if recorded.
 * Older records only say "[Debt Forgiven]" or carry a bare tag: those give
 * `{ amount: null, at: null }`. Not forgiven: null.
 */
export function readForgivenTag(notes?: string | null): { amount: number | null; at: string | null } | null {
  if (typeof notes !== 'string' || !notes) return null;
  const match = notes.match(/\[record-am-forgiven\](?::(\S*))?/i);
  if (!match) return /\[Debt Forgiven\]/i.test(notes) ? { amount: null, at: null } : null;
  const fields = new Map(
    (match[1] ?? '')
      .split(',')
      .map((part) => part.split('='))
      .filter((pair) => pair.length === 2) as [string, string][],
  );
  const amount = Number(fields.get('amount'));
  const at = fields.get('at') ?? null;
  return {
    amount: fields.has('amount') && Number.isFinite(amount) ? amount : null,
    at: at && !Number.isNaN(new Date(at).getTime()) ? at : null,
  };
}
