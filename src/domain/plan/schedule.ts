import type { Recipe } from "@/domain/recipes/types";
import { formatQty } from "@/domain/recipes/scale";
import { pantryFor } from "@/domain/shop/pantry";

/**
 * One cooking order for several dishes, worked out on the phone from the recipes' own words: no account, no network.
 *
 * Each recipe step is read into tasks. A task has hands-on minutes, then sometimes a wait (a pot simmering, a tray in the
 * oven). The cook is one person, so hands-on work never overlaps; waits do, as long as there's a burner, oven or air
 * fryer free. Times come from the recipe where it gives them and are ordinary kitchen guesses where it doesn't, so every
 * total shown to people is "about".
 */

export type Appliance = "Prep" | "Stove" | "Oven" | "Air fryer" | "Microwave" | "Fridge" | "Counter";

export type Task = {
  recipe: string;
  text: string;
  appliance: Appliance;
  /** Minutes the cook is busy with it. */
  hands: number;
  /** Minutes it then looks after itself. 0 when it's hands-on to the end. */
  wait: number;
  /** The recipe gives the time for the wait, so it's worth a timer. */
  timed: boolean;
  /** What it's doing while it waits: "simmering", "in the oven". */
  doing: string;
  /** Tasks (by index in this dish) that must be finished, waits included, before this one starts. */
  after: number[];
};

/** What the method says about keeping the dish, rather than cooking it ("Freezes well."). */
export type Method = { tasks: Task[]; keeping: string[] };

export type Slot = Task & {
  dish: number;
  /** Its place in its own dish. */
  index: number;
  /** Minutes from the start of the session. */
  start: number;
  /** When the hands-on part ends, and when the wait after it ends. */
  free: number;
  end: number;
  /** Positions in the session of the waits this one needs finished. */
  needs: number[];
};

export type Session = {
  slots: Slot[];
  /** The whole session, and what it would take one dish after another. */
  minutes: number;
  oneByOne: number;
  /** What each recipe says about keeping and reheating, by dish title. */
  keeping: { recipe: string; text: string }[];
};

/* ---------- Reading a step ---------- */

const NUM = String.raw`(\d+(?:\.\d+)?)`;
// "25–30 minutes", "1.5 to 2 hours", "10 mins"
const TIME = new RegExp(String.raw`${NUM}(?:\s*(?:[–-]|to)\s*${NUM})?[\s-]*(minutes?|mins?|min|hours?|hrs?|seconds?|secs?)\b`, "gi");

type Found = { at: number; to: number; minutes: number };

/** Every cooking time in the text, in order. Times that aren't about this cook ("reheat for 3 minutes") are left out. */
export function timesIn(text: string): Found[] {
  const out: Found[] = [];
  // "at least an hour", "half an hour"
  const words = text.match(/\b(half )?an hour\b/i);
  if (words) out.push({ at: words.index!, to: words.index! + words[0].length, minutes: words[1] ? 30 : 60 });
  for (const m of text.matchAll(TIME)) {
    const before = text.slice(0, m.index).toLowerCase();
    const clause = before.slice(Math.max(before.lastIndexOf(". "), before.lastIndexOf("; ")) + 1);
    if (/\b(every|changed)\s*(the\s*)?$/.test(clause) || /\breheat/.test(clause)) continue;
    // "or air fry at 200°C for 7–8 minutes": another way of doing the same thing, not more of it.
    if (out.length && /(,|\bor\b)[^,.;]*\bor\b[^.;]*$|\bor (in|air|the|grill|bake)\b[^.;]*$/.test(clause)) continue;
    // A long marinade gives a range because longer is better, not because it's needed: plan for the shortest.
    const n = Number(/\b(marinat|soak)/.test(clause) ? m[1] : (m[2] ?? m[1]));
    const unit = m[3].toLowerCase();
    out.push({ at: m.index, to: m.index + m[0].length, minutes: /^h/.test(unit) ? n * 60 : /^s/.test(unit) ? n / 60 : n });
  }
  return out;
}

