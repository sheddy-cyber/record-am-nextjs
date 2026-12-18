// Copied from the Record Am phone app (lib/voice/engine) so voice on the web understands
// sentences exactly as the phone does. Keep the two in step.
// ============================================================
// RECORD AM - voice engine: the words people use
// English, Nigerian English and Pidgin, as speech-to-text writes them.
// No imports: unit-tested from Node.
// ============================================================

const set = (...words: string[]) => new Set(words);

/** Sounds and words that carry no meaning here. */
export const FILLERS = set(
  'ehn', 'ehen', 'eh', 'abeg', 'sha', 'o', 'oh', 'oo', 'ooo', 'ah', 'ahn', 'um', 'umm', 'uh', 'uhm', 'er', 'erm', 'hmm', 'mm', 'mmm',
  'please', 'pls', 'plz', 'jare', 'joor', 'biko', 'abi', 'sef', 'shey', 'okay', 'ok', 'alright', 'well', 'like', 'so', 'yeah', 'yes', 'em',
  'ehm', 'basically', 'kindly', 'oya', 'nawa', 'wetin', 'record', 'write', 'down', 'put', 'note', 'enter', 'log', 'just', 'now',
  'ehnnn', 'help', 'mehn',
);

/** Words that join or point but name nothing. */
export const STOP = set(
  'the', 'a', 'an', 'of', 'to', 'for', 'with', 'on', 'at', 'in', 'from', 'by', 'and', 'my', 'his', 'her', 'their', 'our', 'your',
  'that', 'this', 'these', 'those', 'it', 'its', 'is', 'was', 'were', 'be', 'been', 'has', 'have', 'had', 'do', 'did', 'done', 'don',
  'dey', 'go', 'will', 'would', 'shall', 'should', 'can', 'could', 'also', 'too', 'again', 'then', 'as', 'i', 'we', 'he', 'she', 'they',
  'him', 'them', 'us', 'you', 'am', 'e', 'na', 'wey', 'una', 'dem', 'im', 'one', 'ones', 'some', 'there', 'here', 'about', 'which',
  'who', 'whom', 'what', 'all', 'just', 'still', 'already', 'but', 'or', 'if', 'so', 'than', 'up', 'out', 'into', 'over', 'very',
  'are', 'aint', 'not', 'no', 'never', 'cos', 'because', 'when', 'after', 'before', 'while', 'only', 'customer', 'customers',
  'person', 'man', 'woman', 'guy', 'lady', 'girl', 'boy', 'somebody', 'someone', 'sale', 'sales', 'transaction', 'item', 'items',
  'thing', 'things', 'goods', 'product', 'products', 'stuff', 'money', 'amount', 'naira', 'worth', 'say', 'said', 'tell', 'told',
  'mine', 'myself', 'himself', 'herself', 'oga', 'madam', 'shop', 'store', 'gave', 'give', 'given', 'got', 'get', 'go', 'went',
  'come', 'came', 'how', 'much', 'many', 'more', 'less', 'other', 'another', 'same', 'way', 'time', 'times', 'per', 'each', 'every',
  'bin', 'go', 'don', 'come', 'wan', 'make', 'dis', 'dat', 'di', 'den', 'sey', 'say', 'abi', 'like', 'self', 'too', 'even', 'well',
);

/** Pronouns: a person, but not a name. */
export const PRONOUNS = set('he', 'she', 'they', 'him', 'her', 'them', 'e', 'im', 'am', 'dem', 'una', 'you', 'we', 'i', 'me', 'us', 'it', 'his', 'their', 'hers');
export const FIRST_PERSON = set('i', 'we', 'me', 'us', 'my', 'our', 'mi');

/** Words before a name that are part of it. */
export const TITLES = set(
  'mama', 'mummy', 'mommy', 'papa', 'daddy', 'mr', 'mister', 'mrs', 'miss', 'ms', 'madam', 'oga', 'aunty', 'auntie', 'anty', 'uncle',
  'iya', 'baba', 'alhaji', 'alhaja', 'chief', 'dr', 'doctor', 'pastor', 'brother', 'bro', 'bros', 'sister', 'sis', 'mallam', 'malam',
  'engineer', 'engr', 'prince', 'princess', 'mummy', 'nne', 'nna', 'iyawo', 'mai', 'hajia', 'master', 'mamah',
);

