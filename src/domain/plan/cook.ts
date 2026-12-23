import { baseById, baseOf, type Base } from "@/domain/recipes/bases";
import { recipeById } from "@/domain/recipes/library";
import { scaleIngredients } from "@/domain/recipes/scale";
import { amountUsed, LOOSE, normUnit } from "@/domain/shop/amounts";
import { pantryItem } from "@/domain/shop/pantry";
import type { Recipe } from "@/domain/recipes/types";
import { dayName } from "./dates";
import { ingredientsIn, planSession, scaleText, type Session } from "./schedule";
import type { Cell, CookPlan, CookStep, Prefs, Round } from "./types";
import { cellKey, householdSize, needs, SLOTS, usesOf } from "./week";

/** Mains cooked today and how many portions each (meals × people). Sweets are made fresh, so they're left out. */
export function cookDishes(R: Round, cells: Record<string, Cell>): { recipe: Recipe; portions: number }[] {
  return [...usesOf(R, cells).rec]
    .map(([id, n]) => ({ recipe: recipeById(id)!, portions: n * householdSize() }))
    .filter((d) => d.recipe && d.recipe.kind !== "sweet");
}

/** A short heading for a recipe step: its first clause ("Heat the oil in a large pot"), or the fallback when there isn't one. */
export function stepTitle(step: string, fallback: string) {
  const first = step.trim().split(/(?<=[.!?;:])\s|,\s(?:then|and then|until)\s/i)[0].replace(/[.!?;:,]+$/, "").trim();
  if (!first) return fallback;
  if (first.length <= 60) return first;
  const cut = first.slice(0, 57);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 30 ? cut.lastIndexOf(" ") : 57)}…`;
}

/** The rest of a step after its title, so the heading and the text underneath don't say the same thing. */
function afterTitle(step: string, title: string) {
  if (title.endsWith("…")) return step;
  const rest = step.trim().slice(title.length).replace(/^[\s.!?;:,]+/, "").replace(/^(then|and then)\s+/i, "").trim();
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : "";
}

export const DEFAULT_BURNERS = 3;
export const burnersOf = (prefs: Prefs) => Math.min(6, Math.max(1, Math.round(Number(prefs.burners) || DEFAULT_BURNERS)));

/** What a cook plan was worked out for, so one made before the dishes changed isn't followed by mistake. */
export const planKey = (R: Round, cells: Record<string, Cell>) =>
  cookDishes(R, cells)
    .map((d) => `${d.recipe.id}:${d.portions}`)
    .sort()
    .join("|");

/** "Efo Riro is boiling", or "Party Jollof Rice has 2 things going" when one dish has two pots on. */
function meanwhileText(going: { recipe: string; doing: string }[]) {
  const by = new Map<string, string[]>();
  for (const o of going) by.set(o.recipe, [...(by.get(o.recipe) ?? []), o.doing]);
  return [...by].map(([r, doing]) => `${shortName(r)} ${doing.length > 1 ? `has ${doing.length} things going` : `is ${doing[0]}`}`).join(" · ");
}

/** A dish's name short enough for a label: "Party Jollof Rice with Chicken" becomes "Party Jollof Rice". */
export const shortName = (title: string) => title.split(/ with | \(|,/)[0].trim();

/** Everything the mains need, across dishes, in the amounts the cooking uses. */
function gatherList(R: Round, cells: Record<string, Cell>): NonNullable<CookStep["list"]> {
  const mains = Object.fromEntries(Object.entries(cells).flatMap(([k, c]) => (recipeById(c.r)?.kind === "main" ? [[k, { r: c.r }]] : [])));
  return needs(R, mains)
    .map((l) => ({ name: pantryItem(l.key)?.name ?? l.name, amount: amountUsed(l.amounts), fresh: pantryItem(l.key)?.fresh ?? true }))
    .sort((a, b) => Number(b.fresh) - Number(a.fresh) || a.name.localeCompare(b.name))
    .map(({ name, amount }) => ({ name, amount }));
}

const PEEL = [
  { name: "Onions", match: /^(red |white |yellow )?onions?$/i },
  { name: "Garlic", match: /^garlic( cloves?)?$/i },
  { name: "Ginger", match: /^(fresh )?ginger$/i },
];

/** Onions, garlic and ginger that more than one dish needs: peel them in one go, split by dish. */
function peelList(dishes: { recipe: Recipe; portions: number }[]): NonNullable<CookStep["list"]> {
  return PEEL.flatMap(({ name, match }) => {
    const from = dishes.flatMap(({ recipe: r, portions }) =>
      r.ingredients
        .filter((i) => i.qty != null && match.test(i.name.trim()) && normUnit(i.unit) !== LOOSE)
        .map((i) => `${amountUsed(new Map([[normUnit(i.unit), (Number(i.qty) * portions) / (r.servings || 1)]]))} for ${shortName(r.title)}`),
    );
    return from.length > 1 ? [{ name, amount: "", note: from.join(" · ") }] : [];
  });
}

const GATHER_MINUTES = 5;

/** One order for every dish, worked out here from the recipes' own steps. Also returns the session, for the timeline. */
export function togetherPlan(R: Round, cells: Record<string, Cell>, burners: number): { plan: CookPlan; session: Session; lead: number } {
  const dishes = cookDishes(R, cells);
  const session = planSession(dishes, { burners });
  const peel = dishes.length > 1 ? peelList(dishes) : [];
  const first: CookStep[] = [
    { title: "Get everything out", detail: "Tick things off as they reach the counter.", appliance: "Prep", recipe: "All", minutes: null, meanwhile: null, list: gatherList(R, cells) },
    ...(peel.length ? [{ title: "Peel once for every dish", detail: "Keep each dish’s share in its own pile.", appliance: "Prep", recipe: "All", minutes: null, meanwhile: null, list: peel }] : []),
  ];
  const lead = first.length;
  first.forEach((s, i) => (s.left = session.minutes + GATHER_MINUTES * (lead - i)));
  const steps = session.slots.map((s, i): CookStep => {
    const { recipe, portions } = dishes[s.dish];
    const title = stepTitle(s.text, recipe.title);
    // "Chicken" or "Keep the stock" on its own doesn't say what to do, so the whole step is shown instead.
    const thin = /^([\w-]+|keep the stock)$/i.test(title);
    const cut = title.endsWith("…") || thin;
    // What's looking after itself while this step is done, in plain words.
    const going = session.slots.slice(0, i).filter((o) => o.wait && o.end > s.start && o.free <= s.start && !s.needs.includes(session.slots.indexOf(o)));
    return {
      title: cut ? "" : title,
      detail: thin ? s.text : afterTitle(s.text, title),
      appliance: s.appliance,
      recipe: recipe.title,
      minutes: s.timed ? s.wait : null,
      ...(s.wait ? { waits: true } : {}),
      ...(s.wait && !s.timed ? { about: s.wait } : {}),
      left: session.minutes - s.start,
      meanwhile: going.length ? meanwhileText(going) : null,
      needs: s.needs.filter((n) => session.slots[n].wait).map((n) => ({ step: n + lead, dish: shortName(session.slots[n].recipe), doing: session.slots[n].doing })),
      uses: usesFor(s.text, recipe, portions),
    };
  });
  return {
    plan: {
      minutes: session.minutes + GATHER_MINUTES * lead,
      steps: [...first, ...steps],
      storeTips: session.keeping.map((k) => `${shortName(k.recipe)}: ${k.text.charAt(0).toLowerCase()}${k.text.slice(1)}`),
      ordered: true,
    },
    session,
    lead,
  };
}

/** What a dish-at-a-time session would take, counting the same getting-ready time for each dish. */
export const oneByOneMinutes = (s: Session, dishes: number) => s.oneByOne + GATHER_MINUTES * dishes;

/** The step's ingredients with amounts for this cook. */
function usesFor(text: string, r: Recipe, portions: number): NonNullable<CookStep["uses"]> {
  const named = ingredientsIn(text, r);
  const rows = scaleIngredients(named, r.servings, portions);
  return rows.flatMap((x, i) => {
    if (!x.amount || named[i].qty == null) return [];
    const steps = r.steps.filter((s) => ingredientsIn(s, r).includes(named[i])).length;
    return [{ name: x.name, amount: x.amount.split(",")[0], shared: steps > 1 }];
  });
}

/** Each recipe's own steps, one dish after another. */
export function fallbackPlan(R: Round, cells: Record<string, Cell>): CookPlan {
  const steps = cookDishes(R, cells).flatMap(({ recipe: r, portions }): CookStep[] => [
    {
      title: `Get out what ${r.title} needs`,
      detail: "Tick things off as they reach the counter.",
      appliance: "Prep",
      recipe: r.title,
      minutes: null,
      meanwhile: null,
      list: scaleIngredients(r.ingredients, r.servings, portions),
    },
    ...r.steps.map((raw, i): CookStep => {
      const step = scaleText(raw, portions / (r.servings || 1));
      const title = stepTitle(step, i === 0 ? `Start the ${r.title}` : `Step ${i + 1}`);
      // A long first clause would be cut off and then repeated in full, so such a step has no heading.
      const cut = title.endsWith("…");
      return { title: cut ? "" : title, detail: afterTitle(step, title), appliance: "", recipe: r.title, minutes: null, meanwhile: null, uses: usesFor(raw, r, portions) };
    }),
  ]);
  return { minutes: null, steps, storeTips: [], ordered: false };
}

/** Shape-check the AI's plan. Throws if there's nothing usable. */
export function planFromAi(d: unknown): CookPlan {
  const x = d as { minutes?: unknown; steps?: unknown; storeTips?: unknown };
  if (!x || !Array.isArray(x.steps) || !x.steps.length) throw new Error("shape");
  return {
    minutes: Number(x.minutes) || null,
    steps: (x.steps as Record<string, unknown>[]).map((s) => ({
      title: String(s.title ?? ""),
      detail: String(s.detail ?? ""),
      appliance: String(s.appliance ?? ""),
      recipe: String(s.recipe ?? ""),
      minutes: Number(s.minutes) || null,
      meanwhile: s.meanwhile ? String(s.meanwhile) : null,
    })),
    storeTips: Array.isArray(x.storeTips) ? x.storeTips.map(String) : [],
    ordered: true,
  };
}

/** Meals within two days of cooking keep in the fridge; later ones go in the freezer. */
export const goesInFreezer = (R: Round, day: number) => day - R.cook > 2;

/** Meals within two days of cooking go in the fridge; later ones go in the freezer. */
export function storePlan(R: Round, cells: Record<string, Cell>, weekStart: Date) {
  return cookDishes(R, cells).map(({ recipe }) => {
    const fridge: string[] = [];
    const freezer: string[] = [];
    const sides = new Set<string>();
    for (const d of R.days)
      for (const s of SLOTS) {
        const c = cells[cellKey(d, s.id)];
        if (c?.r !== recipe.id) continue;
        if (c.base) sides.add(c.base.toLowerCase());
        (goesInFreezer(R, d) ? freezer : fridge).push(`${dayName(weekStart, d)} ${s.label.toLowerCase()}`);
      }
    return { recipe, fridge, freezer, sides: [...sides] };
  });
}

/** Bases two or more of today's dishes share, so the cook can make each once. */
export function sharedBases(recipes: Recipe[]): { base: Base; dishes: string[] }[] {
  const by = new Map<string, string[]>();
  for (const r of recipes) {
    const b = baseOf(r);
    if (b) by.set(b, [...(by.get(b) ?? []), r.title]);
  }
  return [...by].filter(([, d]) => d.length > 1).map(([b, dishes]) => ({ base: baseById(b as Base["id"]), dishes }));
}

/** What to store apart so it stays crisp or fresh, or null. */
export function keepApart(r: Recipe): string | null {
  const names = r.ingredients.map((i) => i.name.toLowerCase());
  const crisp = /crispy|fried chicken|suya|akara/i.test(r.title);
  const fresh = names.some((n) => /cucumber|watercress|lettuce/.test(n));
  if (crisp && fresh) return "Keep the salad in its own container, and reheat the rest in the oven or air fryer, not the microwave, so it stays crisp.";
  if (crisp) return "Store it apart from any sauce or rice, and reheat it in the oven or air fryer, not the microwave, so it stays crisp.";
  if (fresh) return "Keep the cucumber and other raw bits in their own container. They go watery if packed with hot food.";
  return null;
}

/** Dishes whose method needs starting the day before (an overnight marinade or soak). */
export function startTheDayBefore(recipes: Recipe[]): string[] {
  return recipes.filter((r) => r.steps.some((s) => /overnight|the night before|the day before/i.test(s))).map((r) => r.title);
}
