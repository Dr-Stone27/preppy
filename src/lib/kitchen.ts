"use client";

/** The things a phone can do at the stove: stay lit, ring, and read a step out. Each is optional; without it the app still works. */
import { useEffect } from "react";

let ctx: AudioContext | null = null;

/** Phones only allow sound after a tap, so this runs on the tap that starts a timer or the cook. */
export function unlockSound() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== "running") void ctx.resume();
  } catch {
    /* no sound here: timers still show and buzz */
  }
}

/** Three rising notes, twice. Loud enough to hear over a fan. */
export function ring() {
  navigator.vibrate?.([300, 150, 300]);
  if (!ctx) return;
  // Without this an iPhone on silent plays nothing. It's only asked for when an alarm goes off.
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (session) session.type = "playback";
  if (ctx.state !== "running") void ctx.resume();
  const t0 = ctx.currentTime + 0.05;
  [0, 0.16, 0.32, 0.8, 0.96, 1.12].forEach((at, i) => {
    const osc = ctx!.createOscillator();
    const gain = ctx!.createGain();
    osc.type = "triangle";
    osc.frequency.value = [784, 988, 1319][i % 3];
    gain.gain.setValueAtTime(0.0001, t0 + at);
    gain.gain.exponentialRampToValueAtTime(0.6, t0 + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.45);
    osc.connect(gain).connect(ctx!.destination);
    osc.start(t0 + at);
    osc.stop(t0 + at + 0.5);
  });
}

/** Keeps the screen lit while `on`. The phone drops the lock when the app is hidden, so it's asked for again on return. */
export function useScreenOn(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const got = await navigator.wakeLock.request("screen");
        if (over) void got.release();
        else lock = got;
      } catch {
        /* low battery, or not allowed: the screen dims as usual */
      }
    };
    void ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, [on]);
}

export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

/** Units read badly as letters ("ml" comes out as "em el"), so they're written out for the voice. */
const SPOKEN: [RegExp, string][] = [
  [/(\d)\s*ml\b/g, "$1 millilitres"],
  [/(\d)\s*kg\b/g, "$1 kilos"],
  [/(\d)\s*g\b/g, "$1 grams"],
  [/\btbsp\b/g, "tablespoons"],
  [/\btsp\b/g, "teaspoons"],
  [/(\d)\s*°\s*C\b/g, "$1 degrees"],
  [/(\d)\s*[–-]\s*(\d)/g, "$1 to $2"],
  [/\bmins?\b/g, "minutes"],
];

export function speak(text: string) {
  if (!canSpeak()) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(SPOKEN.reduce((t, [from, to]) => t.replace(from, to), text));
  u.lang = "en-GB";
  u.rate = 0.95;
  speechSynthesis.speak(u);
}

export const stopSpeaking = () => {
  if (canSpeak()) speechSynthesis.cancel();
};