/** Work that needs you at the pan even though it has a time on it. */
const ATTENDED = /\b(stir[- ]?fry|toss(ing)? (and|on)|whisk|knead|sear|saut[eé]|brown|flip constantly|stirring (often|constantly|all the time)|bleach|a minute (each|a) side|deep fry|pan[- ]fry|scramble)\b/i;
/** Work that carries on without you. */
const UNATTENDED = /\b(boil|simmer|bake|roast|steam|air[- ]?fry(er)?|braise|stew|parboil|marinate|soak|rest|chill|freeze|freezer|fridge|set aside for|let sit|leave|cover(ed)?|for the last|cook (covered|on (low|medium))|cook the (yam|rice|oats)|rice cooking|rice cooker|microwave|oven|reduce)\b/i;

function applianceOf(t: string): Appliance {
  const inPan = /\b(pan[- ]?sear|in a (hot |large )?pan|in a little oil|in the (same )?pan|blend or roast)\b/i.test(t);
  if (/\bair[- ]?fry(er)?\b/i.test(t) && !/^pan fry/i.test(t)) return "Air fryer";
  if (!inPan && /\b(oven|bake|roast|broil)\b/i.test(t)) return "Oven";
  if (/\bmarinat\w* (in|for|briefly)|\bmarinate\b|\bsoak|\bin the fridge|\bfreezer?\b|\bchill\b|\bleave for at least\b/i.test(t)) return "Fridge";
  if (/\bmicrowave\b/i.test(t)) return "Microwave";
  if (/\b(boil|simmer|fry|heat (the|a|oil)|saut|sear|grill|brown the|pan|pot|wok|stove|steam|parboil|cook|cooking(?! (spray|day))|toast|melt|reduce)\b/i.test(t)) return "Stove";
  if (/\b(rest|let sit|leave|cool)\b/i.test(t)) return "Counter";
  return "Prep";
}

function doingOf(t: string, a: Appliance): string {
  if (a === "Air fryer") return "in the air fryer";
  if (a === "Oven") return "in the oven";
  if (/\bmarinat|\bleave for at least/i.test(t)) return "marinating";
  if (/\bsoak/i.test(t)) return "soaking";
  if (/\bfreez/i.test(t)) return "in the freezer";
  if (a === "Fridge") return "in the fridge";
  if (/\bsteam/i.test(t)) return "steaming";
  if (/\bsimmer/i.test(t)) return "simmering";
  if (/\bboil/i.test(t)) return "boiling";
  if (a === "Counter" || /\b(let sit|rest)\b/i.test(t)) return "resting";
  if (/\bfry\b/i.test(t)) return "frying gently";
  return "cooking";
}

/** Untimed cooking that still takes a while, by what's being cooked. Ordinary kitchen figures, always shown as "about". */
function guessWait(t: string): number {
  // "Once the goat is tender, pour in…" is about the wait before it, not a new one.
  if (/^(once|when)\b/i.test(t)) return 0;
  if (/\b(until|till) (the )?(meat|goat|beef|it).{0,24}tender|\bcook until tender|\bbeef.{0,60}\buntil tender/i.test(t)) return /goat/i.test(t) ? 60 : 40;
  if (/\bgoat\b.{0,60}\btender/i.test(t)) return 60;
  if (/\b(start the rice|cook (the )?(\w+ )?rice|cook it in the water|rice is tender|parboil the rice)\b/i.test(t)) return 20;
  if (/\bboil\w* (it )?down|\breduced?\b.*\buntil|until (most of )?the water is gone|until thick/i.test(t)) return 12;
  if (/\bair[- ]?fry(er)?\b/i.test(t)) return 15;
  if (/\bbatches\b|\bin a little oil\b/i.test(t)) return 0;
  if (/\b(bake|roast|grill)\b/i.test(t)) return 25;
  if (/\bsimmer\b/i.test(t)) return 10;
  if (/\bmarinate briefly\b/i.test(t)) return 10;
  return 0;
}

function guessHands(t: string, a: Appliance): number {
  // Frying in batches keeps you at the pan for a good while.
  if (/\bdeep fry\b|\bbatches\b/i.test(t)) return 15;
  const words = t.split(/\s+/).length;
  const base = a === "Prep" ? 4 : a === "Counter" ? 2 : /\b(cooked through|golden|browned|crispy)\b/i.test(t) ? 8 : 3;
  // Longer instructions ask for more doing: a minute for every ten words or so.
  return Math.min(12, Math.max(base, Math.round(words / 9) + 2));
}

