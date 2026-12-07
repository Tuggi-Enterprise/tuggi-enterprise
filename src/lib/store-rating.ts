import { APP_STORE_ID } from "./app-meta";

/**
 * The App Store score of the app, as a fact read from the store and never
 * written down (BR-COMUNICACAO-003, item 6.b, amended 2026-12-07, #1474/#1476).
 *
 * The four conditions of the rule, and where each one lives:
 *  (i)   the value is read by a process: the iTunes Lookup API, below. No
 *        constant, message or fallback carries a score;
 *  (ii)  the store is named next to the figure, and one store's score is that
 *        store's: this module reads the App Store only, and the copy says so;
 *  (iii) the same decimal the store page shows: one place, `formatRating`;
 *  (iv)  no successful read in the last seven days leaves the slot empty:
 *        `freshRating`.
 *
 * Pure on purpose (no Next import), so a spec can run it in Node. The read that
 * hits the network is `store-rating-server.ts`.
 */

/** The storefront that is read. The App Store score is per country, and the rule asks for it to be recorded. */
export const STORE_RATING_COUNTRY = "br";

/** BR-COMUNICACAO-003, 6.b(iv): seven days without a successful read and the slot is empty. */
export const STORE_RATING_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const STORE_RATING_LOOKUP_URL = `https://itunes.apple.com/lookup?id=${APP_STORE_ID}&country=${STORE_RATING_COUNTRY}`;

export type StoreRating = {
  store: "app_store";
  /** ISO 3166-1 alpha-2 of the storefront read, lowercase as the API takes it. */
  country: string;
  /** The average the API returns, unrounded. */
  value: number;
  count: number;
  /** ISO timestamp of the successful read. */
  readAt: string;
};

/**
 * The score out of a Lookup API answer, or null when the answer does not carry
 * one. A missing app, a zero count or a value outside 1..5 is not a score.
 */
export function parseLookup(body: unknown, readAt: string): StoreRating | null {
  const results = (body as { results?: unknown })?.results;
  if (!Array.isArray(results) || results.length === 0) return null;
  const app = results[0] as { averageUserRating?: unknown; userRatingCount?: unknown };
  const value = app.averageUserRating;
  const count = app.userRatingCount;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 1 || value > 5) return null;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 1) return null;
  return { store: "app_store", country: STORE_RATING_COUNTRY, value, count, readAt };
}

/** The rating while its read is younger than seven days, otherwise null (6.b(iv)). */
export function freshRating(rating: StoreRating | null, now: Date): StoreRating | null {
  if (!rating) return null;
  const age = now.getTime() - Date.parse(rating.readAt);
  if (!Number.isFinite(age) || age < 0 || age > STORE_RATING_MAX_AGE_MS) return null;
  return rating;
}

/**
 * The figure with the one decimal the App Store page shows: 4.66667 reads 4.7
 * there, and "4,7" on a Portuguese page (6.b(iii)).
 */
export function formatRating(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(Math.round(value * 10) / 10);
}
