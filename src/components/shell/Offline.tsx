"use client";

import { useEffect } from "react";
import { addDays, today0, weekKey } from "@/domain/plan/dates";
import { recipeById, recipeHref } from "@/domain/recipes/library";
import { useData } from "@/state/store";

/** Keeps Preppy's pages on the phone, so it opens with no signal. The work is in public/sw.js. */
export function Offline() {
  const data = useData();
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register(`/sw.js?v=${process.env.NEXT_PUBLIC_BUILD}`, { scope: "/", updateViaCache: "none" }).catch(() => {});
  }, []);

  // Recipe pages are only worth keeping for dishes in this week's cooks and later ones.
  const from = data ? weekKey(addDays(today0(), -7)) : "";
  const planned = data
    ? [
        ...new Set(
          Object.entries(data.weeks)
            .filter(([k]) => k >= from)
            .flatMap(([, w]) => Object.values(w.cells).map((c) => recipeById(c.r)))
            .filter((r) => r && r.origin !== "you")
            .map((r) => recipeHref(r!)),
        ),
      ].join(" ")
    : "";
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !planned || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage({ keep: planned.split(" ") })).catch(() => {});
  }, [planned]);
  return null;
}
