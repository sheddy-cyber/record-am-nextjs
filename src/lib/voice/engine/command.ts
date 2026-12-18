// Copied from the Record Am phone app (lib/voice/engine) so voice on the web understands
// sentences exactly as the phone does. Keep the two in step.
// ============================================================
// RECORD AM - voice: the structured command (shared by the app and the
// voice-agent function, which checks the language model's reading with it)
//
// What a spoken sentence means, as facts that were SAID (never worked out):
// the action, the items with quantities and prices, who, what was paid or is
// owed, the payment method, dates. The app's local reader and the language
// model both produce this shape; the app then works out totals, payments and
// debts (lib/voice/engine/build.ts) and asks only for what is truly missing.
// Plain TypeScript, no imports.
// ============================================================

export const ACTIONS = ['sale', 'add_stock', 'new_debt', 'debt_payment', 'expense'] as const;
export type VoiceAction = (typeof ACTIONS)[number];
export const PAY_METHODS = ['cash', 'transfer', 'pos', 'mixed'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
export const EXPENSE_CATEGORIES = ['rent', 'electricity', 'transport', 'salary', 'supplies', 'maintenance', 'marketing', 'internet', 'water', 'security', 'damage', 'other'] as const;

export interface CommandItem {
  /** The item as said ("HP charger"). */
  name: string;
  /** A product id from the shop's list, when one is clearly meant (always re-checked). */
  productId: string | null;
  quantity: number | null;
  /** The unit counted in, if said ("carton", "piece"). */
  unit: string | null;
  /** Sale: selling price for one. Add stock: buying price for one. */
  unitPrice: number | null;
  /** One amount for this item's whole quantity ("2 for 1,000"). */
  lineTotal: number | null;
  /** Add stock only: a new selling price for one. */
  sellingPrice: number | null;
  // ── Settled during the conversation (not part of the model's schema) ──
  /** Whether lineTotal is for one ('each') or for the whole quantity ('line'); unset when unsure. */
  priceBasis?: 'each' | 'line';
  /** Add stock: the user said this is a new product. */
  isNew?: boolean;
}

export interface Command {
  action: VoiceAction | null;
  items: CommandItem[];
  /** Customer, debtor or payer. */
  person: string | null;
  personId: string | null;
  /** Who the shop bought from. */
  supplier: string | null;
  /** Debt, payment or expense amount. */
  amount: number | null;
  /** A total said for the whole sale or purchase. */
  total: number | null;
  /** Money said to have been paid now. */
  paid: number | null;
  /** Money said to be still owed ("owes 1000", "e remain 500", "balance 2k"). */
  owed: number | null;
  /** "paid half" → 0.5 (of the total, or of the debt for a payment). */
  paidFraction: number | null;
  /** Nothing paid ("on credit", "he never pay", "pay later"). */
  credit: boolean;
  /** Said to be paid in full / cleared. */
  paidInFull: boolean;
  discount: number | null;
  discountPercent: number | null;
  method: PayMethod | null;
  cashPart: number | null;
  transferPart: number | null;
  category: (typeof EXPENSE_CATEGORIES)[number] | null;
  description: string | null;
  /** When it happened, if not today (YYYY-MM-DD). */
  date: string | null;
  /** When money still owed will be paid (YYYY-MM-DD). */
  dueDate: string | null;
  note: string | null;
  // ── Settled during the conversation (not part of the model's schema) ──
  /** The user confirmed the person is a new customer. */
  personNew?: boolean;
  supplierId?: string | null;
  /** Numbers said that the reader could not give a role ("You said 1,000. What was it for?"). */
  unplaced?: number[];
  /** Numbers that can be heard two ways ("one-five": 1,500 or 15,000). The first value is the one in the field. */
  choices?: NumberChoice[];
  /** Checks the user already answered, so they are not asked again. */
  accepted?: string[];
  /** The bank account or POS terminal said ("transfer to Opay"), as said. */
  account?: string | null;
  /** That account's id, when the words name exactly one of the shop's accounts. */
  accountId?: string | null;
}

export interface NumberChoice {
  field: 'price' | 'cost' | 'paid' | 'owed' | 'amount' | 'total';
  /** The item, for a price or cost. */
  item?: number;
  values: number[];
  /** The words as heard. */
  said: string;
}

export const emptyItem = (o: Partial<CommandItem> = {}): CommandItem => ({
  name: '',
  productId: null,
  quantity: null,
  unit: null,
  unitPrice: null,
  lineTotal: null,
  sellingPrice: null,
  ...o,
});

export const emptyCommand = (o: Partial<Command> = {}): Command => ({
  action: null,
  items: [],
  person: null,
  personId: null,
  supplier: null,
  amount: null,
  total: null,
  paid: null,
  owed: null,
  paidFraction: null,
  credit: false,
  paidInFull: false,
  discount: null,
  discountPercent: null,
  method: null,
  cashPart: null,
  transferPart: null,
  category: null,
  description: null,
  date: null,
  dueDate: null,
  note: null,
  ...o,
});

/** A reading of one utterance: one command per event said ("sold rice and spent 500 on fuel" is two). */
export interface Reading {
  commands: Command[];
  /** Words that the reader could not place (the model is asked when there are any). */
  unknown: string[];
  /** Words used to work out each command, for showing what was heard. */
  source: 'local' | 'model';
  /** Clearly not something to record (a question, a price change…): why, and where to do it instead. */
  notRecord?: string;
}

// ─── Strict schema (for the language model) ────────────────────────────────

const num = { type: ['number', 'null'] };
const str = { type: ['string', 'null'] };
const strict = (properties: Record<string, unknown>) => ({
  type: 'object',
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});

export const ITEM_SCHEMA = strict({
  name: { type: 'string' },
  productId: str,
  quantity: num,
  unit: str,
  unitPrice: num,
  lineTotal: num,
  sellingPrice: num,
});

export const COMMAND_SCHEMA = strict({
  action: { type: ['string', 'null'], enum: [...ACTIONS, null] },
  items: { type: 'array', items: ITEM_SCHEMA },
  person: str,
  personId: str,
  supplier: str,
  amount: num,
  total: num,
  paid: num,
  owed: num,
  paidFraction: num,
  credit: { type: 'boolean' },
  paidInFull: { type: 'boolean' },
  discount: num,
  discountPercent: num,
  method: { type: ['string', 'null'], enum: [...PAY_METHODS, null] },
  cashPart: num,
  transferPart: num,
  category: { type: ['string', 'null'], enum: [...EXPENSE_CATEGORIES, null] },
  description: str,
  date: str,
  dueDate: str,
  note: str,
});

export const READING_SCHEMA = strict({
  commands: { type: 'array', items: COMMAND_SCHEMA },
  understood: { type: 'boolean' },
  reason: str,
});

// ─── Validation ─────────────────────────────────────────────────────────────

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function checkNumber(v: unknown, path: string, errors: string[], opts: { max?: number } = {}): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    errors.push(`${path} must be a number or null`);
    return null;
  }
  if (v < 0) {
    errors.push(`${path} must not be negative`);
    return null;
  }
  if (opts.max !== undefined && v > opts.max) {
    errors.push(`${path} is too large`);
    return null;
  }
  return Math.round(v * 1000) / 1000;
}

