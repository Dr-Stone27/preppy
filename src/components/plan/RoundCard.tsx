"use client";

import { useState } from "react";
import { BowlCollage, heroBowlSize } from "@/components/bowl/BowlCollage";
import { BowlIllustration } from "@/components/bowl/BowlIllustration";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Tag } from "@/components/ui/Chip";
import { addDays, dayName, weekKey } from "@/domain/plan/dates";
import type { Round, SlotId, Week } from "@/domain/plan/types";
import { cellKey, forPeople, recipesFor, roundAverage, roundLabel, roundMains, roundRange, roundStatus, SLOTS } from "@/domain/plan/week";
import { startTheDayBefore } from "@/domain/plan/cook";
import { recipeById } from "@/domain/recipes/library";
import { ruleWarnings, warningSentence } from "@/domain/recipes/rules";
import { useData } from "@/state/store";
import { RemindMe } from "./ReminderSheet";
import styles from "./Plan.module.css";

type Props = {
  round: Round;
  week: Week;
  weekStart: Date;
  onPlan: () => void;
  onMeal: (day: number, slot: SlotId) => void;
  /** A cook that's done: just its dishes, until its meals are asked for. */
  folded?: boolean;
  /** The screen's main cook: hero card, large bowls, the screen's one primary button and its one accent tag. */
  hero?: boolean;
};

export function RoundCard({ round: R, week, weekStart, onPlan, onMeal, hero = false, folded = false }: Props) {
  const [open, setOpen] = useState(!folded);
  const status = roundStatus(R);
  const mains = recipesFor(roundMains(R, week.cells));
  const avg = roundAverage(R, week.cells);
  const empty = !R.confirmed && !R.mains.length;
  const never = useData()?.prefs.never ?? [];
  // Food rules can change after a cook is planned, so planned dishes are checked again here.
  const clashes = recipesFor([...new Set([...roundMains(R, week.cells), ...R.sweets])])
    .map((r) => ({ r, items: ruleWarnings(r, never).items }))
    .filter((x) => x.items.length);
  const dayBefore = R.cooked ? [] : startTheDayBefore(mains);

  return (
    <section className={hero ? `${styles.round} ${styles.roundHero}` : styles.round} aria-label={roundLabel(R, weekStart)}>
      <div className={styles.roundHead}>
        <div>
          <span className="t-eyebrow">
            {roundLabel(R, weekStart)} · {forPeople()}
          </span>
          <h2 className="t-h2">{roundRange(weekStart, R)}</h2>
        </div>
        <Tag tone={R.cooked ? "success" : "neutral"}>{status}</Tag>
      </div>

      {empty ? (
        <div className={styles.roundEmpty}>
          <p className="t-small t-muted">
            Pick what to cook on {dayName(weekStart, R.cook, true)} for {R.days.length === 1 ? "this day" : `these ${R.days.length} days`}.
          </p>
          <Button variant={hero ? "primary" : "secondary"} onClick={onPlan}>
            Plan this cook
          </Button>
        </div>
      ) : (
        <>
          <div className={hero ? `${styles.roundDishes} ${styles.heroDishes}` : styles.roundDishes}>
            <BowlCollage recipes={mains} size={hero ? heroBowlSize(mains.length) : 52} />
            <ul className={styles.dishNames}>
              {mains.map((r) => (
                <li key={r.id}>{r.title}</li>
              ))}
            </ul>
          </div>

          {clashes.map(({ r, items }) => (
            <p key={r.id} className={styles.warn} role="note">
              <b>{r.title}.</b> {warningSentence(items)}
            </p>
          ))}
          {dayBefore.length > 0 && hero && (
            <div className={styles.dayBefore}>
              <Tag tone="accent">Start the day before</Tag>
              <p className="t-small t-muted">{dayBefore.join(" and ")} marinates best overnight.</p>
            </div>
          )}
          {dayBefore.length > 0 && !hero && (
            <p className="t-small t-muted">Start the day before: {dayBefore.join(" and ")} marinates best overnight.</p>
          )}

          {open && avg && (
            <div className={styles.chips}>
              {avg && (
                <Tag>
                  About {avg.kcal.toLocaleString()} kcal · {avg.protein} g protein a day{avg.partial ? " +" : ""}
                </Tag>
              )}
            </div>
          )}

          {open && (
          <div className={styles.table} role="grid" aria-label={`${roundLabel(R, weekStart)} meals`}>
            <div className={styles.tableHead} role="row">
              <span role="columnheader" />
              {SLOTS.map((s) => (
                <span key={s.id} role="columnheader">
                  {s.short}
                </span>
              ))}
            </div>
            {R.days.map((d) => (
              <div key={d} className={styles.tableRow} role="row">
                <span className={styles.dayLabel} role="rowheader">
                  {dayName(weekStart, d)}
                  <small>{addDays(weekStart, d).getDate()}</small>
                </span>
                {SLOTS.map((s) => {
                  const c = week.cells[cellKey(d, s.id)];
                  const r = c && recipeById(c.r);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      role="gridcell"
                      className={styles.cell}
                      data-empty={!r || undefined}
                      onClick={() => onMeal(d, s.id)}
                      aria-label={`${dayName(weekStart, d, true)} ${s.label.toLowerCase()}: ${r ? r.title : "nothing planned"}${r && c.base ? `, with ${c.base.toLowerCase()}` : ""}`}
                    >
                      {r ? <BowlIllustration recipe={r} size={34} decorative /> : <span className={styles.cellEmpty} />}
                      <span className={styles.cellName}>{r ? r.title : ""}</span>
                      {r && c.base && <span className={styles.cellSide}>+ {c.base.toLowerCase()}</span>}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          )}

          <div className={styles.roundActions}>
            {folded && (
              <Button variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
                {open ? "Hide meals" : "See meals"}
              </Button>
            )}
            {open && R.confirmed && (
              <ButtonLink href={`/plan/cook?week=${weekKey(weekStart)}&round=${R.id}`} variant={hero && !R.cooked ? "primary" : "secondary"}>
                {R.cooked ? "View cook day" : "Cook day"}
              </ButtonLink>
            )}
            {open && (
              <Button variant="secondary" onClick={onPlan}>
                Edit this cook
              </Button>
            )}
            {R.confirmed && !R.cooked && <RemindMe round={R} week={week} weekStart={weekStart} />}
          </div>
        </>
      )}
    </section>
  );
}
