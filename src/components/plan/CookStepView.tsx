"use client";

import { type ReactNode, useEffect, useState } from "react";
import { BowlIllustration } from "@/components/bowl/BowlIllustration";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Tag } from "@/components/ui/Chip";
import { Icon } from "@/components/ui/Icon";
import { shortName } from "@/domain/plan/cook";
import { timesIn } from "@/domain/plan/schedule";
import type { CookPlan, CookStep } from "@/domain/plan/types";
import { allRecipes } from "@/domain/recipes/library";
import { duration } from "@/lib/words";
import { clock, type Cooking, secondsLeft, type Timer, useNow } from "@/state/cooking";
import { speak } from "@/lib/kitchen";
import styles from "./CookDay.module.css";

// The words you glance at from the stove: times, heat, temperatures and amounts.
const KEY_WORDS =
  /(\d+(?:\.\d+)?(?:\s*[–-]\s*\d+(?:\.\d+)?)?\s*(?:minutes?|mins?|hours?|hrs?|seconds?|secs?)|(?:low|medium|high)(?:[- ](?:low|high))?(?:\s+heat)|\d+\s*°\s*[CF]?|(?:\d+(?:\.\d+)?|[½¼¾⅓⅔])\s*(?:g|kg|ml|l|cups?|tbsp|tsp)\b)/gi;

function tinted(text: string): ReactNode {
  return text.split(KEY_WORDS).map((part, n) => (n % 2 ? <mark key={n} className={styles.key}>{part}</mark> : part));
}

/** The minutes a step's timer runs for: the wait it was planned with, or the last time its words mention. */
export function timerMinutes(s: CookStep): number | undefined {
  if (s.minutes) return s.minutes;
  if (s.about) return s.about;
  const n = timesIn(s.detail || s.title).at(-1)?.minutes ?? 0;
  return n >= 2 && n <= 240 ? n : undefined;
}

export const dishOf = (s: CookStep) => allRecipes().find((x) => x.title === s.recipe);

const sayStep = (s: CookStep) =>
  [
    dishOf(s) && shortName(s.recipe),
    s.title,
    s.detail,
    s.uses?.length && `You need ${s.uses.map((u) => `${u.name}, ${u.amount}`).join("; ")}`,
  ]
    .filter(Boolean)
    .map((x) => String(x).replace(/[.\s]+$/, ""))
    .join(". ");

type Props = {
  plan: CookPlan;
  i: number;
  cooking: Cooking;
  notice: string;
  aloud: boolean;
  onStep: (n: number) => void;
  onTick: (id: string) => void;
  onTimers: (fn: (t: Timer[]) => Timer[]) => void;
  onStart: (minutes: number) => void;
};

