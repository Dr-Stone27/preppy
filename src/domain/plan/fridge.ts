import { recipeById } from "@/domain/recipes/library";
import type { Recipe } from "@/domain/recipes/types";
import { goesInFreezer } from "./cook";
import { addDays, daysBetween, weekStartFromKey } from "./dates";
import type { Week } from "./types";
import { cellKey, householdSize, SLOTS } from "./week";

/** Days cooked food keeps in the fridge when the recipe doesn't say. The careful end of the usual three to four. */
const KEEPS = 3;

/** How many days this dish keeps in the fridge: the recipe's own figure, or the usual. */
export function keepsFor(r: Recipe): number {
  for (const s of r.steps) {
    const m = /\bkeeps?\b[^.]*?(\d+)(?:\s*[–-]\s*(\d+))?\s*days/i.exec(s);
    // The lower end of a range: "3 to 4 days" is safe for three.
    if (m) return Math.min(7, Math.max(1, Number(m[1])));
  }
  return KEEPS;
}

/** What's left of one dish from one cook. */
export type Left = {
  /** Stays the same as portions are eaten, so the row does too. */
  id: string;
  weekKey: string;
  recipe: Recipe;
  fridge: number;
  freezer: number;
  /** The last day to eat the fridge portions, or null when it's all in the freezer. */
  eatBy: Date | null;
  /** Fridge meals whose day has gone by without being eaten. */
  missed: number;
  /** Past its eat-by day. */
  old: boolean;
  /** The next of these meals to eat, for the "Eaten" button. */
  next: string;
};

/**
 * Cooked meals not eaten yet, soonest eat-by first. Meals whose day has passed count as left only if this person has
 * ticked a meal of that cook as eaten; for everyone else a passed meal is taken as eaten, so the list doesn't nag.
 */
export function whatsLeft(weeks: Record<string, Week>, today: Date): Left[] {
  const out: Left[] = [];
  for (const [weekKey, w] of Object.entries(weeks)) {
    if (!/^w-\d{4}-\d{2}-\d{2}$/.test(weekKey)) continue;
    const start = weekStartFromKey(weekKey);
    const now = daysBetween(start, today);
    if (now < 0 || now > 14) continue;
    for (const R of w.rounds) {
      if (!R.cooked) continue;
      const mains = R.days.flatMap((day) =>
        SLOTS.filter((s) => s.kind === "main").flatMap((s) => {
          const key = cellKey(day, s.id);
          const recipe = recipeById(w.cells[key]?.r ?? "");
          return recipe && recipe.kind === "main" ? [{ key, day, recipe }] : [];
        }),
      );
      const tracks = mains.some((m) => w.eaten?.[m.key]);
      const by = new Map<string, Left>();
      for (const { key, day, recipe } of mains) {
        if (w.eaten?.[key] || (day < now && !tracks)) continue;
        let l = by.get(recipe.id);
        if (!l) by.set(recipe.id, (l = { id: `${weekKey}-${R.id}-${recipe.id}`, weekKey, recipe, fridge: 0, freezer: 0, eatBy: null, missed: 0, old: false, next: key }));
        // A frozen meal is in the fridge from the night before its day.
        if (goesInFreezer(R, day) && day > now + 1) {
          l.freezer += householdSize();
          continue;
        }
        l.fridge += householdSize();
        if (day < now) l.missed++;
        // Thawed food is good for its own day and the next; the rest counts from the cook.
        const last = goesInFreezer(R, day) ? day + 1 : R.cook + keepsFor(recipe);
        const eatBy = addDays(start, last);
        if (!l.eatBy || eatBy < l.eatBy) l.eatBy = eatBy;
      }
      for (const l of by.values()) {
        l.old = !!l.eatBy && l.eatBy < today;
        // Long gone: nothing useful left to say about it.
        if (l.eatBy && daysBetween(l.eatBy, today) > 3 && !l.freezer) continue;
        out.push(l);
      }
    }
  }
  return out.sort((a, b) => (a.eatBy?.getTime() ?? Infinity) - (b.eatBy?.getTime() ?? Infinity) || a.recipe.title.localeCompare(b.recipe.title));
}
