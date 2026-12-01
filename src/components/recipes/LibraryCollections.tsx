"use client";

import Link from "next/link";
import { BowlIllustration } from "@/components/bowl/BowlIllustration";
import { Icon } from "@/components/ui/Icon";
import { cuisineOf } from "@/domain/bowl/fromRecipe";
import type { CuisineFamily } from "@/domain/bowl/types";
import { baseById, baseOf, basesIn, BASES, type BaseId } from "@/domain/recipes/bases";
import { goalOf } from "@/domain/plan/week";
import { recipeHref } from "@/domain/recipes/library";
import { macrosOf } from "@/domain/recipes/nutrition";
import { CUISINE_LABEL, cuisinesIn } from "@/domain/recipes/search";
import type { Recipe } from "@/domain/recipes/types";
import styles from "./LibraryCollections.module.css";

/** Each flavour base keeps its own soft card colour (DESIGN.md: collections carry their own soft tint). */
const BASE_TINT: Record<BaseId, string> = {
  pepper: "var(--color-danger-soft)",
  palm: "var(--color-accent-soft)",
  curry: "var(--color-warning-soft)",
  "pepper-soup": "var(--color-surface-subtle)",
  soy: "var(--color-action-soft)",
  yogurt: "var(--color-success-soft)",
  rub: "var(--color-accent-soft)",
};

/** A collection, as it appears in the address: "base:pepper", "cuisine:nigerian", "sweet", "you" or "shared". */
export type CollectionKey = string;

const CUISINES = new Set(Object.keys(CUISINE_LABEL));

/** Collections by calories and protein per portion (the dish alone, before a side), stated or estimated. */
const BY_NUMBERS = {
  lighter: { title: "Lighter dishes", note: "up to 500 kcal a portion", tint: "var(--color-success-soft)", keep: (k: number, p: number) => k > 0 && k <= 500 && p >= 0 },
  protein: { title: "High protein", note: "40 g protein or more a portion", tint: "var(--color-action-soft)", keep: (_k: number, p: number) => p >= 40 },
  hearty: { title: "Filling dishes", note: "700 kcal or more a portion", tint: "var(--color-warning-soft)", keep: (k: number) => k >= 700 },
} as const;
type NumbersKey = keyof typeof BY_NUMBERS;
const byNumbers = (key: NumbersKey, list: Recipe[]) =>
  list.filter((r) => {
    const m = r.kind === "main" ? macrosOf(r) : null;
    return m ? BY_NUMBERS[key].keep(m.kcal ?? 0, m.protein ?? 0) : false;
  });
/** The rows a goal puts first. Keeping as you are shows the two that help most people plan. */
const GOAL_ROWS = { lose: ["lighter", "protein"], keep: ["lighter", "protein"], gain: ["protein", "hearty"] } as const;

/** The recipes in a collection, its name, and its base when it is one. Null when the key isn't a collection. */
export function collection(key: CollectionKey, recipes: Recipe[]) {
  const [kind, id] = key.split(":");
  if (kind === "base" && BASES.some((b) => b.id === id)) {
    const base = baseById(id as BaseId);
    return { title: base.name, base, list: recipes.filter((r) => r.origin !== "shared" && baseOf(r) === base.id) };
  }
  if (kind === "cuisine" && CUISINES.has(id)) {
    return { title: CUISINE_LABEL[id as CuisineFamily], list: recipes.filter((r) => r.kind === "main" && r.origin !== "shared" && cuisineOf(r) === id) };
  }
  if (kind === "goal" && id in BY_NUMBERS) {
    const k = id as NumbersKey;
    return { title: BY_NUMBERS[k].title, list: byNumbers(k, recipes.filter((r) => r.origin !== "shared")) };
  }
  if (kind === "sweet") return { title: "Breakfast & sweets", list: recipes.filter((r) => r.kind === "sweet" && r.origin !== "shared") };
  if (kind === "all") return { title: "All recipes", list: recipes.filter((r) => r.origin !== "shared") };
  if (kind === "you") return { title: "Saved by you", list: recipes.filter((r) => r.origin === "you") };
  if (kind === "shared") return { title: "From other cooks", list: recipes.filter((r) => r.origin === "shared") };
  return null;
}

