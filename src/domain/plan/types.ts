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
  cookPlan?: CookPlan;
};

export type CookStep = {
  title: string;
  detail: string;
  appliance: string;
  recipe: string;
  minutes: number | null;
  meanwhile: string | null;
};

/** `ordered` is false when the steps are each recipe in turn rather than a merged session. */
export type CookPlan = { minutes: number | null; steps: CookStep[]; storeTips: string[]; ordered: boolean };

export type Week = {
  rounds: Round[];
  /** Keyed "day|slot", e.g. "1|lunch". */
  cells: Record<string, Cell>;
  bought: Record<string, true>;
  /** Prices paid, from when the list had them. No longer shown or written. */
  prices?: Record<string, number>;
};

/** Lose weight, keep as you are, or gain (build muscle). */
export type Goal = "lose" | "keep" | "gain";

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
  /** Set once the first-run setup is finished or skipped. */
  onboarded?: boolean;
  /** The getting-started checklist on Home was hidden. */
  checklistHidden?: boolean;
};