// ─── Actions ────────────────────────────────────────────────────────────────

/** The shop gave goods to someone. */
export const SALE_WORDS = set(
  'sold', 'sell', 'sells', 'selling', 'sale', 'sales', 'saled', 'sellam', 'sel',
);
/** A customer received goods ("Ada bought", "e buy", "she take", "he collected"). Sale when said by/of a customer. */
export const TAKE_WORDS = set(
  'bought', 'buy', 'buys', 'buying', 'purchased', 'purchase', 'took', 'take', 'takes', 'taken', 'collected', 'collect', 'collects',
  'carried', 'carry', 'carries', 'ordered', 'order', 'picked', 'pick', 'got', 'get', 'gets', 'requested', 'chop',
);
/** Goods came into the shop. */
export const STOCK_WORDS = set(
  'restock', 'restocked', 'restocking', 'restocks', 'stocked', 'stock', 'supplied', 'supply', 'supplies', 'delivered', 'deliver',
  'delivery', 'arrived', 'arrive', 'received', 'receive', 'brought', 'bring', 'goods', 'replenished', 'refill', 'refilled', 'loaded',
);
/** Someone now owes the shop money (no goods). */
export const LOAN_WORDS = set('borrowed', 'borrow', 'borrows', 'lent', 'lend', 'loan', 'loaned', 'credit', 'dash', 'advance');
/** Someone paid back what they owed. */
export const REPAY_WORDS = set(
  'repaid', 'repay', 'repays', 'cleared', 'clear', 'clears', 'settled', 'settle', 'settles', 'refunded', 'returned', 'return',
  'payback', 'offset', 'balanced',
);
export const DEBT_WORDS = set('debt', 'debts', 'owing', 'owe', 'owes', 'owed', 'outstanding', 'balance', 'arrears', 'ious', 'iou');
/** Money spent on running the shop. */
export const SPEND_WORDS = set('spent', 'spend', 'spends', 'spending', 'expense', 'expenses', 'expenditure', 'used', 'use');

// ─── Money roles ────────────────────────────────────────────────────────────