/** The dishes that best stand for a collection go first: mains, and rice dishes first among those. */
const covers = (list: Recipe[]) =>
  [...list].sort((a, b) => Number(b.kind === "main") - Number(a.kind === "main") || Number(/jollof|rice/i.test(b.title)) - Number(/jollof|rice/i.test(a.title)));

const count = (n: number) => (n === 1 ? "1 dish" : `${n} dishes`);

/** The library's front page: flavour bases as stacked cards, cuisines as bowl tiles, then sweets and your own. */
export function CollectionsHome({
  recipes,
  onOpen,
  shared,
}: {
  recipes: Recipe[];
  onOpen: (key: CollectionKey) => void;
  /** Other cooks' newest recipes: null when accounts aren't on, so the row doesn't show. */
  shared: { recipe: Recipe; by: string | null }[] | "loading" | "error" | null;
}) {
  const own = recipes.filter((r) => r.origin !== "shared");
  const mains = own.filter((r) => r.kind === "main");
  const sweets = own.filter((r) => r.kind === "sweet");
  const yours = own.filter((r) => r.origin === "you");

  return (
    <div className={styles.wrap}>
      {/* The screen's one loud thing: flavour bases, the answer to "what should I cook?" for a batch cook. */}
      <section className={`${styles.shelf} ${styles.heroShelf}`}>
        <div className={styles.shelfHead}>
          <h2 className="t-h2">Cook by flavour base</h2>
          <p className="t-small t-muted">Dishes that start the same way. Make the base once, cook several.</p>
        </div>
        <div className={styles.rail}>
          {basesIn(own).map((b) => {
            const list = own.filter((r) => baseOf(r) === b.id);
            return (
              <button key={b.id} type="button" className={styles.deck} onClick={() => onOpen(`base:${b.id}`)}>
                <span className={styles.deckBack} aria-hidden />
                <span className={styles.deckMid} aria-hidden />
                <span className={styles.deckFront} style={{ background: BASE_TINT[b.id] }}>
                  <Fan recipes={list} size={72} />
                  <span className={styles.deckTitle}>{b.name}</span>
                  <span className="t-label t-muted">{count(list.length)}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className={styles.shelf}>
        <div>
          <h2 className="t-h3">For your goal</h2>
          <p className="t-small t-muted">Calories and protein for one portion, not counting the side. Most are estimates.</p>
        </div>
        {GOAL_ROWS[goalOf()].map((k) => {
          const list = byNumbers(k, own);
          return list.length > 0 ? (
            <Banner key={k} title={BY_NUMBERS[k].title} note={`${count(list.length)} · ${BY_NUMBERS[k].note}`} recipes={list} tint={BY_NUMBERS[k].tint} onClick={() => onOpen(`goal:${k}`)} />
          ) : null;
        })}
      </section>

      <section className={styles.shelf}>
        <h2 className="t-h3">By cuisine</h2>
        <div className={styles.tiles}>
          {cuisinesIn(own).map((c) => {
            const list = mains.filter((r) => cuisineOf(r) === c);
            return (
              <button key={c} type="button" className={styles.tile} onClick={() => onOpen(`cuisine:${c}`)}>
                <BowlIllustration recipe={covers(list)[0]} size={88} decorative />
                <span className={styles.pill}>
                  {CUISINE_LABEL[c]} <span className="t-muted">{list.length}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {shared !== null && (
        <section className={styles.shelf}>
          <div className={styles.shelfTop}>
            <h2 className="t-h3">New from other cooks</h2>
            {Array.isArray(shared) && shared.length > 0 && (
              <button type="button" className={styles.seeAll} onClick={() => onOpen("shared")}>
                See all
              </button>
            )}
          </div>
          {shared === "loading" ? (
            <p className="t-small t-muted" aria-busy="true">
              Loading what other cooks shared…
            </p>
          ) : shared === "error" ? (
            <p className="t-small t-muted">Couldn’t load recipes from other cooks just now.</p>
          ) : shared.length === 0 ? (
            <p className="t-small t-muted">Nothing shared yet. Share one of your saved recipes from its page and it shows up here for everyone.</p>
          ) : (
            <div className={styles.rail}>
              {shared.slice(0, 8).map(({ recipe: r, by }) => (
                <Link key={r.id} href={recipeHref(r)} className={styles.mini}>
                  <BowlIllustration recipe={r} size={76} decorative />
                  <span className={styles.miniTitle}>{r.title}</span>
                  <span className="t-label t-muted">{by ? `by ${by}` : "by a Preppy cook"}</span>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      <section className={styles.shelf}>
        <h2 className="t-h3">More to browse</h2>
        <Banner title="All recipes" note={count(own.length)} recipes={mains} tint="var(--color-surface)" onClick={() => onOpen("all")} />
        {sweets.length > 0 && <Banner title="Breakfast & sweets" note={count(sweets.length)} recipes={sweets} tint="var(--color-warning-soft)" onClick={() => onOpen("sweet")} />}
        {yours.length > 0 && <Banner title="Saved by you" note={count(yours.length)} recipes={yours} tint="var(--color-action-soft)" onClick={() => onOpen("you")} />}
      </section>
    </div>
  );
}

/** A collection card on its own soft tint. */
function Banner({ title, note, recipes, tint, onClick }: { title: string; note: string; recipes: Recipe[]; tint: string; onClick: () => void }) {
  return (
    <button type="button" className={styles.banner} style={{ background: tint }} onClick={onClick}>
      <Fan recipes={recipes} size={52} />
      <span className={styles.bannerText}>
        <span className={styles.deckTitle}>{title}</span>
        <span className="t-label t-muted">{note}</span>
      </span>
      <Icon name="chevron" size={20} />
    </button>
  );
}

/**
 * The header of an opened collection, on the hero card: the fanned bowls, its name and count, and for a flavour base,
 * how to make it once.
 */
export function CollectionHead({ collectionKey, recipes }: { collectionKey: CollectionKey; recipes: Recipe[] }) {
  const c = collection(collectionKey, recipes);
  if (!c) return null;
  return (
    <header className={styles.openHead} style={{ background: c.base ? BASE_TINT[c.base.id] : "var(--color-hero)" }}>
      {c.list.length > 0 && (
        <div className={styles.openBowls}>
          <Fan recipes={c.list} size={heroFanSize(c.list.length)} />
        </div>
      )}
      <h2 className="t-h1">{c.title}</h2>
      {c.list.length > 0 && <p className="t-label t-muted">{count(c.list.length)}</p>}
      {c.base && (
        <>
          <p className="t-small">{c.base.about}</p>
          <p className={styles.once}>
            <strong>Make it once:</strong> {c.base.once}
          </p>
        </>
      )}
    </header>
  );
}

/**
 * Fan size on a hero card: one or two bowls at 160px, three shrunk to fit a phone-width card (side bowls are 78% and
 * overlap by 30%), never below 88px.
 */
function heroFanSize(n: number, width = 276) {
  const k = Math.min(n, 3);
  const span = 1 + (k - 1) * 0.78 * 0.7;
  return Math.max(88, Math.min(160, Math.floor(width / span)));
}

/** Three bowls fanned out, the middle one in front: a collection at a glance. */
function Fan({ recipes, size }: { recipes: Recipe[]; size: number }) {
  const three = covers(recipes).slice(0, 3);
  const order = three.length === 3 ? [three[1], three[0], three[2]] : three;
  return (
    <span className={styles.fan} aria-hidden style={{ height: size }}>
      {order.map((r, i) => {
        const middle = three.length === 3 ? i === 1 : i === 0;
        const s = middle ? size : Math.round(size * 0.78);
        return (
          <span key={r.id} className={styles.fanItem} style={{ zIndex: middle ? 2 : 1, marginLeft: i ? -s * 0.3 : 0 }}>
            <BowlIllustration recipe={r} size={s} decorative />
          </span>
        );
      })}
    </span>
  );
}