/** Steps that only say to cool, portion or serve. The last screen of cook day already does that job. */
const ONLY_FINISH = /^(cool|serve|drain and serve|portion|store|keep in|eat|adjust|season and portion|divide (rice|the|between)|pair it|garnish|top with|freezes|to reheat|slice once cool|rest briefly, then slice)\b/i;
const ADVICE = /^(eat as is|serve (hot|with|over|on)|store in|keep in|freezes|pair it|to reheat|to freeze|the post only)\b/i;

const NEW_JOB = /\b(fry|dice|cut|slice|drain|add|mash|blend|stir|grill|roast|bake|shred|remove|toss|spread|chop|melt|coat)\b/i;

/** The food a step is about, in its own word ("gizzards"), so the second half of a split step still says what it means. */
const SUBJECT = /\b(chicken|beef|goat|turkey|steaks?|ribs|gizzards?|lamb|pork|fish|beans|rice|yam|plantain)\b/i;

/** "Boil for 20 minutes, keep the stock, then air fry" is two jobs with a wait between them. Split after the first real wait. */
function splitAtWait(step: string): string[] {
  const timed = timesIn(step).find((f) => {
    const clause = step.slice(Math.max(step.lastIndexOf(". ", f.at), 0), f.to);
    return f.minutes >= 8 && UNATTENDED.test(clause) && !ATTENDED.test(clause);
  });
  // "Boil the beef until tender, then fry it" has no time, but it's just as much of a wait.
  const tender = /\b(boil|cook|simmer)\b[^.;]*?\buntil tender(?=, then )/i.exec(step);
  const to = timed?.to ?? (tender ? tender.index + tender[0].length : -1);
  if (to < 0) return [step];
  const rest = step.slice(to);
  const cut = rest.search(/\. (?=[A-Z])|, (?=(keep|then|and then)\b)/);
  if (cut < 0) return [step];
  const head = step.slice(0, to + cut).trim();
  const tail = rest.slice(cut).replace(/^[.,;\s]+/, "").replace(/^(and )?then\s+/i, "");
  // "Keep the stock." or "Let the bottom catch a little." belongs with the wait, not after it.
  if (!NEW_JOB.test(tail)) return [step];
  const about = SUBJECT.exec(head)?.[0];
  const said = about && !SUBJECT.test(tail) ? `${about.charAt(0).toUpperCase()}${about.slice(1).toLowerCase()}: ${tail.charAt(0).toLowerCase()}${tail.slice(1)}` : tail.charAt(0).toUpperCase() + tail.slice(1);
  return [`${head.replace(/[.,;\s]+$/, "")}.`, ...splitAtWait(said)];
}

/* ---------- What waits for what ---------- */

const MEATS = new Set(["chicken", "beef", "goat", "turkey", "lamb", "pork", "steak", "steaks", "ribs", "gizzard", "gizzards", "meat"]);
/** In nearly every step of nearly every dish, so sharing one says nothing about two steps being linked. */
const EVERYWHERE = /\b(onions?|garlic|ginger|salt|oil|butter|seasoning|cubes?|curry|thyme|sugar|honey|flour|cornstarch|cornflour|powder|paprika|cumin|coriander|sauce|vinegar|spice|black pepper|cameroon|bay|water|crayfish|yoghurt|yogurt|cayenne|chilli|chili|ketchup|mustard|lemon|lime|cinnamon|vanilla)\b/i;

