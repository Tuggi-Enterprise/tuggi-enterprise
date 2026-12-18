import { cache } from "react";
import { getDbLang } from "@/lib/partner";
import { normalizeRouteSlug } from "@/lib/route-link";
import { getSupabaseClient } from "@/lib/supabase-server";
import { UNAVAILABLE, type TipsLookup } from "@/lib/tips-link";
import { firstPhotoKeys, parseTipsPack, TIPS_PHOTO_BUCKET } from "@/lib/tips-link-parse";

/** Long enough for a visit; the page is never cached, so the next visit signs again. */
const PHOTO_URL_SECONDS = 3600;

/**
 * The tips page's one door to its data — card #1615.
 *
 * `core.get_tips_pack_v1` (#1610, contract `link-da-rota.md` §8) is a SECURITY
 * DEFINER function executable by `anon`, as `core.get_custom_route_by_slug` is
 * for `/r/`, so the publishable key is the whole credential. It answers one
 * object with a live version or `null` (in review, refused, paused, removed, or
 * a route slug), and `parseTipsPack` maps it to `TipsPackage`. Every failure
 * (error, throw, function not deployed: PGRST202) is `unavailable`, which the
 * page answers with the 404 of BR-ROTA-014 item 8.a.
 *
 * The local fixture is NOT a production path. It is loaded only when
 * `TUGGI_TIPS_FIXTURE=1`, which the e2e config and a developer's shell set and
 * no deploy does.
 */
export const getTipsLookup = cache(async (rawSlug: string, locale: string): Promise<TipsLookup> => {
  const slug = normalizeRouteSlug(rawSlug);
  if (!slug) return UNAVAILABLE;

  if (process.env.TUGGI_TIPS_FIXTURE === "1") {
    const { tipsFixtureOf } = await import("@/lib/tips-link-fixture");
    return tipsFixtureOf(slug, new Date());
  }

  try {
    const supabase = getSupabaseClient("publishable");
    const { data, error } = await supabase
      .schema("core")
      .rpc("get_tips_pack_v1", { p_slug: slug, p_language: getDbLang(locale) });
    if (error) {
      // The slug is not logged: a `link_only` package is shared on purpose with few people.
      console.error("get_tips_pack_v1 failed:", error.code ?? "unknown");
      return UNAVAILABLE;
    }
    if (!data) return UNAVAILABLE;

    // The keys carry the author's account id and the bucket is private while the
    // package is off the air: the page serves a short signed URL, never the key.
    const urls = new Map<string, string>();
    const keys = firstPhotoKeys(data);
    if (keys.length > 0) {
      const signed = await supabase.storage.from(TIPS_PHOTO_BUCKET).createSignedUrls(keys, PHOTO_URL_SECONDS);
      if (signed.error) console.error("tips photos: sign refused", signed.error.name ?? "unknown");
      for (const entry of signed.data ?? []) {
        if (entry.path && entry.signedUrl && !entry.error) urls.set(entry.path, entry.signedUrl);
      }
    }
    return parseTipsPack(data, urls);
  } catch (err) {
    console.error("get_tips_pack_v1 threw:", (err as Error)?.name ?? "unknown");
    return UNAVAILABLE;
  }
});