export const PAY_WORDS = set('paid', 'pay', 'pays', 'paying', 'payed', 'deposited', 'deposit', 'sent', 'send', 'transferred', 'gave', 'give', 'brought', 'remitted', 'remit', 'settled', 'dropped', 'drop');
export const OWE_WORDS = set('owes', 'owe', 'owing', 'owed', 'remain', 'remains', 'remaining', 'remainder', 'balance', 'left', 'outstanding', 'except', 'minus', 'short', 'shortage', 'debt', 'unpaid');
export const PRICE_WORDS = set('each', 'per', 'at', '@', 'price', 'priced', 'cost', 'costs', 'costing', 'rate', 'apiece', 'unit');
export const TOTAL_WORDS = set('total', 'altogether', 'together', 'everything', 'sum', 'overall', 'all', 'whole', 'entire');
export const DISCOUNT_WORDS = set('discount', 'discounted', 'off', 'reduce', 'reduced', 'reduction', 'removed', 'remove', 'slash', 'slashed', 'cut', 'less', 'rebate', 'deducted', 'deduct');
export const CREDIT_PHRASES: string[][] = [
  ['on', 'credit'], ['for', 'credit'], ['credit'], ['didnt', 'pay'], ['did', 'not', 'pay'], ['didn', 't', 'pay'], ['never', 'pay'], ['no', 'pay'],
  ['not', 'paid'], ['hasnt', 'paid'], ['has', 'not', 'paid'], ['havent', 'paid'], ['pay', 'later'], ['pay', 'am', 'later'], ['go', 'pay', 'later'],
  ['will', 'pay', 'later'], ['paying', 'later'], ['pay', 'me', 'later'], ['owing', 'everything'], ['owes', 'everything'], ['owing', 'all'],
  ['no', 'money'], ['nothing', 'paid'], ['paid', 'nothing'], ['pay', 'nothing'], ['zero', 'payment'], ['dey', 'owe'], ['on', 'trust'],
  ['on', 'account'], ['collect', 'on', 'credit'], ['took', 'on', 'credit'], ['never', 'paid'], ['no', 'payment'], ['unpaid'],
  ['for', 'later'], ['go', 'bring', 'money'], ['bring', 'the', 'money', 'later'], ['pay', 'next', 'week'], ['pay', 'tomorrow'],
  ['owe', 'him', 'everything'], ['owe', 'her', 'everything'], ['owe', 'them', 'everything'], ['owe', 'everything'], ['owe', 'him', 'all'],
  ['owe', 'her', 'all'], ['owe', 'the', 'whole'], ['credit', 'sale'],
];
export const FULL_PHRASES: string[][] = [
  ['paid', 'in', 'full'], ['paid', 'full'], ['full', 'payment'], ['paid', 'everything'], ['paid', 'all'], ['pay', 'all'], ['pay', 'everything'],
  ['paid', 'complete'], ['complete', 'payment'], ['fully', 'paid'], ['paid', 'fully'], ['cleared', 'everything'], ['clear', 'everything'],
  ['paid', 'it', 'all'], ['pay', 'complete'], ['paid', 'the', 'full'], ['paid', 'the', 'whole'], ['paid', 'up'], ['nothing', 'remain'],
  ['nothing', 'remaining'], ['no', 'balance'], ['paid', 'off'], ['pay', 'off'], ['cleared', 'his'], ['cleared', 'her'], ['cleared', 'their'],
  ['settled', 'his'], ['settled', 'her'], ['settled', 'their'], ['clear', 'his'], ['clear', 'her'], ['settle', 'his'], ['settle', 'her'],
  ['all', 'of', 'it'], ['the', 'whole', 'debt'], ['everything', 'he', 'owes'], ['everything', 'she', 'owes'], ['all', 'he', 'owes'],
  ['all', 'she', 'owes'], ['finish', 'pay'], ['finished', 'paying'], ['pay', 'finish'], ['cleared', 'the'], ['settled', 'the'],
  ['clear', 'the'], ['settle', 'the'], ['cleared', 'it'], ['settled', 'it'], ['clear', 'am'], ['settle', 'am'], ['cleared', 'debt'],
];

// ─── Payment methods ────────────────────────────────────────────────────────

export const CASH_WORDS = set('cash', 'physical', 'hand', 'kash');
export const TRANSFER_WORDS = set('transfer', 'transferred', 'trf', 'tf', 'bank', 'banks', 'opay', 'palmpay', 'moniepoint', 'kuda', 'online', 'app', 'ussd', 'mobile');
export const POS_WORDS = set('pos', 'p.o.s', 'card', 'atm', 'swipe', 'swiped', 'terminal');

// ─── Units ──────────────────────────────────────────────────────────────────