/** The foods a step handles: the recipe's own ingredients, plus what they turn into (stock, reduced pepper). */
function foodsIn(t: string, r: Recipe): Set<string> {
  const s = t.toLowerCase();
  const out = new Set(ingredientsIn(t, r).filter((i) => !EVERYWHERE.test(i.name)).map((i) => slugOf(i.name)));
  for (const w of [...MEATS, "rice", "beans", "yam", "plantain", "potatoes", "spaghetti", "batter"]) if (new RegExp(`\\b${w}\\b`).test(s)) out.add(MEATS.has(w) ? "meat" : w);
  if (/\b(stock|broth)\b/.test(s)) out.add("meat");
  if (/\b(tatashe|scotch bonnet|bell peppers?|green peppers|(blended|reduced) pepper|pepper mix|pepper sauce)\b/.test(s)) out.add("pepper");
  // Something made in one step and used in another: the glaze has to be mixed before it's poured.
  for (const m of s.matchAll(/\b(?:the|a|an|into|make)\s+(?:(?!tomato|soy|oyster|chili|chilli)[a-z]+\s+){0,2}(sauce|glaze|marinade|rub|slurry|batter|coating|dressing|paste|salad)\b/g)) out.add(`made:${m[1]}`);
  return out;
}
const slugOf = (n: string) => n.toLowerCase().replace(/[^a-z]+/g, "-");

/** The step without an opening "While the oven works," so what it asks for comes first. */
const core = (t: string) => t.replace(/^(while|as|meanwhile)\b[^,]*,\s*/i, "").replace(/^(optional |for the )?[a-z ]{3,24}: /i, "");

// A step that can open a job of its own, rather than carrying on with what's in the pan.
const OPENS = /^(blend|chop|slice|dice|cube|peel|grate|whisk|mix|make|mince|wash|rinse|pick and wash|cut|heat|fry|toast|start|cook|air fry|clean|crush|combine|coat|roast|saut[eé])\b/i;
const EVERYTHING = /^(divide|serve|portion|cool|toss everything|assemble|add everything|store)\b/i;
const CARRIES_ON = /\b(return|same pan|the mixture|back (in|to|through))\b/i;

/**
 * What each task needs finished first. A method reads top to bottom, but some of it can overlap: while the beef boils you
 * can blend the peppers. A step starts a branch of its own when it opens a new job on food the waiting branch doesn't
 * touch; it joins branches back together when it names their food. When in doubt it simply follows the step before.
 */
function dependencies(tasks: { text: string; wait: number; tail: boolean }[], r: Recipe): number[][] {
  type Branch = { last: number; foods: Set<string>; waits: boolean };
  let branches: Branch[] = [];
  let current: Branch | null = null;
  return tasks.map((t, j) => {
    const text = core(t.text);
    const mine = foodsIn(t.text, r);
    const shares = (b: Branch) => [...mine].some((f) => b.foods.has(f));
    const opens: boolean = !!current && current.waits && !t.tail && (mine.size > 0 || ingredientsIn(t.text, r).length > 0) && !shares(current) && OPENS.test(text) && !EVERYTHING.test(text) && !CARRIES_ON.test(text);
    const joins: Branch[] = EVERYTHING.test(text) && !t.tail ? branches : branches.filter((b) => (b === current ? !opens : shares(b)));
    const branch: Branch = {
      last: j,
      foods: new Set([...mine, ...joins.flatMap((b) => [...b.foods])]),
      // Only while something is actually looking after itself. Once the pan needs you again, the method runs in order.
      waits: t.wait > 0,
    };
    branches = [...branches.filter((b) => !joins.includes(b)), branch];
    current = branch;
    return joins.map((b) => b.last).sort((a, b) => a - b);
  });
}

