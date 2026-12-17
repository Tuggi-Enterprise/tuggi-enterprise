import { cache } from "react";
import { normalizeRouteSlug } from "@/lib/route-link";
import { UNAVAILABLE, type TipsLookup } from "@/lib/tips-link";

/**
 * The tips page's one door to its data — card #1615.
 *
 * W3: ligar à RPC pública do pacote (#1610). The read is a SECURITY DEFINER
 * function executable by `anon`, as `core.get_custom_route_by_slug` is for
 * `/r/`; it answers one row with a live version or nothing, and the mapping
 * from its columns to `TipsPackage` (`src/lib/tips-link.ts`) goes here, in this
 * one function. Until then production has no source: every slug is
 * `unavailable`, which the page answers with the 404 of BR-ROTA-014 item 8.a.
 *
 * The local fixture is NOT a production path. It is loaded only when
 * `TUGGI_TIPS_FIXTURE=1`, which the e2e config and a developer's shell set and
 * no deploy does.
 */
export const getTipsLookup = cache(async (rawSlug: string): Promise<TipsLookup> => {
  const slug = normalizeRouteSlug(rawSlug);
  if (!slug) return UNAVAILABLE;

  if (process.env.TUGGI_TIPS_FIXTURE === "1") {
    const { tipsFixtureOf } = await import("@/lib/tips-link-fixture");
    return tipsFixtureOf(slug, new Date());
  }

  // W3: ligar à RPC pública do pacote
  return UNAVAILABLE;
});
