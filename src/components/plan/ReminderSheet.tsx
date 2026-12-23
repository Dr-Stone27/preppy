"use client";

import { useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { DEFAULT_TIMES, icsOf, remindersFor } from "@/domain/plan/calendar";
import { burnersOf, togetherPlan } from "@/domain/plan/cook";
import { DAYS, dateLabel, weekKey } from "@/domain/plan/dates";
import type { ReminderTimes, Round, Week } from "@/domain/plan/types";
import { roundLabel } from "@/domain/plan/week";
import { track } from "@/lib/analytics";
import { sendFile } from "@/lib/handover";
import { updatePrefs, useData } from "@/state/store";
import styles from "./Plan.module.css";

const TIMES: { id: keyof ReminderTimes; label: string }[] = [
  { id: "shop", label: "Shop at" },
  { id: "cook", label: "Cook at" },
  { id: "thaw", label: "Evening jobs at" },
];

/** Puts a cook's shopping, cooking and thawing into the phone's calendar, which can ring for them. */
export function RemindMe({ round: R, week, weekStart }: { round: Round; week: Week; weekStart: Date }) {
  const data = useData();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState<Date | null>(null);
  const [note, setNote] = useState("");
  if (!data) return null;
  const times = { ...DEFAULT_TIMES, ...data.prefs.reminders };
  const list = open && now ? remindersFor(R, week, weekStart, times, togetherPlan(R, week.cells, burnersOf(data.prefs)).plan.minutes ?? 90, now) : [];

  const add = async () => {
    const label = roundLabel(R, weekStart);
    const res = await sendFile(`${label.toLowerCase().replace(/\s+/g, "-")}.ics`, "text/calendar", icsOf(`${weekKey(weekStart)}-${R.id}`, list, new Date()));
    if (res === "cancelled") return;
    track("reminders_added", { count: list.length });
    setNote(res === "saved" ? "Saved as a calendar file. Open it to add the reminders." : "Pick your calendar to add the reminders.");
  };

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setNow(new Date());
          setNote("");
          setOpen(true);
        }}
      >
        <Icon name="bell" size={20} />
        Remind me
      </Button>
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Add to your calendar"
        footer={
          <Button block disabled={!list.length} onClick={add}>
            Add {list.length === 1 ? "1 reminder" : `${list.length} reminders`}
          </Button>
        }
      >
        <div className={styles.sheetBody}>
          <p className="t-small t-muted">Your calendar will alert you, even with Preppy closed.</p>
          <div className={styles.times}>
            {TIMES.map((t) => (
              <label key={t.id}>
                <span className="t-label t-muted">{t.label}</span>
                <input type="time" value={times[t.id]} onChange={(e) => e.target.value && updatePrefs((p) => ({ ...p, reminders: { ...times, [t.id]: e.target.value } }))} />
              </label>
            ))}
          </div>
          {list.length ? (
            <ul className={styles.reminders}>
              {list.map((r) => (
                <li key={r.id}>
                  <b>{r.title}</b>
                  <span className="t-small t-muted">
                    {DAYS[r.start.getDay()]} {dateLabel(r.start)}, {r.start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="t-small">Everything for this cook has already passed.</p>
          )}
          {note && (
            <p className="t-small" role="status">
              {note}
            </p>
          )}
        </div>
      </BottomSheet>
    </>
  );
}
