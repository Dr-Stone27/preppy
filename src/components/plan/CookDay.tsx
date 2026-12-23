"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { BowlIllustration } from "@/components/bowl/BowlIllustration";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { EmptyState } from "@/components/ui/Layout";
import { burnersOf, cookDishes, fallbackPlan, keepApart, planFromAi, planKey, shortName, storePlan, togetherPlan } from "@/domain/plan/cook";
import { today0, weekKey, weekStartFromKey } from "@/domain/plan/dates";
import type { CookStyle, Round, RoundId } from "@/domain/plan/types";
import { householdSize, roundLabel, weekStartFor } from "@/domain/plan/week";
import { baseById, baseOf } from "@/domain/recipes/bases";
import { track } from "@/lib/analytics";
import { canSpeak, stopSpeaking, unlockSound, useScreenOn } from "@/lib/kitchen";
import { authHeader } from "@/lib/supabase";
import { listWords } from "@/lib/words";
import { type Cooking, cookingKey, forgetCooking, type Timer, updateCooking, useCooking } from "@/state/cooking";
import { getWeek, updatePrefs, updateWeek, useData } from "@/state/store";
import { useSync } from "@/state/sync";
import { CookStart } from "./CookStart";
import { CookStepView, dishOf, timerMinutes } from "./CookStepView";
import builder from "./RoundBuilder.module.css";
import styles from "./CookDay.module.css";

const NOT_STARTED: Cooking = { step: -1, timers: [], ticked: {}, seen: 0 };

