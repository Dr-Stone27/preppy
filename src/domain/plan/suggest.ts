import { cuisineOf } from "@/domain/bowl/fromRecipe";
import { baseById, type BaseId, baseOf } from "@/domain/recipes/bases";
import { allRecipes, recipeById } from "@/domain/recipes/library";
import { macrosOf } from "@/domain/recipes/nutrition";
import { ruleWarnings } from "@/domain/recipes/rules";
import type { Recipe } from "@/domain/recipes/types";
import { pantryFor, pantryItem, stockOf, type Stock } from "@/domain/shop/pantry";
import { duration, listWords } from "@/lib/words";
import { burnersOf, shortName } from "./cook";
import { addDays, weekStartFromKey } from "./dates";
import { planSession } from "./schedule";
import type { Prefs, Round, Week } from "./types";
import { lastCookFresh } from "./useup";
import { householdSize, slug } from "./week";

/**
 * "Plan it for me": a cook's worth of dishes picked from the library and the person's own recipes, on the phone.
 * It never offers a dish that breaks a food rule. Beyond that it leans towards dishes that share a base, use fresh food
 * bought for the last cook, use what's in the cupboard, suit the goal and haven't been cooked lately, and away from
 * sets that repeat a flavour or take all day.
 */
export type Suggestion = { mains: string[]; sweets: string[] };

type Ask = {
  weeks: Record<string, Week>;
  weekKey: string;
  round: Round;
  prefs: Prefs;
  pantry: Record<string, Stock>;
  /** Changes the pick. The same seed always gives the same dishes. */
  seed: number;
  /** Dishes already offered or turned down this time, so asking again gives something new. */
  shown?: string[];
  /** Dishes to build around, when only one is being swapped. */
  keep?: string[];
  /** How many of each, when the cook already has a size. */
  mains?: number;
  sweets?: number;
};

/** Two mains for a short cook, three for a long one. One is enough for a single day. */
export const mainsFor = (R: Round) => (R.days.length <= 1 ? 1 : R.days.length <= 3 ? 2 : 3);

/** Lovely, but not first thing in the morning. A cook with one sweet serves it at breakfast. */
const AFTERS = /brownie|mousse|flan|cake|banana bread/i;
const RECENT_DAYS = 14;
/** Not one dish: a set of marinades, or a fridge full of parts. Good recipes, poor suggestions. */
const NOT_A_DISH = /\bmarinades\b|component meal prep/i;

