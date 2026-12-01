import data from "@/data/starter-library.json";

export type Stock = "have" | "low" | "out";
export type PantryItem = { id: string; name: string; group: string; fresh: boolean };

export const GROUPS = ["Protein", "Dairy", "Carbs", "Produce", "Fats & oils", "Baking", "Spices", "Sauces", "Other"];

/** The order lists are shown in: fresh food first, then the aisles you walk to last. */
export const SHOP_ORDER = ["Produce", "Protein", "Dairy", "Carbs", "Fats & oils", "Baking", "Spices", "Sauces", "Other"];

/** A group name the app knows, or "Other". */
export const groupOf = (g?: string) => (g && SHOP_ORDER.includes(g) ? g : "Other");

const items = (data as unknown as { pantry: PantryItem[] }).pantry;
const byId = new Map(items.map((p) => [p.id, p]));

export const pantryItems = () => items;
export const pantryItem = (id: string) => byId.get(id);

const byName = new Map(items.map((p) => [p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""), p]));

/** Finds the pantry item a typed name means ("Eggs", "egg", "olive oil"), or undefined. */
export function pantryMatch(name: string): PantryItem | undefined {
  const k = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return byId.get(k) ?? byId.get(k.replace(/s$/, "")) ?? byId.get(`${k}s`) ?? byName.get(k) ?? byName.get(k.replace(/s$/, "")) ?? byName.get(`${k}s`);
}

/**
 * Other names for the same pantry item, as people write them in their own recipes. These are the same thing, so a
 * recipe that says "red oil" shares a shopping-list line, an At home status and its swaps with palm oil.
 */
const SAME: [RegExp, string][] = [
  [/red oil|palm ?oil/, "palm-oil"],
  [/maggi|knorr|bouillon cube|stock cube|seasoning cube|onga|royco/, "seasoning-cubes"],
  [/\bgoat( meat)?\b/, "bone-in-goat-meat"],
  [/irish potato/, "potatoes"],
  [/honey beans|oloyin|brown beans/, "brown-beans-oloyin"],
  [/^beans$|black[- ]eyed|white beans|^ewa\b/, "black-eyed-beans"],
  [/groundnut oil|^oil$|cooking oil|sunflower oil|canola oil/, "vegetable-oil"],
  [/tomato (puree|paste)|^gino\b|tin tomato/, "tomato-paste"],
  [/mixed veg|veg(etable)? mix|frozen veg/, "frozen-mixed-vegetables"],
  [/^rodo$|scotch bonnet|habanero/, "scotch-bonnet-rodo"],
  [/^ata ?rodo$|^shombo$/, "tatashe"],
];

/** Pantry names, longest first, with what's in brackets dropped ("Brown beans (oloyin)" → "brown beans"). */
const PHRASES = items.map((p) => ({ p, words: p.name.toLowerCase().replace(/\s*\([^)]*\)/g, "") })).sort((a, b) => b.words.length - a.words.length);
const hasPhrase = (n: string, w: string) => new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?($|[^a-z])`).test(n);

/**
 * The pantry item an ingredient in someone's own recipe is. The exact name first, then another name for the same thing,
 * then a pantry name inside it that holds the ingredient's last word, since that's the thing itself: "boneless chicken
 * thighs" is chicken thighs, "honey beans" is beans and not honey, "beef stock" is not beef.
 */
export function pantryFor(name: string): PantryItem | undefined {
  const exact = pantryMatch(name);
  if (exact) return exact;
  const n = name.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const same = SAME.find(([re]) => re.test(n))?.[1];
  if (same) return byId.get(same);
  const last = n.split(" ").at(-1)?.replace(/s$/, "") ?? "";
  if (!last) return undefined;
  return PHRASES.find(({ words }) => (hasPhrase(n, words) || hasPhrase(n, words.replace(/s$/, ""))) && words.includes(last))?.p;
}

export const stockOf = (statuses: Record<string, Stock>, id: string): Stock => statuses[id] ?? "out";

export const NEXT_STOCK: Record<Stock, Stock> = { have: "low", low: "out", out: "have" };
export const STOCK_LABEL: Record<Stock, string> = { have: "Have", low: "Low", out: "Out" };

/**
 * A best guess at the food type of something typed into the list that isn't in the pantry.
 * Phrases are checked first ("black pepper" is a spice, "bell pepper" is produce), then single words.
 * Anything it doesn't know stays under Other, which is also right for non-food.
 */
const WORDS: [string, string[]][] = [
  ["Spices", ["black pepper", "white pepper", "paprika", "cumin", "turmeric", "curry", "cinnamon", "nutmeg", "cardamom", "seasoning", "maggi", "knorr", "bouillon", "stock cube", "salt", "oregano", "rosemary", "thyme", "bay leaf", "bay leaves", "spice", "masala", "cayenne"]],
  ["Sauces", ["sauce", "ketchup", "mayonnaise", "mayo", "mustard", "vinegar", "soy", "gochujang", "sriracha", "tomato paste", "paste", "honey", "jam", "syrup", "dressing", "relish"]],
  ["Fats & oils", ["oil", "ghee", "margarine", "lard", "shortening"]],
  ["Baking", ["flour", "sugar", "yeast", "baking", "cocoa", "vanilla", "custard", "icing", "sprinkles", "cornstarch", "cornflour"]],
  ["Dairy", ["milk", "cheese", "cheddar", "mozzarella", "parmesan", "yoghurt", "yogurt", "butter", "cream", "egg"]],
  ["Protein", ["chicken", "beef", "pork", "lamb", "goat", "turkey", "fish", "tilapia", "salmon", "tuna", "sardine", "prawn", "shrimp", "crab", "sausage", "bacon", "ham", "mince", "steak", "liver", "tofu", "gizzard", "meat"]],
  ["Carbs", ["rice", "bread", "pasta", "spaghetti", "noodle", "yam", "garri", "semo", "oat", "cereal", "couscous", "quinoa", "tortilla", "wrap", "cornflake", "fufu", "amala", "beans", "potato", "macaroni"]],
  ["Produce", ["tomato", "onion", "pepper", "garlic", "ginger", "carrot", "cabbage", "lettuce", "cucumber", "spinach", "ugu", "vegetable", "plantain", "banana", "apple", "orange", "lemon", "lime", "mango", "pineapple", "avocado", "mushroom", "broccoli", "cauliflower", "celery", "parsley", "basil", "mint", "coriander", "scallion", "chilli", "chili", "okra", "pumpkin", "berry", "berries", "grape", "watermelon", "fruit", "herb", "zucchini", "courgette", "corn", "pea", "kale"]],
];

export function guessGroup(name: string): string {
  const text = ` ${name.toLowerCase().replace(/[^a-z ]+/g, " ")} `;
  const singular = (w: string) => w.replace(/(ies)$/, "y").replace(/(es|s)$/, "");
  const words = new Set(text.split(" ").filter(Boolean).flatMap((w) => [w, singular(w)]));
  for (const [group, list] of WORDS)
    for (const k of list) if (k.includes(" ") ? text.includes(` ${k}`) : words.has(k)) return group;
  return "Other";
}

/** The icon shown beside each shopping group's heading. */
export const GROUP_ICON = {
  Produce: "produce",
  Protein: "protein",
  Dairy: "dairy",
  Carbs: "carbs",
  "Fats & oils": "oil",
  Baking: "baking",
  Spices: "spices",
  Sauces: "sauces",
  Other: "other",
} as const satisfies Record<string, string>;