/** One step, big enough to read from the stove, with its amounts, its timer and every timer still running. */
export function CookStepView({ plan, i, cooking, notice, aloud, onStep, onTick, onTimers, onStart }: Props) {
  const [listOpen, setListOpen] = useState(false);
  const { timers, ticked } = cooking;
  const now = useNow(true, timers.length ? 500 : 30_000);
  const steps = plan.steps;
  const s = steps[i];
  const r = dishOf(s);
  const mine = timers.find((t) => t.step === i);
  const minutes = timerMinutes(s);
  const left = mine ? secondsLeft(mine, now) : 0;
  const waitingOn = (s.needs ?? []).flatMap((n) => {
    const t = timers.find((x) => x.step === n.step);
    return [{ ...n, left: t ? secondsLeft(t, now) : 0 }];
  });
  const stillOn = waitingOn.filter((w) => w.left > 0);

  const words = sayStep(s);
  useEffect(() => {
    if (aloud) speak(words);
  }, [aloud, words]);

  const finish = s.left ? new Date(Math.round((now + s.left * 60_000) / 300_000) * 300_000) : null;

  return (
    <>
      {notice && <p className={styles.notice}>{notice}</p>}
      {timers.length > 0 && (
        <div className={styles.pills} aria-label="Running timers">
          {[...timers]
            .sort((a, b) => a.end - b.end)
            .map((t) => {
              const l = secondsLeft(t, now);
              const tr = allRecipes().find((x) => x.id === t.recipe);
              return (
                <button
                  key={`${t.step}-${t.end}`}
                  type="button"
                  className={`${styles.pill} ${l === 0 ? styles.pillDone : ""} ${t.step === i ? styles.pillHere : ""}`}
                  onClick={() => {
                    // Going to a finished one deals with its alarm.
                    if (!l) onTimers((ts) => ts.map((x) => (x.step === t.step ? { ...x, quiet: true } : x)));
                    onStep(t.step);
                  }}
                  aria-label={`${t.dish}: ${l ? `${clock(l)} left` : "time's up"}. Go to step ${t.step + 1}`}
                >
                  {tr && <BowlIllustration recipe={tr} size={22} decorative />}
                  <span className={styles.pillName}>{t.dish}</span>
                  <span className={styles.pillTime}>{l ? clock(l) : "Ready"}</span>
                </button>
              );
            })}
        </div>
      )}
      <div className={styles.bar}>
        <i style={{ width: `${Math.round(((i + 1) / (steps.length + 1)) * 100)}%` }} />
      </div>
      <div className={styles.stepHead}>
        <button type="button" className={styles.stepCount} onClick={() => setListOpen(true)}>
          Step {i + 1} of {steps.length}
          <Icon name="list" size={18} />
          <span className="visually-hidden">See every step</span>
        </button>
        {finish && (
          <span className="t-label t-muted">Done about {finish.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
        )}
      </div>
      {r && (
        <div className={styles.dish}>
          <BowlIllustration recipe={r} size={40} decorative />
          <span className={styles.stepDish}>{r.title}</span>
          {s.appliance && <Tag>{s.appliance}</Tag>}
        </div>
      )}
      {stillOn.length > 0 && (
        <div className={styles.hold} role="status">
          <b>{stillOn.length > 1 ? "Two things need to finish first" : "Wait for this first"}</b>
          {stillOn.map((w) => (
            <p key={w.step}>
              {w.dish} is still {w.doing}: <span className={styles.pillTime}>{clock(w.left)}</span>
            </p>
          ))}
        </div>
      )}
      {s.title ? <h1 className={s.detail ? "t-h1" : styles.detail}>{s.detail ? s.title : tinted(s.title)}</h1> : <h1 className="visually-hidden">Step {i + 1}</h1>}
      {s.detail && <p className={s.list ? "t-muted" : styles.detail}>{s.list ? s.detail : tinted(s.detail)}</p>}
      {s.list && (
        <ul className={styles.gather}>
          {s.list.map((x) => {
            const id = `${s.title}:${x.name}`;
            const on = !!ticked[id];
            return (
              <li key={x.name}>
                <button type="button" role="checkbox" aria-checked={on} onClick={() => onTick(id)}>
                  <span className={styles.box}>{on && <Icon name="check" size={16} strokeWidth={2.6} />}</span>
                  <span className={styles.gatherText}>
                    <span>{x.name}</span>
                    {x.note && <span className="t-small t-muted">{x.note}</span>}
                  </span>
                  {x.amount && <span className={styles.amount}>{x.amount}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {!!s.uses?.length && (
        <dl className={styles.uses} aria-label="What this step uses">
          {s.uses.map((u) => (
            <div key={u.name}>
              <dt>{u.name}</dt>
              <dd>
                {u.amount}
                {u.shared && <span className="t-muted"> in all</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {waitingOn.length > 0 && !stillOn.length && !timers.some((t) => s.needs!.some((n) => n.step === t.step)) && (
        <p className={styles.meanwhile}>
          <b>Check first:</b> {waitingOn.map((w) => `${w.dish} should be done ${w.doing}`).join(", and ")}.
        </p>
      )}
      {s.meanwhile && (
        <p className={styles.meanwhile}>
          <b>Meanwhile:</b> {tinted(s.meanwhile)}
        </p>
      )}
      {minutes && (
        <div className={styles.timer} data-done={(mine && !left) || undefined}>
          <div className={styles.timerText}>
            <span className={styles.clock} role="timer">
              {mine ? clock(left) : clock(minutes * 60)}
            </span>
            <span className="t-small t-muted">
              {mine
                ? left
                  ? "Running. It stays at the top while you carry on."
                  : "Time’s up. Check it, then clear the timer."
                : s.about
                  ? `The recipe gives no time. ${duration(minutes)} is usual, so check it then.`
                  : s.waits
                    ? "It cooks by itself while you do the next step."
                    : "Stay with this one."}
            </span>
          </div>
          <div className={styles.timerActions}>
            {mine ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onTimers((ts) => ts.map((t) => (t.step === i ? { ...t, end: Math.max(t.end, Date.now()) + 60_000, quiet: undefined } : t)))}
                >
                  1 min more
                </Button>
                <Button variant="secondary" size="sm" onClick={() => onTimers((ts) => ts.filter((t) => t.step !== i))}>
                  {left ? "Stop" : "Clear"}
                </Button>
              </>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => onStart(minutes)}>
                Start timer
              </Button>
            )}
          </div>
        </div>
      )}

      <BottomSheet open={listOpen} onClose={() => setListOpen(false)} title="Every step">
        <ol className={styles.all}>
          {steps.map((x, n) => (
            <li key={n}>
              <button
                type="button"
                aria-current={n === i ? "step" : undefined}
                onClick={() => {
                  setListOpen(false);
                  onStep(n);
                }}
              >
                <span className={styles.allNumber}>{n + 1}</span>
                <span className={styles.allText}>
                  <span>{x.title || x.detail}</span>
                  {dishOf(x) && <span className="t-label t-muted">{shortName(x.recipe)}</span>}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </BottomSheet>
    </>
  );
}
