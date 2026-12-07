import { unstable_cache } from "next/cache";
import { STORE_RATING_LOOKUP_URL, freshRating, parseLookup, type StoreRating } from "./store-rating";

/** How long one read is reused before the store is asked again. */
const READ_EVERY_S = 24 * 60 * 60;

/**
 * One read of the App Store score (BR-COMUNICACAO-003, 6.b). A failed read
 * throws inside the cache, and `unstable_cache` keeps nothing for a call that
 * threw, so the next render asks the store again instead of serving an empty
 * answer for a day. The score of a read older than seven days is never shown
 * (`freshRating`).
 */
const readThroughCache = unstable_cache(
  async (): Promise<StoreRating> => {
    const res = await fetch(STORE_RATING_LOOKUP_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`App Store lookup answered ${res.status}`);
    const rating = parseLookup(await res.json(), new Date().toISOString());
    if (!rating) throw new Error("App Store lookup carried no rating");
    return rating;
  },
  ["app-store-rating"],
  { revalidate: READ_EVERY_S },
);

export async function readAppStoreRating(): Promise<StoreRating | null> {
  try {
    return freshRating(await readThroughCache(), new Date());
  } catch {
    // No read, no figure: the slot stays empty (6.b(iv)), and the page renders.
    return null;
  }
}
