import table from "@/data/nutrition.json";
import { LOOSE, normUnit } from "@/domain/shop/amounts";
import { pantryItems, pantryMatch } from "@/domain/shop/pantry";
import type { Ingredient, Macros, Recipe } from "./types";

/**
 * Calories and macros estimated from a recipe's ingredients, so every recipe has numbers: the library, ones saved
 * from posts, and ones typed in. Each ingredient is matched to the pantry, its amount turned into grams, and the
 * per-100 g figures in data/nutrition.json added up and divided by the recipe's portions.
 *
 * Numbers a post states itself always win; these are labelled "about".
 */

type Per100 = { kcal: number; protein: number; fat: number; carbs: number };
const PER100 = (table as { items: Record<string, Per100> }).items;

/** Grams of the part you eat, for one of each counted item. Typical sizes in a Nigerian market or a supermarket. */
const EACH: Record<string, number> = {
  onions: 110, tomatoes: 90, tatashe: 120, "bell-peppers": 120, "green-bell-peppers": 120, "scotch-bonnet-rodo": 10,
  garlic: 5, ginger: 15, carrots: 60, cucumbers: 300, limes: 45, "lemon-juice": 30, potatoes: 170, "sweet-potatoes": 130,
  plantain: 180, bananas: 118, yam: 500, eggs: 50, "egg-whites": 33, "chicken-thighs": 110, "chicken-breast": 200,
  "chicken-wings": 50, "turkey-wings": 150, bread: 28, "spring-onions": 15, cabbage: 900, "seasoning-cubes": 4,
  "bay-leaf": 0.2, "pineapple-slices": 80, "fresh-coriander": 2, "scent-leaves": 1, ugu: 100, spinach: 30,
};
/** Grams in a clove, a bulb, a thumb of ginger, a bunch of leaves and so on. */
const UNIT_G: Record<string, number> = { clove: 5, thumb: 15, slice: 28, cube: 4, leaf: 1, sprig: 1, bunch: 100, handful: 30, scoop: 30, packet: 1, stalk: 40, pinch: 0.4, can: 400, rack: 800, piece: 0 };

/** Grams per ml, for spoons and cups. Anything not listed is treated like water. */
const DENSITY: [RegExp, number][] = [
  [/oil|butter|spray/, 0.92], [/flour|starch|cocoa|powder|cornflakes|oats/, 0.5], [/sugar|sweetener/, 0.85],
  [/honey|syrup|condensed/, 1.4], [/rice|garri|semo|egusi|beans|peas|peanut|cashew|seeds/, 0.8],
  [/salt|baking soda|baking powder/, 1.2], [/paprika|pepper|cumin|curry|spice|seasoning|cinnamon|nutmeg|thyme|oregano|parsley|rosemary|masala|chil/, 0.45],
  [/mayonnaise|peanut butter|paste|ketchup|sauce|gochujang/, 1.1],
];
const ML: Record<string, number> = { ml: 1, l: 1000, tsp: 5, tbsp: 15, cup: 240 };
const G: Record<string, number> = { g: 1, kg: 1000, oz: 28.35, lb: 453.6 };

/** Cooked weight of a grain, per 100 g, for "600 g cooked rice". USDA SR Legacy 168878 and 169737. */
const COOKED: [RegExp, Per100][] = [
  [/rice/, { kcal: 130, protein: 2.7, fat: 0.3, carbs: 28.2 }],
  [/spaghetti|macaroni|pasta|noodle/, { kcal: 158, protein: 5.8, fat: 0.9, carbs: 30.9 }],
];

/** Bone and skin you don't eat, for cuts that are sold with them. */
const EDIBLE: Record<string, number> = { "bone-in-goat-meat": 0.75, "chicken-wings": 0.7, "turkey-wings": 0.7 };

/** The pantry item an ingredient is, by exact name first, then the longest pantry name inside it ("boneless chicken thighs"). */
const NAMES = pantryItems()
  .map((p) => ({ id: p.id, words: p.name.toLowerCase().replace(/\s*\([^)]*\)/g, "") }))
  .sort((a, b) => b.words.length - a.words.length);
function itemId(name: string): string | undefined {
  const exact = pantryMatch(name)?.id;
  if (exact) return exact;
  const n = name.toLowerCase();
  return NAMES.find((p) => n.includes(p.words) || n.includes(p.words.replace(/s$/, "")))?.id;
}

