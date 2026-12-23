"use client";

/**
 * Where you are in a cook, its running timers and what's been ticked off. Kept on this phone only (a timer on someone
 * else's phone is no use), and outlives closing the app, so a reload at the stove loses nothing.
 */
import { useEffect, useState, useSyncExternalStore } from "react";

/** A running timer. Several can run at once. `quiet` means its alarm has been dealt with. */
export type Timer = { step: number; dish: string; recipe: string; end: number; quiet?: boolean };
export type Cooking = { step: number; timers: Timer[]; ticked: Record<string, true>; seen: number };

const KEY = "preppy:cooking";
const FORGET_AFTER = 36 * 60 * 60_000;
const NONE: Record<string, Cooking> = {};
let all: Record<string, Cooking> | null = null;
const listeners = new Set<() => void>();

function read(): Record<string, Cooking> {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, Cooking>;
    return Object.fromEntries(Object.entries(x).filter(([, c]) => Array.isArray(c?.timers) && c.seen > Date.now() - FORGET_AFTER));
  } catch {
    return {};
  }
}

const snapshot = () => (all ??= read());

function write(next: Record<string, Cooking>) {
  all = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: it lasts for this visit */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

export const cookingKey = (week: string, round: string) => `${week}|${round}`;

/** Every cook in progress on this phone, keyed "week|round". */
export const useCooking = () => useSyncExternalStore(subscribe, snapshot, () => NONE);

/** Change one cook. Call it from taps and timers, never while rendering. */
export function updateCooking(key: string, fn: (c: Cooking) => Cooking) {
  const now = snapshot();
  write({ ...now, [key]: { ...fn(now[key] ?? { step: -1, timers: [], ticked: {}, seen: 0 }), seen: Date.now() } });
}

export function forgetCooking(key: string) {
  const { [key]: gone, ...rest } = snapshot();
  if (gone) write(rest);
}

/** The time, refreshed every `ms` while `on`. */
export function useNow(on: boolean, ms = 500) {
  const [now, setNow] = useState(() => (typeof window === "undefined" ? 0 : Date.now()));
  useEffect(() => {
    if (!on) return;
    const first = setTimeout(() => setNow(Date.now()), 0);
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [on, ms]);
  return now;
}

export const secondsLeft = (t: Timer, now: number) => Math.max(0, Math.round((t.end - now) / 1000));

/** "4:05", or "1:12:30" past an hour. */
export function clock(secs: number) {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = String(secs % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
