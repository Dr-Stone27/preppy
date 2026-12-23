import { shortName } from "@/domain/plan/cook";
import type { Session } from "@/domain/plan/schedule";
import type { Recipe } from "@/domain/recipes/types";
import { duration } from "@/lib/words";
import styles from "./CookTimeline.module.css";

/** How the dishes overlap: a lane each, solid where the cook is busy with it and soft where it cooks by itself. */
export function CookTimeline({ session, dishes, ready }: { session: Session; dishes: Recipe[]; ready: number }) {
  const total = session.minutes + ready;
  const pct = (m: number) => `${(m / total) * 100}%`;
  const every = total > 200 ? 60 : 30;
  const marks = Array.from({ length: Math.floor((total * 0.96) / every) + 1 }, (_, i) => i * every);
  const busy = (d: number) => session.slots.filter((s) => s.dish === d).reduce((a, s) => a + s.hands, 0);
  return (
    <div className={styles.timeline}>
      <ul className={styles.lanes}>
        {dishes.map((r, d) => {
          const mine = session.slots.filter((s) => s.dish === d);
          return (
            <li key={r.id}>
              <span className={styles.name}>{shortName(r.title)}</span>
              <span className={styles.lane} aria-hidden>
                {mine.map((s, i) => (
                  <span key={i}>
                    {s.end > s.free && <i className={styles.wait} style={{ left: pct(ready + s.free), width: pct(s.end - s.free) }} />}
                    <i className={styles.hands} style={{ left: pct(ready + s.start), width: pct(s.free - s.start) }} />
                  </span>
                ))}
              </span>
              <span className="visually-hidden">
                {`Starts ${duration(ready + mine[0].start)} in, needs about ${duration(busy(d))} of your time, and is done by ${duration(ready + Math.max(...mine.map((s) => s.end)))}.`}
              </span>
            </li>
          );
        })}
      </ul>
      <div className={styles.axis} aria-hidden>
        {marks.map((m) => (
          <span key={m} style={{ left: pct(m) }}>
            {m === 0 ? "Start" : m % 60 === 0 ? `${m / 60} h` : m < 60 ? `${m} min` : ""}
          </span>
        ))}
      </div>
      <p className={styles.legend}>
        <span>
          <i className={styles.hands} /> You’re busy
        </span>
        <span>
          <i className={styles.wait} /> Cooking by itself
        </span>
      </p>
    </div>
  );
}