const jitter = (s: string, seed: number) => {
  let h = 2166136261 ^ Math.imul(seed + 1, 16777619);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

const keysOf = (r: Recipe) => [...new Set(r.ingredients.map((i) => pantryFor(i.name)?.id ?? slug(i.name)))].filter((k) => k !== "water");

function* choose<T>(xs: T[], n: number, from = 0): Generator<T[]> {
  if (!n) yield [];
  else for (let i = from; i <= xs.length - n; i++) for (const rest of choose(xs, n - 1, i + 1)) yield [xs[i], ...rest];
}

export function suggestCook({ weeks, weekKey, round: R, prefs, pantry, seed, shown = [], keep = [], mains, sweets: nSweets }: Ask): Suggestion | null {
  const cookDay = addDays(weekStartFromKey(weekKey), R.cook);
  // When each dish was last cooked, and which kitchens this person cooks from.
  const last = new Map<string, number>();
  const cuisines = new Map<string, number>();
  let before: { at: number; sweets: number } | null = null;
  for (const [k, w] of Object.entries(weeks))
    for (const r of w.rounds) {
      if (!r.confirmed || (k === weekKey && r.id === R.id)) continue;
      const days = Math.abs(cookDay.getTime() - addDays(weekStartFromKey(k), r.cook).getTime()) / 864e5;
      if (!before || days < before.at) before = { at: days, sweets: r.sweets.length };
      for (const id of [...r.mains, ...r.sweets]) {
        last.set(id, Math.min(last.get(id) ?? Infinity, days));
        const x = recipeById(id);
        if (x?.kind === "main") cuisines.set(cuisineOf(x), (cuisines.get(cuisineOf(x)) ?? 0) + 1);
      }
    }
  const cooked = Math.max(1, ...cuisines.values());
  const left = lastCookFresh(weeks, weekKey, R);
  const uses = (r: Recipe) => (left ? keysOf(r).filter((k) => left.fresh.has(k)) : []);
  const allowed = allRecipes().filter((r) => !ruleWarnings(r, prefs.never).items.length && !NOT_A_DISH.test(r.title));

  const worth = (r: Recipe) => {
    let s = jitter(r.id, seed) * 2;
    const ago = last.get(r.id);
    if (ago !== undefined) s += ago <= RECENT_DAYS ? -4 : 0.5;
    if (shown.includes(r.id)) s -= 3;
    if (r.kind === "sweet" && AFTERS.test(r.title) && !/pancake/i.test(r.title)) s -= 2.5;
    if (r.origin === "you") s += 0.8;
    s += ((cuisines.get(cuisineOf(r)) ?? 0) / cooked) * 1.2;
    s += Math.min(3, uses(r).length) * 0.5;
    const shelf = keysOf(r).filter((k) => pantryItem(k) && !pantryItem(k)!.fresh);
    if (shelf.length) s += (shelf.filter((k) => stockOf(pantry, k) !== "out").length / shelf.length) * 1.2;
    const m = macrosOf(r);
    if (prefs.goal === "lose" && m?.kcal) s += m.kcal <= 450 ? 1 : m.kcal >= 700 ? -1 : 0;
    if (prefs.goal === "gain" && m) s += ((m.protein ?? 0) >= 45 ? 0.8 : 0) + ((m.kcal ?? 0) >= 600 ? 0.5 : 0);
    return s;
  };
  const score = new Map(allowed.map((r) => [r.id, worth(r)]));
  const best = (kind: Recipe["kind"], n: number) =>
    allowed.filter((r) => r.kind === kind && !keep.includes(r.id)).sort((a, b) => score.get(b.id)! - score.get(a.id)! || a.id.localeCompare(b.id)).slice(0, n);

  const kept = keep.flatMap((id) => recipeById(id) ?? []);
  const keptMains = kept.filter((r) => r.kind === "main");
  const want = Math.max(0, (mains ?? mainsFor(R)) - keptMains.length);
  const together = (set: Recipe[]) => {
    let s = set.reduce((a, r) => a + (score.get(r.id) ?? 0), 0);
    for (const [a, b] of choose(set, 2)) {
      if (a.protein && a.protein.split(" ")[0] === b.protein?.split(" ")[0]) s -= 1.1;
      if (a.withCarb && b.withCarb) s -= 0.4;
    }
    // Two dishes on one base saves work. Three on one base is the same dinner all week.
    const alike = (of: (r: Recipe) => unknown) => Math.max(...set.map((r) => (of(r) ? set.filter((x) => of(x) === of(r)).length : 1)));
    const base = alike(baseOf);
    s += base === 2 ? 1 : base > 2 ? -2 : 0;
    if (set.length > 2 && alike(cuisineOf) > 2) s -= 0.8;
    return s;
  };
  const portions = Math.ceil((R.days.length * 2) / mainsFor(R)) * householdSize();
  const time = (set: Recipe[]) => planSession(set.map((recipe) => ({ recipe, portions })), { burners: burnersOf(prefs) }).minutes;
  const sets = [...choose(best("main", 14), want)]
    .map((more) => ({ set: [...keptMains, ...more], s: 0 }))
    .map((x) => ({ ...x, s: together(x.set) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 6)
    .map((x) => ({ ...x, minutes: time(x.set) }))
    .map((x) => ({ ...x, s: x.s - Math.max(0, x.minutes - 150) / 30 }))
    .sort((a, b) => b.s - a.s);
  const pick = sets[0];
  if (!pick?.set.length) return null;

  // One breakfast unless the last cook had none (they skip it) or had more.
  const keptSweets = kept.filter((r) => r.kind === "sweet");
  const wantSweets = Math.max(0, (nSweets ?? Math.min(2, before ? before.sweets : 1)) - keptSweets.length);
  const sweets = [...keptSweets, ...best("sweet", wantSweets)];

  return { mains: pick.set.map((r) => r.id), sweets: sweets.map((r) => r.id) };
}

type About = Pick<Ask, "weeks" | "weekKey" | "round" | "prefs" | "pantry">;

/** What's good about these dishes together, in plain sentences: shared work, food used up, the goal, the time. */
export function whyThese({ weeks, weekKey, round: R, prefs, pantry }: About, ids: string[]): string[] {
  const set = ids.flatMap((id) => recipeById(id) ?? []).filter((r) => r.kind === "main");
  if (!set.length) return [];
  const why: string[] = [];
  const byBase = new Map<BaseId, Recipe[]>();
  for (const r of set) {
    const b = baseOf(r);
    if (b) byBase.set(b, [...(byBase.get(b) ?? []), r]);
  }
  const shared = [...byBase].find(([, rs]) => rs.length > 1);
  if (shared) {
    const base = baseById(shared[0]).name;
    why.push(`${listWords(shared[1].map((r) => shortName(r.title)))} share the ${base.charAt(0).toLowerCase()}${base.slice(1)}.`);
  }
  const left = lastCookFresh(weeks, weekKey, R);
  const again = left ? [...new Set(set.flatMap(keysOf))].filter((k) => left.fresh.has(k)).map((k) => left.fresh.get(k)!) : [];
  if (again.length > 1) why.push(`Uses fresh food you also bought for ${left!.label}: ${listWords(again.slice(0, 3))}.`);
  const shelf = [...new Set(set.flatMap(keysOf))].filter((k) => pantryItem(k) && !pantryItem(k)!.fresh);
  const have = shelf.filter((k) => stockOf(pantry, k) !== "out").length;
  if (have >= 3) why.push(`You have ${have} of the ${shelf.length} cupboard things at home.`);
  if (prefs.goal === "lose" && set.every((r) => (macrosOf(r)?.kcal ?? 999) <= 550)) why.push("On the lighter side, for your goal.");
  if (prefs.goal === "gain" && set.every((r) => (macrosOf(r)?.protein ?? 0) >= 40)) why.push("High in protein, for your goal.");
  const portions = Math.ceil((R.days.length * 2) / set.length) * householdSize();
  const { minutes } = planSession(set.map((recipe) => ({ recipe, portions })), { burners: burnersOf(prefs) });
  return [...why.slice(0, 3), `About ${duration(minutes)} of cooking${set.length > 1 ? ", all together" : ""}.`];
}