/** Grams of one ingredient line, or null when its amount can't be weighed. */
export function gramsOf(i: Ingredient): number | null {
  const id = itemId(i.name);
  const q = i.qty == null ? NaN : Number(i.qty);
  const u = normUnit(i.unit ?? "");
  if (u === LOOSE || Number.isNaN(q)) return null;
  const edible = (id && EDIBLE[id]) || 1;
  if (u in G) return q * G[u] * edible;
  if (u in ML) {
    const n = i.name.toLowerCase();
    return q * ML[u] * (DENSITY.find(([re]) => re.test(n))?.[1] ?? 1);
  }
  if (u && UNIT_G[u]) return q * UNIT_G[u];
  // A count ("6 tatashe", "2 medium onions") or "pieces" of something.
  const each = id ? EACH[id] : undefined;
  return each ? q * each * (u === "piece" || !u ? 1 : 1) : null;
}

export type Estimate = Macros & { estimated: true; /** Share of the recipe's weight that could be counted, 0–1. */ covered: number };

/** At least this much of the recipe's weight has to be counted before a number is shown. */
const MIN_COVERED = 0.8;

/** Per-portion estimate, or null when too little of the recipe can be weighed or matched. */
export function estimateMacros(r: Pick<Recipe, "ingredients" | "servings"> & { steps?: string[] }): Estimate | null {
  let kcal = 0, protein = 0, fat = 0, carbs = 0, known = 0, total = 0;
  const portions = r.servings || 1;
  const fried = /deep[- ]?fr|fry (them|it|the \w+) (in|until)|hot oil/i.test((r.steps ?? []).join(" "));
  for (const i of r.ingredients) {
    if (/^water$/i.test(i.name.trim())) continue;
    let g = gramsOf(i);
    const id = itemId(i.name);
    const item = id ? pantryItems().find((p) => p.id === id) : undefined;
    // Meat, fish, beans, rice, yam and the like with no amount: the main part of the dish can't be counted, so give no number.
    if (g == null) {
      if (item && (item.group === "Protein" || item.group === "Carbs")) return null;
      continue;
    }
    // Oil for deep frying: most of it stays in the pan. Count about 15% as absorbed.
    if (fried && /\boil\b/i.test(i.name) && g / portions > 35) g *= 0.15;
    const cooked = /cooked/i.test(i.unit ?? "") ? COOKED.find(([re]) => re.test(i.name.toLowerCase()))?.[1] : undefined;
    const n = cooked ?? (id ? PER100[id] : undefined);
    total += g;
    if (!n) continue;
    known += g;
    kcal += (n.kcal * g) / 100;
    protein += (n.protein * g) / 100;
    fat += (n.fat * g) / 100;
    carbs += (n.carbs * g) / 100;
  }
  if (!total || known / total < MIN_COVERED) return null;
  const p = portions;
  return {
    kcal: Math.round(kcal / p / 10) * 10,
    protein: Math.round(protein / p),
    fat: Math.round(fat / p),
    carbs: Math.round(carbs / p),
    estimated: true,
    covered: Math.round((known / total) * 100) / 100,
  };
}

/** What a post states, or else the estimate. `estimated` tells the screen to say "about". */
export function macrosOf(r: Recipe): (Macros & { estimated?: boolean }) | null {
  if (r.macros && (r.macros.kcal || r.macros.protein)) return r.macros;
  // Plans read this for every meal on every render; a recipe object doesn't change, so work it out once.
  if (!memo.has(r)) memo.set(r, estimateMacros(r));
  return memo.get(r)!;
}
const memo = new WeakMap<Recipe, Estimate | null>();

type Side = Macros & { grams: number };
const SIDES = (table as unknown as { sides: Record<string, Side> }).sides;
/** Other names people type for the same side. */
const SIDE_ALIASES: [RegExp, string][] = [
  [/^eba$|garri|gari/, "Garri"], [/dodo|fried plantain|plantain/, "Plantain"], [/^white rice$|boiled rice/, "Rice"], [/boiled yam/, "Yam"],
  [/fries|chips/, "Chips"], [/^swallow$/, "Garri"], [/semovita|semolina/, "Semo"], [/tortilla|wrap/, "Wraps"],
];

/** One person's portion of a side, as eaten ("Yam" → 200 g boiled yam, 264 kcal). Null for a side we have no figures for. */
export function sideMacros(name: string): Side | null {
  const n = name.trim().toLowerCase();
  const key = Object.keys(SIDES).find((k) => k.toLowerCase() === n) ?? SIDE_ALIASES.find(([re]) => re.test(n))?.[1];
  return key ? SIDES[key] : null;
}
