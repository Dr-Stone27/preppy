import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_TIMES, icsOf, remindersFor } from "@/domain/plan/calendar";
import { fallbackPlan, planKey, togetherPlan } from "@/domain/plan/cook";
import { keepsFor, whatsLeft } from "@/domain/plan/fridge";
import { fillCells, registerPeople } from "@/domain/plan/week";
import { recipeById } from "@/domain/recipes/library";
import { listText, shopLines } from "@/domain/shop/list";

const KEY = "w-2026-12-20"; // a Sunday
const START = new Date(2026, 11, 20);
const day = (n) => new Date(2026, 11, 20 + n);
const mains = ["efo-riro-beef", "nigerian-chicken-stew", "party-jollof-rice-chicken"];
function week(extra = {}, days = [3, 4, 5, 6]) {
  const R = { id: "r2", cook: days[0], days, mains, sweets: [], confirmed: true, ...extra };
  return { rounds: [R], cells: fillCells(R, mains, [], ["Yam"]), bought: {} };
}
registerPeople({ never: [], bases: [], people: 2 });

test("nothing is left until the cook is done, then every portion is accounted for", () => {
  assert.deepEqual(whatsLeft({ [KEY]: week() }, day(3)), []);
  const left = whatsLeft({ [KEY]: week({ cooked: true }) }, day(3));
  assert.equal(left.reduce((a, l) => a + l.fridge + l.freezer, 0), 4 * 2 * 2);
  assert.ok(left.every((l) => !l.missed && !l.old));
});

test("passed meals count as eaten unless this person ticks meals", () => {
  const w = week({ cooked: true });
  const quiet = whatsLeft({ [KEY]: w }, day(5));
  assert.ok(quiet.every((l) => !l.missed));
  w.eaten = { "3|lunch": true };
  const ticks = whatsLeft({ [KEY]: w }, day(5));
  assert.equal(ticks.reduce((a, l) => a + l.missed, 0), 3);
  assert.ok(ticks[0].eatBy <= ticks.at(-1).eatBy || !ticks.at(-1).eatBy);
});

test("uses the recipe's own keeping time, and flags food past it", () => {
  assert.equal(keepsFor(recipeById("nigerian-chicken-stew")), 4);
  assert.equal(keepsFor(recipeById("party-jollof-rice-chicken")), 3);
  const w = week({ cooked: true, cook: 0, days: [0, 1, 2] }, [0, 1, 2]);
  w.eaten = { "0|lunch": true };
  assert.ok(whatsLeft({ [KEY]: w }, day(5)).some((l) => l.old));
  assert.deepEqual(whatsLeft({ [KEY]: w }, day(12)), []);
});

test("reminders cover shopping, cooking and thawing, and skip what has passed", () => {
  const w = week();
  const all = remindersFor(w.rounds[0], w, START, DEFAULT_TIMES, 130, day(0));
  assert.deepEqual(all.map((r) => r.id), ["shop", "cook", "thaw-6"]);
  assert.equal(all[0].start.getDate(), 22);
  assert.equal(all[2].start.getDate(), 25);
  assert.deepEqual(remindersFor(w.rounds[0], w, START, DEFAULT_TIMES, 130, new Date(2026, 11, 23, 15)).map((r) => r.id), ["thaw-6"]);
});

test("the calendar file is well formed", () => {
  const w = week();
  const ics = icsOf(`${KEY}-r2`, remindersFor(w.rounds[0], w, START, DEFAULT_TIMES, 130, day(0)), new Date(Date.UTC(2026, 11, 20, 9)));
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n"));
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, ics.match(/BEGIN:VALARM/g).length);
  for (const line of ics.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.match(ics, /DTSTART:20261223T140000\r\n/);
  assert.match(ics.replace(/\r\n /g, ""), /Efo Riro with Beef\\, Nigerian/);
});

test("the list to send leaves out what's ticked and includes added items", () => {
  const w = week({ extras: [{ id: "x", name: "Foil", group: "Other" }, { id: "y", name: "Done thing", group: "Other", done: true }] });
  w.bought["r2|onions"] = true;
  const text = listText("Shopping", w.rounds[0], shopLines(w.rounds[0], w, {}).buy);
  assert.match(text, /- Foil/);
  assert.match(text, /- Beef, /);
  assert.ok(!/Onions|Done thing/.test(text));
});

test("cook-day steps point at real earlier steps, and the plan key changes with the dishes", () => {
  const w = week();
  const { plan, lead } = togetherPlan(w.rounds[0], w.cells, 3);
  assert.equal(plan.steps[0].title, "Get everything out");
  plan.steps.forEach((s, i) => {
    for (const n of s.needs ?? []) assert.ok(n.step >= lead && n.step < i);
    if (i) assert.ok(s.left <= plan.steps[i - 1].left);
  });
  assert.equal(fallbackPlan(w.rounds[0], w.cells).steps.filter((s) => s.list).length, 3);
  const before = planKey(w.rounds[0], w.cells);
  w.cells["3|lunch"].r = "gizdodo";
  assert.notEqual(planKey(w.rounds[0], w.cells), before);
});
