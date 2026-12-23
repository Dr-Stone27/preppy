"use client";

import { ButtonLink } from "@/components/ui/Button";
import { dayName, today0 } from "@/domain/plan/dates";
import { nextOpenCook, roundMains } from "@/domain/plan/week";
import { getWeek, useData } from "@/state/store";
import styles from "./RecipeView.module.css";

/** On a recipe: put it in the next cook, or say it's already there. */
export function AddToCook({ id }: { id: string }) {
  const data = useData();
  if (!data) return <div className={styles.addSpace} />;
  const next = nextOpenCook(data.weeks, data.prefs, today0(), (k) => getWeek(data, k));
  const cook = `${dayName(next.weekStart, next.round.cook, true)}’s cook`;
  const R = next.round;
  const planned = R.confirmed && [...roundMains(R, getWeek(data, next.weekKey).cells), ...R.sweets].includes(id);
  const week = next.ahead ? "&week=next" : "";
  return planned ? (
    <ButtonLink href={next.ahead ? "/plan?week=next" : "/plan"} variant="secondary" block>
      It’s in {cook}
    </ButtonLink>
  ) : (
    <ButtonLink href={`/plan?build=${R.id}&add=${id}${week}`} block>
      Add to {cook}
    </ButtonLink>
  );
}
