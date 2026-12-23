export type SlotId = "breakfast" | "lunch" | "dinner" | "dessert";
/** r4 only appears when someone adds a cook for today partway through a week. */
export type RoundId = "r1" | "r2" | "r3" | "r4";

/** One meal in the timetable. `base` is the side served with a main that has no carb of its own. */
export type Cell = { r: string; base?: string };

/** Something added to a round's shopping list by hand. `group` is the food type it's listed under. */
export type Extra = { id: string; name: string; group: string; done?: boolean };

export type Round = {
  id: RoundId;
  /** Day of the week the round is cooked on, counted from the week's first day (0..6). */
  cook: number;
  /** Days the round feeds, counted the same way. */
  days: number[];
  mains: string[];
  sweets: string[];
  /** Items added to this round's shopping list by hand. */
  extras?: Extra[];
  confirmed?: boolean;
  cooked?: boolean;
  /** Kept only for an order the AI worked out; the others are worked out again each time. */
  cookPlan?: CookPlan;
  cookStyle?: CookStyle;
};

export type CookStep = {
  title: string;
  detail: string;
  appliance: string;
  recipe: string;
  minutes: number | null;
  meanwhile: string | null;
  /** How long a step without a stated time usually takes, so it can still have a timer. */
  about?: number;
  /** True when the dish looks after itself for that time, so the cook moves on to another step. */
  waits?: boolean;
  /** Minutes from the start of this step to the end of the cook. */
  left?: number;
  /** Earlier steps whose waits must be over first: "Curry Goat should be done simmering". */
  needs?: { step: number; dish: string; doing: string }[];
  /** Amounts for this step, already scaled. `shared` means other steps use some of it too. */
  uses?: { name: string; amount: string; shared: boolean }[];
  /** "Get everything out" and "Peel once" are lists to tick, not sentences. */
  list?: { name: string; amount: string; note?: string }[];
};

/** `ordered` is false when the steps are each recipe in turn rather than a merged session. */
export type CookPlan = {
  minutes: number | null;
  steps: CookStep[];
  storeTips: string[];
  ordered: boolean;
  /** The dishes and portions it was worked out for. A plan for other dishes is out of date. */
  made?: string;
};

/** Together: one order for every dish. Each: one recipe after another. Ai: the order worked out by the recipe reader's AI. */
export type CookStyle = "together" | "each" | "ai";

export type Week = {
  rounds: Round[];
  /** Keyed "day|slot", e.g. "1|lunch". */
  cells: Record<string, Cell>;
  bought: Record<string, true>;
  /** Meals ticked as eaten, keyed like cells. */
  eaten?: Record<string, true>;
  /** Prices paid, from when the list had them. No longer shown or written. */
  prices?: Record<string, number>;
};

/** Lose weight, keep as you are, or gain (build muscle). */
export type Goal = "lose" | "keep" | "gain";

/** Times of day, "HH:MM". `thaw` also covers starting a marinade the night before. */
export type ReminderTimes = { shop: string; cook: string; thaw: string };

export type Prefs = {
  never: string[];
  bases: string[];
  /** Days of the week (0 = Sunday) this person cooks on, one to three of them. Missing means Sunday and Wednesday. */
  cookDays?: number[];
  /** The first name shown on recipes this person shares. Empty shows none. */
  shareName?: string;
  /** How many people each meal feeds. Missing means one. */
  people?: number;
  /** What this person is eating for. Sets how big a side is and which dishes the library puts first. Missing means "keep". */
  goal?: Goal;
  /** Stove rings free on cook day. Missing means three. */
  burners?: number;
  /** When the calendar reminders ring, "10:00". */
  reminders?: ReminderTimes;
  /** Set once the first-run setup is finished or skipped. */
  onboarded?: boolean;
  /** The getting-started checklist on Home was hidden. */
  checklistHidden?: boolean;
};