function checkString(v: unknown, path: string, errors: string[], max = 200): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string') {
    errors.push(`${path} must be a string or null`);
    return null;
  }
  const s = v.replace(/\s+/g, ' ').trim().slice(0, max);
  return s || null;
}

function checkKeys(o: Record<string, unknown>, allowed: string[], path: string, errors: string[]) {
  for (const k of Object.keys(o)) if (!allowed.includes(k)) errors.push(`${path}.${k} is not allowed`);
}

const MONEY_MAX = 1_000_000_000;

/**
 * Checks a reading from the language model against the schema. Anything
 * malformed is reported (the caller retries once); values are cleaned.
 */
export function validateReading(raw: unknown): { ok: true; commands: Command[]; understood: boolean; reason: string | null } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, errors: ['reading must be an object'] };
  const r = raw as Record<string, unknown>;
  checkKeys(r, ['commands', 'understood', 'reason'], 'reading', errors);
  if (!Array.isArray(r.commands)) return { ok: false, errors: ['reading.commands must be an array'] };
  if (typeof r.understood !== 'boolean') errors.push('reading.understood must be a boolean');
  const commands: Command[] = [];
  r.commands.slice(0, 6).forEach((c, ci) => {
    const p = `commands[${ci}]`;
    if (!c || typeof c !== 'object' || Array.isArray(c)) {
      errors.push(`${p} must be an object`);
      return;
    }
    const o = c as Record<string, unknown>;
    checkKeys(o, Object.keys(COMMAND_SCHEMA.properties), p, errors);
    const action = o.action === null ? null : ACTIONS.includes(o.action as VoiceAction) ? (o.action as VoiceAction) : undefined;
    if (action === undefined) errors.push(`${p}.action is not one of ${ACTIONS.join(', ')}`);
    const method = o.method === null || o.method === undefined ? null : PAY_METHODS.includes(o.method as PayMethod) ? (o.method as PayMethod) : undefined;
    if (method === undefined) errors.push(`${p}.method is not valid`);
    const category =
      o.category === null || o.category === undefined
        ? null
        : EXPENSE_CATEGORIES.includes(o.category as (typeof EXPENSE_CATEGORIES)[number])
          ? (o.category as Command['category'])
          : undefined;
    if (category === undefined) errors.push(`${p}.category is not valid`);
    if (!Array.isArray(o.items)) errors.push(`${p}.items must be an array`);
    const items: CommandItem[] = (Array.isArray(o.items) ? o.items : []).slice(0, 20).map((it, ii) => {
      const ip = `${p}.items[${ii}]`;
      if (!it || typeof it !== 'object') {
        errors.push(`${ip} must be an object`);
        return emptyItem();
      }
      const io = it as Record<string, unknown>;
      checkKeys(io, Object.keys(ITEM_SCHEMA.properties), ip, errors);
      const name = checkString(io.name, `${ip}.name`, errors, 120);
      if (!name) errors.push(`${ip}.name is required`);
      return emptyItem({
        name: name ?? '',
        productId: checkString(io.productId, `${ip}.productId`, errors, 64),
        quantity: checkNumber(io.quantity, `${ip}.quantity`, errors, { max: 1_000_000 }),
        unit: checkString(io.unit, `${ip}.unit`, errors, 20),
        unitPrice: checkNumber(io.unitPrice, `${ip}.unitPrice`, errors, { max: MONEY_MAX }),
        lineTotal: checkNumber(io.lineTotal, `${ip}.lineTotal`, errors, { max: MONEY_MAX }),
        sellingPrice: checkNumber(io.sellingPrice, `${ip}.sellingPrice`, errors, { max: MONEY_MAX }),
        // The model is told lineTotal is always for the whole quantity.
        priceBasis: typeof io.lineTotal === 'number' ? 'line' : undefined,
      });
    });
    const date = checkString(o.date, `${p}.date`, errors, 10);
    const dueDate = checkString(o.dueDate, `${p}.dueDate`, errors, 10);
    if (date && !ISO_DAY.test(date)) errors.push(`${p}.date must be YYYY-MM-DD`);
    if (dueDate && !ISO_DAY.test(dueDate)) errors.push(`${p}.dueDate must be YYYY-MM-DD`);
    const fraction = checkNumber(o.paidFraction, `${p}.paidFraction`, errors, { max: 1 });
    const percent = checkNumber(o.discountPercent, `${p}.discountPercent`, errors, { max: 100 });
    if (typeof o.credit !== 'boolean') errors.push(`${p}.credit must be a boolean`);
    if (typeof o.paidInFull !== 'boolean') errors.push(`${p}.paidInFull must be a boolean`);
    commands.push(
      emptyCommand({
        action: action ?? null,
        items,
        person: checkString(o.person, `${p}.person`, errors, 80),
        personId: checkString(o.personId, `${p}.personId`, errors, 64),
        supplier: checkString(o.supplier, `${p}.supplier`, errors, 80),
        amount: checkNumber(o.amount, `${p}.amount`, errors, { max: MONEY_MAX }),
        total: checkNumber(o.total, `${p}.total`, errors, { max: MONEY_MAX }),
        paid: checkNumber(o.paid, `${p}.paid`, errors, { max: MONEY_MAX }),
        owed: checkNumber(o.owed, `${p}.owed`, errors, { max: MONEY_MAX }),
        paidFraction: fraction,
        credit: o.credit === true,
        paidInFull: o.paidInFull === true,
        discount: checkNumber(o.discount, `${p}.discount`, errors, { max: MONEY_MAX }),
        discountPercent: percent,
        method: method ?? null,
        cashPart: checkNumber(o.cashPart, `${p}.cashPart`, errors, { max: MONEY_MAX }),
        transferPart: checkNumber(o.transferPart, `${p}.transferPart`, errors, { max: MONEY_MAX }),
        category: category ?? null,
        description: checkString(o.description, `${p}.description`, errors, 120),
        date: date && ISO_DAY.test(date) ? date : null,
        dueDate: dueDate && ISO_DAY.test(dueDate) ? dueDate : null,
        note: checkString(o.note, `${p}.note`, errors, 200),
      }),
    );
  });
  if (errors.length) return { ok: false, errors };
  return { ok: true, commands, understood: r.understood === true, reason: typeof r.reason === 'string' ? r.reason : null };
}

/** A deep copy, so a pending command can be changed without touching the old one. */
export const cloneCommand = (c: Command): Command => ({
  ...c,
  items: c.items.map((i) => ({ ...i })),
  unplaced: c.unplaced ? [...c.unplaced] : undefined,
  choices: c.choices ? c.choices.map((x) => ({ ...x, values: [...x.values] })) : undefined,
  accepted: c.accepted ? [...c.accepted] : undefined,
});