export function CookDay() {
  const data = useData();
  const params = useSearchParams();
  const router = useRouter();
  const sync = useSync();
  const cooks = useCooking();
  // The step lives in the address, so a reload or the phone's back button keeps your place.
  const stepParam = Number(params.get("step") ?? -1);
  // Which way the last step change went, so the next step slides in from that side.
  const [dir, setDir] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [aloud, setAloud] = useState(false);

  useScreenOn(stepParam >= 0);
  useEffect(() => {
    document.getElementById("cook-scroll")?.scrollTo(0, 0);
  }, [stepParam]);
  useEffect(() => track("cook_day_opened"), []);
  useEffect(() => stopSpeaking, []);

  if (!data) return <div style={{ minHeight: "60vh" }} aria-busy="true" />;

  const key = params.get("week") ?? weekKey(weekStartFor(data.weeks, data.prefs, today0()));
  const weekStart = weekStartFromKey(key);
  const week = getWeek(data, key);
  const R = week.rounds.find((x) => x.id === (params.get("round") as RoundId)) ?? week.rounds[0];
  const dishes = cookDishes(R, week.cells);
  const place = cookingKey(key, R.id);
  const cooking = cooks[place] ?? NOT_STARTED;
  const close = () => router.push("/plan");

  const setI = (n: number) => {
    setDir(n > stepParam ? 1 : n < stepParam ? -1 : 0);
    const q = new URLSearchParams(params.toString());
    q.set("week", key);
    q.set("round", R.id);
    if (n < 0) q.delete("step");
    else {
      q.set("step", String(n));
      updateCooking(place, (c) => ({ ...c, step: n }));
    }
    router.replace(`/plan/cook?${q}`, { scroll: false });
  };

  const setTimers = (fn: (t: Timer[]) => Timer[]) => updateCooking(place, (c) => ({ ...c, timers: fn(c.timers) }));

  const editRound = (fn: (r: Round) => void) =>
    updateWeek(key, (w) => {
      fn(w.rounds.find((x) => x.id === R.id)!);
      return w;
    });

  /** The AI's order: a second opinion for people signed in. The order worked out here needs neither account nor signal. */
  const askAi = async () => {
    setBusy(true);
    setNotice("");
    try {
      const res = await fetch("/api/cook-order", {
        method: "POST",
        headers: { "content-type": "application/json", ...(await authHeader()) },
        body: JSON.stringify({
          dishes: dishes.map(({ recipe: r, portions }) => ({
            title: r.title,
            portions,
            servings: r.servings,
            ingredients: r.ingredients.map((x) => `${x.qty ?? ""} ${x.unit} ${x.name}`.trim()),
            steps: r.steps,
            base: (() => {
              const b = baseOf(r);
              return b ? baseById(b).name : "";
            })(),
          })),
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const plan = { ...planFromAi((await res.json()).plan), made: planKey(R, week.cells) };
      editRound((r) => {
        r.cookPlan = plan;
        r.cookStyle = "ai";
      });
    } catch {
      setNotice("Couldn’t get the AI’s order just now, so this is still the one worked out on your phone.");
    } finally {
      setBusy(false);
    }
  };

  let body: ReactNode;
  let foot: ReactNode = null;
  let i = -1;

  if (!dishes.length) {
    body = (
      <EmptyState
        title="No mains planned for this cook"
        body="Plan this cook first, then come back to cook it."
        action={
          <ButtonLink href={`/plan?build=${R.id}`} size="sm">
            Plan this cook
          </ButtonLink>
        }
      />
    );
  } else {
    const burners = burnersOf(data.prefs);
    const together = togetherPlan(R, week.cells, burners);
    // An AI order made before the dishes changed is out of date, so it's dropped for the one worked out here.
    const ai = R.cookStyle === "ai" && R.cookPlan?.made === planKey(R, week.cells) ? R.cookPlan : null;
    const style: CookStyle = ai ? "ai" : R.cookStyle === "each" && dishes.length > 1 ? "each" : "together";
    const plan = ai ?? (style === "each" ? fallbackPlan(R, week.cells) : together.plan);
    const steps = plan.steps;
    if (Number.isInteger(stepParam) && stepParam >= 0) i = Math.min(stepParam, steps.length);

    const startTimer = (minutes: number) => {
      unlockSound();
      const r = dishOf(steps[i]);
      const end = Date.now() + minutes * 60_000;
      setTimers((ts) => [...ts.filter((t) => t.step !== i), { step: i, dish: shortName(r?.title ?? "Timer"), recipe: r?.id ?? "", end }]);
    };

    if (i === -1) {
      const setStyle = (s: CookStyle) => {
        if (s === style) return;
        setNotice("");
        // Steps are numbered differently in each order, so a place kept in one means nothing in another.
        forgetCooking(place);
        if (s === "ai" && R.cookPlan?.made !== planKey(R, week.cells)) void askAi();
        else editRound((r) => (r.cookStyle = s));
      };
      body = (
        <CookStart
          round={R}
          week={week}
          pantry={data.pantry}
          dishes={dishes}
          together={together}
          plan={plan}
          style={style}
          burners={burners}
          canAsk={!!sync.email}
          busy={busy}
          notice={notice}
          onStyle={setStyle}
          onBurners={(n) => {
            forgetCooking(place);
            updatePrefs((p) => ({ ...p, burners: n }));
          }}
        />
      );
      const at = Math.min(cooking.step, steps.length - 1);
      const go = (n: number) => {
        unlockSound();
        setI(n);
      };
      foot =
        at > 0 && !R.cooked ? (
          <>
            <Button block onClick={() => go(at)}>
              Carry on from step {at + 1}
            </Button>
            <Button
              variant="secondary"
              block
              onClick={() => {
                forgetCooking(place);
                go(0);
              }}
            >
              Start again
            </Button>
          </>
        ) : (
          <Button block disabled={busy} onClick={() => go(0)}>
            Start · {steps.length} steps
          </Button>
        );
    } else if (i < steps.length) {
      const s = steps[i];
      const minutes = timerMinutes(s);
      const running = cooking.timers.some((t) => t.step === i);
      const next = i + 1 < steps.length ? "Next" : "Portion and store";
      // The order counts on these waits, so the easy thing to tap is the one that starts the timer.
      const offerTimer = !!s.waits && !!minutes && !running;
      body = (
        <CookStepView
          plan={plan}
          i={i}
          cooking={cooking}
          notice={notice}
          aloud={aloud}
          onStep={setI}
          onTick={(id) =>
            updateCooking(place, (c) => {
              const { [id]: was, ...rest } = c.ticked;
              return { ...c, ticked: was ? rest : { ...rest, [id]: true } };
            })
          }
          onTimers={setTimers}
          onStart={startTimer}
        />
      );
      foot = (
        <>
          <div className={styles.pair}>
            <Button variant="secondary" onClick={() => setI(i - 1)}>
              Back
            </Button>
            {offerTimer ? (
              <Button
                onClick={() => {
                  startTimer(minutes);
                  setI(i + 1);
                }}
              >
                Start timer, next step
              </Button>
            ) : (
              <Button onClick={() => setI(i + 1)}>{next}</Button>
            )}
          </div>
          {offerTimer && (
            <Button variant="text" block onClick={() => setI(i + 1)}>
              Next without a timer
            </Button>
          )}
        </>
      );
    } else {
      const done = () => {
        forgetCooking(place);
        editRound((r) => (r.cooked = true));
        track("cook_finished", { style });
        router.push("/");
      };
      // Each meal listed is one container's worth for everyone, so say how many portions that is.
      const eachHolds = householdSize() > 1 ? ` (${householdSize()} portions per meal)` : "";
      body = (
        <>
          <span className="t-eyebrow">Last step</span>
          <h1 className="t-h1">Portion and store</h1>
          <p className="t-muted">Let everything cool, then split it into containers. Eat the fridge ones first.</p>
          {storePlan(R, week.cells, weekStart).map(({ recipe: r, fridge, freezer, sides: withSides }) => (
            <section key={r.id} className={styles.card}>
              <div className={styles.dish}>
                <BowlIllustration recipe={r} size={44} decorative />
                <h2 className={styles.dishName}>{r.title}</h2>
              </div>
              <p className="t-small">
                <b>Fridge{eachHolds}:</b> {fridge.join(", ") || "none"}
              </p>
              {freezer.length > 0 && (
                <p className="t-small">
                  <b>Freezer{eachHolds}:</b> {freezer.join(", ")}. Move each to the fridge the night before.
                </p>
              )}
              {withSides.length > 0 && <p className="t-small">Serve with {listWords(withSides)}.</p>}
              {keepApart(r) && <p className="t-small t-muted">{keepApart(r)}</p>}
            </section>
          ))}
          {plan.storeTips.length > 0 && (
            <section className={styles.subtle}>
              <h2 className="t-h3">Tips</h2>
              {plan.storeTips.map((t) => (
                <p key={t} className="t-small">
                  {t}
                </p>
              ))}
            </section>
          )}
        </>
      );
      foot = (
        <>
          <Button block onClick={done}>
            Done cooking
          </Button>
          {steps.length > 0 && (
            <Button variant="secondary" block onClick={() => setI(steps.length - 1)}>
              Back
            </Button>
          )}
        </>
      );
    }
  }

  return (
    <div className={builder.overlay} role="dialog" aria-modal="true" aria-label={`Cook day, ${roundLabel(R, weekStart)}`}>
      <div className={builder.top}>
        <IconButton label="Close" onClick={close}>
          <Icon name="close" size={20} />
        </IconButton>
        <span className={`t-label t-muted ${styles.which}`}>Cook day · {roundLabel(R, weekStart)}</span>
        {i >= 0 && canSpeak() ? (
          <IconButton
            label="Read steps aloud"
            aria-pressed={aloud}
            className={aloud ? styles.on : undefined}
            onClick={() => {
              if (aloud) stopSpeaking();
              setAloud(!aloud);
            }}
          >
            <Icon name={aloud ? "sound" : "soundOff"} size={20} />
          </IconButton>
        ) : (
          <span className={styles.spacer} />
        )}
      </div>
      <div id="cook-scroll" className={builder.scroll}>
        <div key={i} className={`${builder.body} ${styles.enter}`} data-dir={dir > 0 ? "next" : dir < 0 ? "prev" : undefined}>
          {body}
        </div>
      </div>
      {foot && <div className={builder.foot}>{foot}</div>}
    </div>
  );
}
