import assert from "node:assert/strict";
import { test } from "node:test";
import { methodOf, planSession, scaleText, timesIn } from "@/domain/plan/schedule";
import { libraryRecipes, recipeById } from "@/domain/recipes/library";

const mains = libraryRecipes().filter((r) => r.kind === "main");
const three = ["efo-riro-beef", "nigerian-chicken-stew", "party-jollof-rice-chicken"];
const session = (ids, burners = 3, portions = 6) => planSession(ids.map((id) => ({ recipe: recipeById(id), portions })), { burners });

/** Every rule a cook could trip over, checked on a session. */
function sound(s, burners) {
  s.slots.forEach((x, i) => {
    for (const n of x.needs) {
      assert.ok(n < i, `${x.recipe}: "${x.text}" comes before something it needs`);
      assert.ok(s.slots[n].end <= x.start, `${x.recipe}: "${x.text}" starts before its wait is over`);
    }
    if (i) assert.ok(x.start >= s.slots[i - 1].free, "the cook is in two places at once");
    const held = (a) => s.slots.filter((o) => o.appliance === a && o.start <= x.start && o.end > x.start).length;
    assert.ok(held("Stove") <= burners, "more pots than burners");
    for (const a of ["Oven", "Air fryer", "Microwave"]) assert.ok(held(a) <= 1, `two things in the ${a}`);
  });
}

test("every library main gets a sound session on its own, on one burner and on four", () => {
  for (const r of mains) for (const burners of [1, 4]) sound(planSession([{ recipe: r, portions: 5 }], { burners }), burners);
});

test("every pair of mains gets a sound session that is never longer than one after the other", () => {
  for (let i = 0; i < mains.length; i++)
    for (let j = i + 1; j < mains.length; j++) {
      const s = planSession([mains[i], mains[j]].map((recipe) => ({ recipe, portions: 6 })), { burners: 2 });
      sound(s, 2);
      assert.ok(s.minutes <= s.oneByOne, `${mains[i].title} + ${mains[j].title}: ${s.minutes} > ${s.oneByOne}`);
    }
});

test("no cooking instruction is lost: every method step is a task or a keeping note, or only says to portion or serve", () => {
  for (const r of mains) {
    const m = methodOf(r);
    const kept = [...m.tasks.map((t) => t.text), ...m.keeping].join(" ");
    for (const step of r.steps) {
      if (/^(serve|cool|eat as is|garnish|season and portion|drain and serve|pair it|the post only|divide|top with|adjust|slice once|rest briefly)/i.test(step)) continue;
      assert.ok(kept.includes(step.slice(0, 18)), `${r.title} lost: ${step}`);
    }
  }
});

test("three Nigerian mains overlap, and the same dishes always give the same order", () => {
  const s = session(three);
  sound(s, 3);
  assert.ok(s.minutes < s.oneByOne * 0.7);
  assert.deepEqual(session(three), s);
});

test("a dish doesn't jump ahead of its own earlier step unless that step is stuck waiting", () => {
  const efo = session(three).slots.filter((x) => x.recipe.startsWith("Efo"));
  assert.match(efo[0].text, /boil the beef/);
  assert.match(efo[1].text, /second onion/);
});

test("a stir-fry is cooked in the order it's written, whatever rested first", () => {
  const { slots } = planSession([{ recipe: libraryRecipes().find((r) => /Kung Pao/.test(r.title)), portions: 4 }], { burners: 3 });
  assert.deepEqual(slots.map((s) => s.index), slots.map((_, i) => i));
  assert.match(slots.at(-1).text, /Shaoxing/);
});

test("a glaze is mixed before it is poured", () => {
  const s = session(["high-protein-beijing-beef-rice-bowls-bjd6"]);
  const mix = s.slots.findIndex((x) => x.text.startsWith("Mix the glaze"));
  const pour = s.slots.findIndex((x) => x.text.includes("then add the glaze"));
  assert.ok(mix >= 0 && mix < pour);
});

test("reads times, and leaves out alternatives and reheating", () => {
  const mins = (t) => timesIn(t).map((x) => x.minutes);
  assert.deepEqual(mins("Simmer for 45–60 minutes until soft"), [60]);
  assert.deepEqual(mins("Simmer covered for 1.5–2 hours"), [120]);
  assert.deepEqual(mins("Pan fry for 9-10 minutes until crispy, or air fry at 200°C for 7-8 minutes."), [10]);
  assert.deepEqual(mins("To reheat, add water and microwave for 3 minutes"), []);
  assert.deepEqual(mins("Leave for at least an hour, or overnight"), [60]);
  assert.deepEqual(mins("in cold water changed every 30 minutes"), []);
});

test("scales measured amounts in the words and nothing else", () => {
  assert.equal(scaleText("Season with 2 cubes and simmer in 700 ml water for 15 minutes", 2), "Season with 4 cubes and simmer in 1400 ml water for 15 minutes");
  assert.equal(scaleText("Heat ¼ cup oil at 200°C", 2), "Heat ½ cup oil at 200°C");
  assert.equal(scaleText("Add ½ to 1 cup water", 2), "Add 1 to 2 cups water");
  assert.equal(scaleText("Cut into 1-inch pieces, 20 minutes", 3), "Cut into 1-inch pieces, 20 minutes");
  assert.equal(scaleText("Mix 2 cups flour", 1), "Mix 2 cups flour");
});
