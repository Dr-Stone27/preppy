import { recipeById } from "@/domain/recipes/library";
import { goesInFreezer, startTheDayBefore } from "./cook";
import { addDays, dayName, ymd } from "./dates";
import type { ReminderTimes, Round, Week } from "./types";
import { cellKey, recipesFor, roundMains, SLOTS } from "./week";

/** Reminders for a cook, as events the phone's own calendar can ring for. Preppy can't: it has no notifications. */
export type Reminder = { id: string; title: string; note: string; start: Date; minutes: number };

export const DEFAULT_TIMES: ReminderTimes = { shop: "10:00", cook: "14:00", thaw: "20:00" };

const at = (d: Date, time: string) => {
  const [h, m] = time.split(":").map(Number);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h || 0, m || 0);
};

/** Shop the day before, start any overnight marinade, cook, and move frozen meals to the fridge. Only what's still ahead. */
export function remindersFor(R: Round, week: Week, weekStart: Date, times: ReminderTimes, cookMinutes: number, now: Date): Reminder[] {
  const cook = addDays(weekStart, R.cook);
  const mains = recipesFor(roundMains(R, week.cells));
  const names = mains.map((r) => r.title).join(", ");
  const day = dayName(weekStart, R.cook, true);
  const before = startTheDayBefore(mains);
  const out: Reminder[] = [
    { id: "shop", title: `Shop for ${day}’s cook`, note: names, start: at(addDays(cook, -1), times.shop), minutes: 60 },
    ...(before.length ? [{ id: "before", title: `Start the marinade for ${day}’s cook`, note: before.join(", "), start: at(addDays(cook, -1), times.thaw), minutes: 20 }] : []),
    { id: "cook", title: "Cook day", note: names, start: at(cook, times.cook), minutes: Math.max(30, Math.ceil(cookMinutes / 15) * 15) },
  ];
  for (const d of R.days) {
    if (!goesInFreezer(R, d)) continue;
    const meals = SLOTS.flatMap((s) => {
      const r = s.kind === "main" ? recipeById(week.cells[cellKey(d, s.id)]?.r ?? "") : undefined;
      return r ? [`${s.label}: ${r.title}`] : [];
    });
    if (meals.length) out.push({ id: `thaw-${d}`, title: "Move tomorrow’s meals from freezer to fridge", note: meals.join(", "), start: at(addDays(weekStart, d - 1), times.thaw), minutes: 10 });
  }
  return out.filter((r) => r.start > now);
}

const stamp = (d: Date) => `${ymd(d).replace(/-/g, "")}T${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}00`;
const text = (s: string) => s.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r?\n/g, "\\n");

/** Calendar lines may be at most 75 bytes; longer ones continue on a line that starts with a space. */
function fold(line: string) {
  const enc = new TextEncoder();
  let out = "";
  let n = 0;
  for (const c of line) {
    const size = enc.encode(c).length;
    if (n + size > 74) {
      out += "\r\n ";
      n = 1;
    }
    out += c;
    n += size;
  }
  return out;
}

/** An .ics file. Times are the phone's own local time. The same cook keeps the same ids, so adding it again updates it. */
export function icsOf(cookId: string, reminders: Reminder[], made: Date): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Preppy//Cook reminders//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...reminders.flatMap((r) => [
      "BEGIN:VEVENT",
      `UID:${cookId}-${r.id}@preppy`,
      `DTSTAMP:${made.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
      `DTSTART:${stamp(r.start)}`,
      `DTEND:${stamp(new Date(r.start.getTime() + r.minutes * 60_000))}`,
      `SUMMARY:${text(r.title)}`,
      `DESCRIPTION:${text(r.note)}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${text(r.title)}`,
      "TRIGGER:PT0M",
      "END:VALARM",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