/** Reads a recipe's method into tasks. `scale` is portions wanted over portions the recipe makes. */
export function methodOf(r: Recipe, scale = 1): Method {
  const pieces = r.steps.flatMap((s) => splitAtWait(s).map((text, i) => ({ text, tail: i > 0 })));
  const skip = (t: string) => ADVICE.test(t) || (ONLY_FINISH.test(t) && t.split(/\s+/).length <= 16);
  const keeping = pieces.filter((p) => skip(p.text) && /\b(store|keep|keeps|freez\w*|reheat)\b/i.test(p.text)).map((p) => p.text);
  let before: Appliance = "Prep";
  const bare = pieces
    .filter((p) => !skip(p.text))
    .map(({ text, tail }) => {
      const said = core(text);
      let appliance = applianceOf(said);
      // "Add the stock and the chicken" carries on in the pot that's already on the stove.
      if (appliance === "Prep" && before === "Stove" && /^(add|stir in|return|toss|fold|pour|mash|season|finish)\b/i.test(said)) appliance = "Stove";
      before = appliance;
      const times = timesIn(text);
      const longest = Math.max(0, ...times.map((x) => x.minutes));
      const sum = times.reduce((a, x) => a + x.minutes, 0);
      // Two things roasting side by side take as long as the longer one; one after another in a pan adds up.
      const total = appliance === "Oven" ? longest : sum;
      const setup = guessHands(text, appliance);
      // Frying a pepper base for 20 minutes needs a stir now and then, not your whole attention.
      const gentle = longest >= 15 && /\bfry\b/i.test(text) && !/stirring (often|constantly)|deep fry|stir[- ]?fry|batches/i.test(text);
      const alone = !ATTENDED.test(text) && UNATTENDED.test(text);
      const wait = gentle ? Math.round(longest) : total ? (alone && total >= 8 ? Math.round(total) : 0) : guessWait(said);
      const hands = gentle ? Math.round(sum - longest) + 3 : wait ? Math.min(setup, 8) : Math.round(total + (total ? 3 : setup));
      return { recipe: r.title, text, tail, appliance, hands, wait, timed: wait > 0 && total > 0, doing: wait ? doingOf(said, appliance) : "" };
    });
  const after = dependencies(bare, r);
  const tasks = bare.map((t, i) => ({
    recipe: t.recipe, text: scaleText(t.text, scale), appliance: t.appliance, hands: t.hands, wait: t.wait, timed: t.timed, doing: t.doing, after: after[i],
  }));
  return { tasks, keeping };
}

/* ---------- Putting dishes together ---------- */

export type Kitchen = { burners: number };
const HOLDS = new Set<Appliance>(["Stove", "Oven", "Air fryer", "Microwave"]);

/** Places every task: at each free moment the cook takes the most urgent job that's ready and has somewhere to go. */
function place(dishes: Task[][], kitchen: Kitchen, urgency: number[][]): Slot[] {
  const slots: Slot[] = [];
  const at = dishes.map((d) => d.map(() => -1));
  const total = dishes.reduce((n, d) => n + d.length, 0);
  let now = 0;
  let last = -1;
  while (slots.length < total) {
    let best: { d: number; k: number } | null = null;
    let soonest = Infinity;
    for (let d = 0; d < dishes.length; d++) {
      // A dish keeps its own order: a later step goes ahead only while the ones before it are stuck waiting.
      let held = false;
      for (let k = 0; k < dishes[d].length; k++) {
        const t = dishes[d][k];
        if (at[d][k] >= 0 || t.after.some((i) => at[d][i] < 0)) continue;
        let when = Math.max(now, ...t.after.map((i) => slots[at[d][i]].end));
        if (held) continue;
        if (when <= now) held = true;
        if (HOLDS.has(t.appliance)) {
          const cap = t.appliance === "Stove" ? Math.max(1, kitchen.burners) : 1;
          const busy = slots.filter((s) => s.appliance === t.appliance && s.end > when).map((s) => s.end).sort((a, b) => a - b);
          if (busy.length >= cap) when = busy[busy.length - cap];
        }
        soonest = Math.min(soonest, when);
        if (when > now) continue;
        const better = !best || urgency[d][k] > urgency[best.d][best.k] || (urgency[d][k] === urgency[best.d][best.k] && d === last && best.d !== last);
        if (better) best = { d, k };
      }
    }
    if (!best) {
      now = soonest;
      continue;
    }
    const { d, k } = best;
    const t = dishes[d][k];
    at[d][k] = slots.length;
    slots.push({ ...t, dish: d, index: k, start: now, free: now + t.hands, end: now + t.hands + t.wait, needs: t.after.map((i) => at[d][i]) });
    now += t.hands;
    last = d;
  }
  return slots;
}

/** Minutes from the start of each task to the end of its dish, along its longest chain. */
function tails(tasks: Task[]): number[] {
  const out = tasks.map(() => 0);
  for (let i = tasks.length - 1; i >= 0; i--) out[i] = tasks[i].hands + tasks[i].wait + Math.max(0, ...tasks.map((t, j) => (t.after.includes(i) ? out[j] : 0)));
  return out;
}

