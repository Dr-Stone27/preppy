import assert from "node:assert/strict";
import { test } from "node:test";
import { suggestCook } from "@/domain/plan/suggest";
import { recipeById } from "@/domain/recipes/library";
import { ruleWarnings } from "@/domain/recipes/rules";

const round = (days = [3, 4, 5, 6], extra = {}) => ({ id: "r2", cook: days[0], days, mains: [], sweets: [], ...extra });
const ask = (x = {}) => suggestCook({ weeks: {}, weekKey: "w-2026-12-20", round: round(), prefs: { never: [], bases: [] }, pantry: {}, seed: 1, ...x });

test("suits the length of the cook, and the same seed gives the same dishes", () => {
  assert.equal(ask().mains.length, 3);
  assert.equal(ask({ round: round([3, 4]) }).mains.length, 2);
  assert.equal(ask({ round: round([6]) }).mains.length, 1);
  assert.deepEqual(ask(), ask());
});

test("never offers a dish that breaks a food rule, whatever the seed", () => {
  const never = ["beef", "peanuts", "eggs", "seafood"];
  for (let seed = 0; seed < 60; seed++) {
    const s = ask({ seed, prefs: { never, bases: [] } });
    for (const id of [...s.mains, ...s.sweets]) assert.deepEqual(ruleWarnings(recipeById(id), never).items, [], id);
  }
});

test("leaves out what was cooked last week, and what has just been shown", () => {
  const cooked = ["efo-riro-beef", "nigerian-chicken-stew", "party-jollof-rice-chicken"];
  const weeks = { "w-2026-12-13": { rounds: [{ id: "r1", cook: 0, days: [0, 1, 2], mains: cooked, sweets: [], confirmed: true }], cells: {}, bought: {} } };
  for (let seed = 0; seed < 30; seed++) assert.ok(!ask({ weeks, seed }).mains.some((id) => cooked.includes(id)));
  const first = ask();
  const second = ask({ seed: 2, shown: first.mains });
  assert.ok(!second.mains.some((id) => first.mains.includes(id)));
});

test("a swap keeps the other dishes", () => {
  const first = ask();
  const [out, ...keep] = first.mains;
  const next = ask({ seed: 5, keep: [...keep, ...first.sweets], shown: first.mains });
  assert.deepEqual(next.mains.slice(0, 2), keep);
  assert.equal(next.mains.length, 3);
  assert.ok(!next.mains.includes(out));
  assert.deepEqual(next.sweets, first.sweets);
});

test("no breakfast for someone whose last cook had none, and null when every dish breaks a rule", () => {
  const weeks = { "w-2026-12-13": { rounds: [{ id: "r1", cook: 0, days: [0], mains: ["gizdodo"], sweets: [], confirmed: true }], cells: {}, bought: {} } };
  assert.deepEqual(ask({ weeks }).sweets, []);
  assert.equal(ask({ prefs: { never: ["beef", "chicken", "goat", "goat meat", "turkey", "gizzard", "beans", "yam", "onion", "salt"], bases: [] } }), null);
});