/** Unit words and the unit they mean. */
export const UNIT_WORDS: Record<string, string> = {
  piece: 'piece', pieces: 'piece', pcs: 'piece', pc: 'piece', unit: 'piece', units: 'piece', item: 'piece', items: 'piece',
  sachet: 'piece', sachets: 'piece', wrap: 'piece', wraps: 'piece', stick: 'piece', sticks: 'piece', tuber: 'piece', tubers: 'piece',
  carton: 'carton', cartons: 'carton', ctn: 'carton', ctns: 'carton', box: 'carton', boxes: 'carton', case: 'carton', cases: 'carton',
  crate: 'carton', crates: 'carton', pack: 'pack', packs: 'pack', packet: 'pack', packets: 'pack', pkt: 'pack', pkts: 'pack',
  bag: 'bag', bags: 'bag', sack: 'bag', sacks: 'bag', tin: 'tin', tins: 'tin', can: 'tin', cans: 'tin', bottle: 'bottle', bottles: 'bottle',
  dozen: 'dozen', dozens: 'dozen', doz: 'dozen', kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', kilograms: 'kg',
  gram: 'g', grams: 'g', litre: 'litre', litres: 'litre', liter: 'litre', liters: 'litre', ltr: 'litre', ml: 'ml',
  roll: 'roll', rolls: 'roll', yard: 'yard', yards: 'yard', metre: 'metre', metres: 'metre', meter: 'metre', meters: 'metre',
  page: 'page', pages: 'page', hour: 'hour', hours: 'hour', session: 'session', sessions: 'session', set: 'set', sets: 'set',
  pair: 'pair', pairs: 'pair', bundle: 'bundle', bundles: 'bundle', bale: 'bale', bales: 'bale', keg: 'keg', kegs: 'keg',
  gallon: 'gallon', gallons: 'gallon', jerrycan: 'keg', paint: 'paint', paints: 'paint', mudu: 'mudu', mudus: 'mudu', derica: 'derica',
  dericas: 'derica', congo: 'congo', congos: 'congo', cup: 'cup', cups: 'cup', basket: 'basket', baskets: 'basket', bunch: 'bunch',
  bunches: 'bunch', heap: 'heap', heaps: 'heap', plate: 'plate', plates: 'plate', portion: 'portion', portions: 'portion',
  tray: 'tray', trays: 'tray', strip: 'strip', strips: 'strip', card: 'card', cards: 'card', ream: 'ream', reams: 'ream',
};
/** Units that are a small part of a bundle unit (a piece of a carton). */
export const SMALL_UNITS = set('piece', 'tin', 'bottle', 'pack', 'g', 'ml');

// ─── Expenses ───────────────────────────────────────────────────────────────

/** Words that name a running cost, and the category (matching the expense form). */
export const EXPENSE_WORDS: Record<string, string> = {
  rent: 'rent', landlord: 'rent', tenancy: 'rent', lease: 'rent',
  nepa: 'electricity', phcn: 'electricity', light: 'electricity', electricity: 'electricity', prepaid: 'electricity', meter: 'electricity',
  generator: 'electricity', gen: 'electricity', diesel: 'electricity', fuel: 'electricity', petrol: 'electricity', pms: 'electricity',
  kerosene: 'electricity', solar: 'electricity', inverter: 'electricity', 'light bill': 'electricity', disco: 'electricity', ikedc: 'electricity',
  ekedc: 'electricity', aedc: 'electricity',
  transport: 'transport', transportation: 'transport', fare: 'transport', tfare: 'transport', keke: 'transport', okada: 'transport',
  bike: 'transport', uber: 'transport', bolt: 'transport', taxi: 'transport', cab: 'transport', bus: 'transport', danfo: 'transport',
  delivery: 'transport', dispatch: 'transport', logistics: 'transport', carriage: 'transport', loading: 'transport', offloading: 'transport',
  loader: 'transport', loaders: 'transport', carrier: 'transport', carriers: 'transport', truck: 'transport', lorry: 'transport', waybill: 'transport',
  salary: 'salary', salaries: 'salary', wage: 'salary', wages: 'salary', staff: 'salary', worker: 'salary', workers: 'salary',
  apprentice: 'salary', salesgirl: 'salary', salesboy: 'salary', payroll: 'salary',
  nylon: 'supplies', nylons: 'supplies', stationery: 'supplies', receipt: 'supplies', receipts: 'supplies', pen: 'supplies', pens: 'supplies',
  paper: 'supplies', broom: 'supplies', sponge: 'supplies', disinfectant: 'supplies', 'shopping bags': 'supplies', packaging: 'supplies',
  repair: 'maintenance', repairs: 'maintenance', repaired: 'maintenance', fix: 'maintenance', fixed: 'maintenance', fixing: 'maintenance',
  mechanic: 'maintenance', plumber: 'maintenance', electrician: 'maintenance', carpenter: 'maintenance', servicing: 'maintenance',
  service: 'maintenance', maintenance: 'maintenance', painting: 'maintenance', welder: 'maintenance', vulcanizer: 'maintenance',
  advert: 'marketing', adverts: 'marketing', advertising: 'marketing', advertisement: 'marketing', flyer: 'marketing', flyers: 'marketing',
  banner: 'marketing', banners: 'marketing', promotion: 'marketing', marketing: 'marketing', signboard: 'marketing', poster: 'marketing',
  posters: 'marketing', ads: 'marketing',
  data: 'internet', internet: 'internet', wifi: 'internet', airtime: 'internet', recharge: 'internet', subscription: 'internet', dstv: 'internet',
  gotv: 'internet', startimes: 'internet', mifi: 'internet', router: 'internet',
  'water bill': 'water', borehole: 'water', 'water rate': 'water',
  security: 'security', gateman: 'security', guard: 'security', guards: 'security', watchman: 'security', vigilante: 'security',
  maiguard: 'security', 'mai guard': 'security', cctv: 'security',
  tax: 'other', taxes: 'other', levy: 'other', levies: 'other', ticket: 'other', council: 'other', dues: 'other', union: 'other',
  lawma: 'other', refuse: 'other', waste: 'other', cleaning: 'other', cleaner: 'other', food: 'other', chop: 'other', lunch: 'other',
  feeding: 'other', bank: 'other', charges: 'other', sms: 'other', permit: 'other', license: 'other', licence: 'other',
  bill: 'other', bills: 'other',
};

