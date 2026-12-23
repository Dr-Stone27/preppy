"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { ring, unlockSound } from "@/lib/kitchen";
import { clock, secondsLeft, useCooking, useNow } from "@/state/cooking";
import styles from "./KitchenTimers.module.css";

const RING_EVERY = 6000;
const RING_FOR = 90_000;

/**
 * Rings when a cook-day timer runs out, whichever screen is open, and keeps ringing for a minute and a half or until
 * it's dealt with. Away from cook day it also shows the next timer above the tab bar, which leads back to its step.
 */
export function KitchenTimers() {
  const cooks = useCooking();
  const path = usePathname();
  const timers = Object.entries(cooks)
    .flatMap(([key, c]) => c.timers.map((t) => ({ ...t, key })))
    .sort((a, b) => a.end - b.end);
  const now = useNow(timers.length > 0);
  const rung = useRef(0);
  const ringing = timers.some((t) => !t.quiet && t.end <= now && now - t.end < RING_FOR);

  useEffect(() => {
    if (!ringing || now - rung.current < RING_EVERY) return;
    rung.current = now;
    ring();
  }, [ringing, now]);

  // After a reload the phone needs one tap before it will play sound again. Any tap will do.
  const any = timers.length > 0;
  useEffect(() => {
    if (!any) return;
    document.addEventListener("pointerdown", unlockSound);
    return () => document.removeEventListener("pointerdown", unlockSound);
  }, [any]);

  const next = timers[0];
  if (!next || path === "/plan/cook") return null;
  const left = secondsLeft(next, now);
  const [week, round] = next.key.split("|");
  return (
    <Link href={`/plan/cook?week=${week}&round=${round}&step=${next.step}`} className={styles.pill} data-done={left === 0 || undefined}>
      <span className={styles.name}>{next.dish}</span>
      <span className={styles.time}>{left ? clock(left) : "Ready"}</span>
      {timers.length > 1 && <span className={styles.more}>+{timers.length - 1}</span>}
      <span className="visually-hidden">Back to cook day</span>
    </Link>
  );
}