const spanOf = (slots: Slot[]) => Math.max(0, ...slots.map((s) => s.end));

/** The shortest session found: longest-chain-first, then a few dozen nudged orders. The same dishes always give the same order. */
function best(dishes: Task[][], kitchen: Kitchen): Slot[] {
  const base = dishes.map(tails);
  let found = place(dishes, kitchen, base);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 80; n++) {
    const tried = place(dishes, kitchen, base.map((d) => d.map((u) => u * (0.6 + random() * 0.8))));
    if (spanOf(tried) < spanOf(found)) found = tried;
  }
  return found;
}

export function planSession(dishes: { recipe: Recipe; portions: number }[], kitchen: Kitchen): Session {
  const methods = dishes.map(({ recipe, portions }) => methodOf(recipe, portions / (recipe.servings || 1)));
  const tasks = methods.map((m) => m.tasks);
  const slots = best(tasks, kitchen);
  const alone = tasks.map((t) => spanOf(best([t], kitchen)));
  return {
    slots,
    minutes: spanOf(slots),
    oneByOne: alone.reduce((a, b) => a + b, 0),
    keeping: methods.flatMap((m, i) => m.keeping.map((text) => ({ recipe: dishes[i].recipe.title, text }))),
  };
}

/* ---------- Amounts inside the words ---------- */

const GLYPH: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 };
const AMOUNT = /(\d+(?:\.\d+)?)?([½¼¾⅓⅔])?(?:(\s*(?:[–-]|to)\s*)(\d+(?:\.\d+)?)?([½¼¾⅓⅔])?)?(\s*)(g|kg|ml|l|litres?|cups?|tbsp|tsp|(?:seasoning |stock )?cubes?|(?:minced )?garlic cloves?|cloves?)\b/g;
const read = (n?: string, g?: string) => (n || g ? Number(n ?? 0) + (g ? GLYPH[g] : 0) : null);

/**
 * Rescales measured amounts written in a step ("2 cubes", "700 ml water") so they agree with the ingredient list.
 * Only numbers followed by a kitchen measure change: times, temperatures and sizes never do.
 */
export function scaleText(text: string, f: number): string {
  if (Math.abs(f - 1) < 0.05) return text;
  return text.replace(AMOUNT, (all, a, ag, mid, b, bg, gap, unit) => {
    const from = read(a, ag);
    if (from == null) return all;
    const to = read(b, bg);
    const whole = /cube|clove/.test(unit);
    const say = (n: number) => (whole ? String(Math.max(1, Math.round(n * f))) : formatQty(n * f, unit));
    const biggest = whole ? Math.max(1, Math.round((to ?? from) * f)) : (to ?? from) * f;
    const word = /^(\w+ )*(cube|clove|cup)s?$/.test(unit) ? `${unit.replace(/s$/, "")}${biggest > 1 ? "s" : ""}` : unit;
    return `${say(from)}${to == null ? "" : `${mid}${say(to)}`}${gap}${word}`;
  });
}

/** The recipe's ingredients a step names, so the amounts can sit under the words. */
export function ingredientsIn(text: string, r: Recipe): Recipe["ingredients"] {
  const t = text.toLowerCase();
  const names = (n: string) => {
    const full = n.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
    const known = pantryFor(n)?.name.toLowerCase().replace(/\s*\([^)]*\)/g, "");
    const inBrackets = [...n.toLowerCase().matchAll(/\(([^)]*)\)/g)].map((m) => m[1]);
    const last = full.split(" ").at(-1) ?? "";
    const first = full.split(" ")[0];
    // "Chicken thighs" is "the chicken" in a method; "spring onions" is never just "onions".
    const short = MEATS.has(first) ? [first] : /^(onions?|peppers?|sauce|oil|powder|paste|leaves|seasoning|sugar|flour|vinegar|milk|salt)$/.test(last) ? [] : last.length > 3 ? [last] : [];
    return [full, known ?? "", ...inBrackets, ...short].filter((x) => x.length > 2);
  };
  const has = (w: string) => new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/(es|s)$/, "")}(s|es)?($|[^a-z])`).test(t);
  return r.ingredients.filter((i) => names(i.name).some(has));
}