/** Description for an expense category when only the category is known. */
export const EXPENSE_LABELS: Record<string, string> = {
  rent: 'Shop rent',
  electricity: 'Electricity / fuel for power',
  transport: 'Transport',
  salary: 'Staff salary',
  supplies: 'Supplies',
  maintenance: 'Repairs',
  marketing: 'Marketing',
  internet: 'Internet / data',
  water: 'Water',
  security: 'Security',
  damage: 'Damaged goods',
  other: 'Other expense',
};

// ─── Dates ──────────────────────────────────────────────────────────────────

export const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
export const WEEKDAY_SHORT: Record<string, string> = { mon: 'monday', tue: 'tuesday', tues: 'tuesday', wed: 'wednesday', thu: 'thursday', thur: 'thursday', thurs: 'thursday', fri: 'friday', sat: 'saturday', sun: 'sunday' };
export const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
export const MONTH_SHORT: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };

// ─── Talking to the assistant ───────────────────────────────────────────────

export const CANCEL_PHRASES: string[][] = [
  ['cancel'], ['cancel', 'that'], ['cancel', 'it'], ['forget', 'it'], ['forget', 'that'], ['forget', 'am'], ['leave', 'it'], ['leave', 'am'],
  ['never', 'mind'], ['nevermind'], ['stop'], ['abort'], ['discard'], ['scrap', 'that'], ['scratch', 'that'], ['dont', 'record'],
  ['do', 'not', 'record'], ['no', 'leave', 'am'], ['start', 'again'], ['start', 'over'], ['delete', 'that'], ['remove', 'everything'],
];
export const CORRECTION_MARKERS: string[][] = [
  ['sorry', 'i', 'mean'], ['i', 'mean'], ['i', 'meant'], ['sorry'], ['no', 'no'], ['correction'], ['make', 'it'], ['make', 'am'],
  ['change', 'it', 'to'], ['change', 'to'], ['rather'], ['instead'], ['scratch', 'that'], ['not', 'that'], ['actually'], ['wait'],
  ['i', 'mistake'], ['mistake'], ['abeg', 'make', 'am'], ['let', 'me', 'correct'], ['no', 'be'],
];
export const YES = set('yes', 'yeah', 'yep', 'yup', 'correct', 'right', 'ok', 'okay', 'sure', 'exactly', 'true', 'na', 'so', 'ehen', 'confirm', 'save', 'go', 'ahead', 'fine', 'good');
export const NO = set('no', 'nope', 'nah', 'wrong', 'not', 'never', 'incorrect', 'false');
/** Picking an option by position ("the first one", "number two", "the last one"); -1 = last. */
export const ORDINAL_WORDS: Record<string, number> = {
  first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5, sixth: 6, '6th': 6,
  last: -1, top: 1, former: 1, latter: 2,
};
