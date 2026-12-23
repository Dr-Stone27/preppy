/*
 * Keeps Preppy working with no signal: in a shop with thick walls, or a kitchen the wifi doesn't reach.
 * Plans already live on the device; this keeps the pages themselves here too. No one's data goes in these caches.
 *
 * Pages: from the network when it answers in time, otherwise the copy kept here.
 * Built files and pictures: from the copy kept here, since their addresses change when they do.
 * Anything else (recipe reader, accounts, other sites) is left alone.
 */
const VERSION = new URL(self.location.href).searchParams.get("v") || "0";
const PAGES = `pages-${VERSION}`;
const FILES = "files";
const SLOW = 4000;
const MAIN = ["/", "/plan", "/plan/cook", "/shop", "/library", "/library/saved", "/add", "/what-can-i-make", "/settings", "/account"];

/** A page's address without what follows it: every page here is the same file whatever the query says. */
const pageKey = (url) => new URL(new URL(url).pathname, self.location.origin).href;
const isFile = (path) => path.startsWith("/_next/static/") || path.startsWith("/items/") || path.startsWith("/icons/");
const filesIn = (html) => [...new Set(html.match(/\/_next\/static\/[^"'\\\s)?]+\.(?:js|css|woff2)/g) || [])];
const good = (res) => res && res.ok && !res.redirected && res.type === "basic";

/**
 * Keeps a page and every file it needs. Files first, so a kept page always opens.
 * Cookies go along because Vercel previews turn away anyone not signed in; the pages are the same for everyone.
 */
async function keepPage(path) {
  const res = await fetch(path, { cache: "no-cache", credentials: "same-origin" });
  if (!good(res)) return;
  const files = await caches.open(FILES);
  const need = filesIn(await res.clone().text());
  await Promise.all(
    need.map(async (f) => {
      if (await files.match(f)) return;
      const r = await fetch(f);
      if (!good(r)) throw new Error(f);
      await files.put(f, r);
    }),
  );
  await (await caches.open(PAGES)).put(pageKey(res.url), res);
}

self.addEventListener("install", (e) => {
  e.waitUntil(Promise.all(MAIN.map(keepPage)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith("pages-") && name !== PAGES) await caches.delete(name);
      // Built files no kept page points at go too, except the newest, which an open tab may still want.
      const pages = await caches.open(PAGES);
      const wanted = new Set();
      for (const req of await pages.keys()) for (const f of filesIn(await (await pages.match(req)).text())) wanted.add(f);
      const files = await caches.open(FILES);
      const spare = (await files.keys()).filter((r) => {
        const { pathname } = new URL(r.url);
        return pathname.startsWith("/_next/static/") && !wanted.has(pathname);
      });
      await Promise.all(spare.slice(0, Math.max(0, spare.length - 60)).map((r) => files.delete(r)));
      await self.clients.claim();
    })(),
  );
});

/** The app says which recipes are planned, so their pages open on cook day too. */
self.addEventListener("message", (e) => {
  const paths = Array.isArray(e.data && e.data.keep) ? e.data.keep.filter((p) => typeof p === "string" && /^\/library\/[\w-]+$/.test(p)).slice(0, 30) : [];
  e.waitUntil(
    (async () => {
      const pages = await caches.open(PAGES);
      for (const p of paths) if (!(await pages.match(pageKey(new URL(p, self.location.origin).href)))) await keepPage(p).catch(() => {});
    })(),
  );
});

/** For a page that was never opened with signal. Drawn here, so it needs nothing else to load. */
const noSignal = () =>
  new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>No signal · Preppy</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:16px;padding:24px;background:#fffdf9;color:#1e1b18;font:17px/1.5 system-ui,sans-serif;text-align:center}h1{margin:0;font:500 28px/1.2 Georgia,serif}p{margin:0;max-width:34ch}a{justify-self:center;display:grid;place-items:center;min-height:52px;padding:0 24px;border-radius:16px;background:#2f4d52;color:#fff;font-weight:600;text-decoration:none}</style>
<h1>No signal for this page</h1><p>Your plan, shopping list and cook day all work without it. This page opens once you’re back online.</p><a href="/">Go to this week</a></html>`,
    { status: 503, headers: { "content-type": "text/html; charset=utf-8" } },
  );

async function page(e) {
  const key = pageKey(e.request.url);
  const kept = await (await caches.open(PAGES)).match(key);
  const fresh = fetch(e.request).then(async (res) => {
    if (good(res) && (res.headers.get("content-type") || "").includes("text/html")) {
      const copy = res.clone();
      e.waitUntil(caches.open(PAGES).then((c) => c.put(key, copy)).catch(() => {}));
    }
    return res;
  });
  if (!kept) return fresh.catch(noSignal);
  // One bar of signal is worse than none: don't leave someone looking at a blank page.
  const late = new Promise((done) => setTimeout(() => done(kept), SLOW));
  return Promise.race([fresh.catch(() => kept), late]);
}

async function file(e) {
  const kept = await caches.match(e.request, { ignoreVary: true });
  if (kept) return kept;
  const res = await fetch(e.request);
  if (good(res)) {
    const copy = res.clone();
    e.waitUntil(caches.open(FILES).then((c) => c.put(e.request, copy)).catch(() => {}));
  }
  return res;
}

self.addEventListener("fetch", (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") e.respondWith(page(e));
  else if (isFile(url.pathname)) e.respondWith(file(e));
});
