"use client";

import Link from "next/link";
import { BowlIllustration } from "@/components/bowl/BowlIllustration";
import { Button } from "@/components/ui/Button";
import { Tag } from "@/components/ui/Chip";
import { DAY_FULL, daysBetween, today0 } from "@/domain/plan/dates";
import { type Left, whatsLeft } from "@/domain/plan/fridge";
import { recipeHref } from "@/domain/recipes/library";
import { count } from "@/lib/words";
import { type Data, setEaten } from "@/state/store";
import styles from "./HomeWeek.module.css";

function when(l: Left, today: Date) {
  if (!l.eatBy) return "";
  const n = daysBetween(today, l.eatBy);
  if (n < 0) return ", past its best";
  return n === 0 ? ", eat today" : n === 1 ? ", eat by tomorrow" : `, eat by ${DAY_FULL[l.eatBy.getDay()]}`;
}

/** Cooked food still to eat, soonest first, so nothing cooked is forgotten at the back of the fridge. */
export function WhatsLeft({ data }: { data: Data }) {
  const today = today0();
  const left = whatsLeft(data.weeks, today);
  if (!left.length) return null;
  const firstMissed = left.find((l) => l.missed && !l.old);
  return (
    <section className={styles.today} aria-labelledby="left">
      <h2 id="left" className="t-h3">
        What’s left to eat
      </h2>
      <ul className={`${styles.meals} ${styles.stagger}`}>
        {left.map((l) => (
          <li key={l.id} className={styles.mealRow}>
            <Link href={recipeHref(l.recipe)} className={styles.meal}>
              <BowlIllustration recipe={l.recipe} size={44} decorative />
              <span className={styles.mealText}>
                <span className={styles.dishTitle}>{l.recipe.title}</span>
                <span className="t-label t-muted">
                  {[l.fridge ? `${count(l.fridge, "portion")} in the fridge${when(l, today)}` : "", l.freezer ? `${l.freezer} in the freezer` : ""].filter(Boolean).join(" · ")}
                </span>
                {l.old ? (
                  <span className={styles.mealTag}>
                    <Tag tone="danger">Best thrown away</Tag>
                  </span>
                ) : l === firstMissed ? (
                  <span className={styles.mealTag}>
                    <Tag tone="warning">Eat this first</Tag>
                  </span>
                ) : null}
              </span>
            </Link>
            <Button variant="text" size="sm" onClick={() => setEaten(l.weekKey, l.next, true)} aria-label={`${l.old ? "Clear" : "Eaten"}: one meal of ${l.recipe.title}`}>
              {l.old ? "Gone" : "Eaten"}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
