"use client";

import { BowlCollage, heroBowlSize } from "@/components/bowl/BowlCollage";
import { FilterChip, Tag } from "@/components/ui/Chip";
import { type cookDishes, oneByOneMinutes, sharedBases, startTheDayBefore, type togetherPlan } from "@/domain/plan/cook";
import type { CookPlan, CookStyle, Round, Week } from "@/domain/plan/types";
import { goalOf, householdSize, mealsAndPortions, roundSides, sidePlateGrams } from "@/domain/plan/week";
import { sideMacros } from "@/domain/recipes/nutrition";
import { shopLines } from "@/domain/shop/list";
import type { Stock } from "@/domain/shop/pantry";
import { duration, listWords } from "@/lib/words";
import { BurnersEditor } from "@/components/prefs/PrefEditors";
import { CookTimeline } from "./CookTimeline";
import styles from "./CookDay.module.css";

type Props = {
  round: Round;
  week: Week;
  pantry: Record<string, Stock>;
  dishes: ReturnType<typeof cookDishes>;
  together: ReturnType<typeof togetherPlan>;
  plan: CookPlan;
  style: CookStyle;
  burners: number;
  /** Signed in, so the AI order can be offered. */
  canAsk: boolean;
  busy: boolean;
  notice: string;
  onStyle: (s: CookStyle) => void;
  onBurners: (n: number) => void;
};

/** Before the first step: what's being cooked, how long it takes, how the dishes fit together, and what to have ready. */
export function CookStart({ round: R, week, pantry, dishes, together, plan, style, burners, canAsk, busy, notice, onStyle, onBurners }: Props) {
  const recipes = dishes.map((d) => d.recipe);
  const missing = shopLines(R, week, pantry).buy.filter((l) => l.fresh && !l.done);
  const sides = roundSides(R, week.cells);
  // Grams a plate for each side we have figures for, sized for this person's goal.
  const plates = sides.flatMap((s) => {
    const m = sideMacros(s.name);
    return m ? [`${sidePlateGrams(m.grams)} g of ${s.name.toLowerCase()}`] : [];
  });
  const before = startTheDayBefore(recipes);
  const session = together.session;
  const total = together.plan.minutes!;
  const saved = oneByOneMinutes(session, dishes.length) - total;
  return (
    <>
      <h1 className="t-h1">Ready to cook?</h1>
      {notice && <p className={styles.notice}>{notice}</p>}
      <section className={styles.hero} aria-label="Today’s dishes">
        <div className={styles.heroBowls}>
          <BowlCollage recipes={recipes} size={heroBowlSize(dishes.length)} />
        </div>
        <ul className={styles.dishes}>
          {dishes.map(({ recipe: r, portions }) => (
            <li key={r.id}>
              <span className={styles.dishName}>{r.title}</span>
              <span className="t-label t-muted">{mealsAndPortions(portions / householdSize())}</span>
            </li>
          ))}
        </ul>
        {plan.minutes && (
          <p className={styles.total}>
            <b>About {duration(plan.minutes)}</b>
            {style === "together" && saved >= 15 && <span>{duration(saved)} less than cooking them one at a time</span>}
          </p>
        )}
      </section>

      {before.length > 0 && (
        <section className={styles.subtle}>
          <h2 className="t-h3">Needs starting the day before</h2>
          <p className="t-small">{listWords(before)} marinates best overnight. If you haven’t started it, marinate it first and give it as long as you can.</p>
        </section>
      )}

      <section className={styles.card} aria-labelledby="fit">
        <h2 id="fit" className="t-h3">
          {dishes.length > 1 ? "How it fits together" : "How the time goes"}
        </h2>
        {(dishes.length > 1 || canAsk) && (
          <div className={styles.chips} role="group" aria-label="How to cook it">
            <FilterChip selected={style === "together"} disabled={busy} onClick={() => onStyle("together")}>
              {dishes.length > 1 ? "All together" : "Our order"}
            </FilterChip>
            {dishes.length > 1 && (
              <FilterChip selected={style === "each"} disabled={busy} onClick={() => onStyle("each")}>
                One dish at a time
              </FilterChip>
            )}
            {canAsk && (
              <FilterChip selected={style === "ai"} disabled={busy} onClick={() => onStyle("ai")}>
                {busy ? "Asking the AI…" : "AI order"}
              </FilterChip>
            )}
          </div>
        )}
        {style === "together" && (
          <>
            <CookTimeline session={session} dishes={recipes} ready={total - session.minutes} />
            <div className={styles.burners}>
              <span className="t-small">Burners you can use at once</span>
              <BurnersEditor burners={burners} onChange={onBurners} />
            </div>
          </>
        )}
        {style === "each" && <p className="t-small t-muted">Each recipe from start to finish, then the next. Slower, but only one thing to think about.</p>}
        {style === "ai" && <p className="t-small t-muted">An AI read the recipes and worked out this order. It can merge steps two dishes share, and it can make mistakes, so trust your eyes over the clock.</p>}
      </section>

      {missing.length > 0 && (
        <section className={styles.subtle}>
          <h2 className="t-h3">Not ticked off your list yet</h2>
          <div className={styles.chips}>
            {missing.map((l) => (
              <Tag key={l.key} tone="warning">
                {l.item?.name ?? l.name}
              </Tag>
            ))}
          </div>
        </section>
      )}
      {sharedBases(recipes).map(({ base, dishes: titles }) => (
        <section key={base.id} className={styles.subtle}>
          <h2 className="t-h3">Shared base: {base.name}</h2>
          <p className="t-small">
            {listWords(titles)} {titles.length > 2 ? "all" : "both"} start from it. {base.once}
          </p>
        </section>
      ))}
      {sides.length > 0 && (
        <section className={styles.subtle}>
          <h2 className="t-h3">Sides</h2>
          <p className="t-small">
            {listWords(sides.map((s, k) => `${k ? s.name.toLowerCase() : s.name} for ${s.meals === 1 ? "1 meal" : `${s.meals} meals`}`))}, to go with the mains.
          </p>
          {plates.length > 0 && (
            <p className="t-small t-muted">
              Dish up about {plates.join(" or ")} a plate{goalOf() === "lose" ? ", a little less than usual" : goalOf() === "gain" ? ", a little more than usual" : ""}.
            </p>
          )}
        </section>
      )}
      <p className="t-small t-muted">
        Breakfast & sweets aren’t part of the batch. Make them fresh each day. The screen stays on while you cook. Timers ring only while Preppy is open.
      </p>
    </>
  );
}
