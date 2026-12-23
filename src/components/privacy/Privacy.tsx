import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import prefs from "@/components/prefs/Preferences.module.css";
import styles from "./Privacy.module.css";

/** What Preppy keeps, where, and how to remove it. */
export function Privacy() {
  return (
    <div className={`${prefs.page} ${prefs.screen}`}>
      <Link href="/" className={prefs.back}>
        <Icon name="back" size={20} />
        Home
      </Link>
      <h1 className="t-h1">Privacy</h1>
      <div className={styles.body}>
        <p>Preppy is a small app in early testing. This page says what it keeps, where, and how to remove it.</p>

        <h2 className="t-h3">On this device</h2>
        <p>Your plans, pantry, settings and the recipes you save are kept in this browser, so Preppy works without an account. Preppy’s own pages are kept here too, so it opens with no signal.</p>

        <h2 className="t-h3">With an account</h2>
        <p>
          Your email address, plus a copy of your plans, pantry, settings and saved recipes so they follow you to other devices. These are stored with Supabase in
          Ireland. Preppy also counts how many posts you have read each day, to keep the recipe reader fair for everyone.
        </p>

        <h2 className="t-h3">The recipe reader</h2>
        <p>
          The caption and link you give it are sent to Google’s Gemini AI to turn into a recipe. Preppy uses Gemini’s free tier, under which Google may use
          what is sent to improve its products, so leave anything personal out.
        </p>

        <h2 className="t-h3">Recipes you share</h2>
        <p>
          A recipe you save stays private unless you switch on Share with everyone on its page. A shared recipe can be read and copied by anyone using Preppy,
          with the first name you choose, if any. Your email is never shown. Switching it off or deleting the recipe takes it out of the library; copies other
          cooks already saved stay with them. Recipes reported by several people are hidden until they’re checked.
        </p>

        <h2 className="t-h3">How Preppy is used</h2>
        <p>
          Preppy records which screens are opened and a few steps, like finishing setup or planning a cook, using PostHog. This shows where the app is confusing. It
          does not record what you type, and it is not used for advertising.
        </p>

        <h2 className="t-h3">Emails</h2>
        <p>Only sign-in emails. No newsletters.</p>

        <h2 className="t-h3">Removing it</h2>
        <p>
          <Link href="/settings">Settings</Link> → Delete my account removes your account, everything saved to it and every recipe you shared. Signing out clears this device.
        </p>

        <h2 className="t-h3">Calorie estimates</h2>
        <p>
          Where a recipe doesn&rsquo;t state its own numbers, Preppy works them out from the ingredients, using USDA FoodData Central and the FAO/INFOODS
          Food Composition Table for Western Africa (2019; Vincent et al., Rome, FAO, 2020). Sides count as one person&rsquo;s usual portion, like 200 g of rice or a 250 g swallow. They&rsquo;re estimates, marked as such.
        </p>

        <p>Nothing is sold or shared for advertising. Questions: reply to any sign-in email.</p>
        <p className="t-small t-muted">Updated 1 December 2026.</p>
      </div>
    </div>
  );
}
