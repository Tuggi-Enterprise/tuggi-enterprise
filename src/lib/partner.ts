import { cache } from "react";
import { unstable_cache } from "next/cache";
import { getSupabaseClient } from "@/lib/supabase-server";
import { isPublicStorageUrl } from "@/lib/storage";
import { TUGGI_PARTNER_ID } from "@/lib/app-meta";
import { resolveWelcomePoiId } from "@/lib/partner-welcome";
import { fetchPartnerBrand, type PartnerBrand } from "@/lib/partner-brand";
import { isPersonPartner } from "@/lib/public-page";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface PartnerData {
  /** Resolved client UUID — required for download attribution (clipboard, /api/attribution, Play Store referrer). */
  id: string;
  slug: string | null;
  name: string | null;
  audioUrl?: string;
  description?: string;
  isTuggi: boolean;
  /** DB language used for the welcome audio/text (e.g. "pt-br", "pt-pt", "en-us"). Drives the call-audio file. */
  audioLang: string;
  /** Partner identity for the "stay connected" framing (type chip + contact links). */
  clientType?: string | null;
  website?: string | null;
  social?: string | null;
  /**
   * Partner seal rendered in the hero lockup next to the Tuggi logo (co-branding:
   * the visitor scanned a QR printed with the partner's mark and needs to see it
   * again to know the page is the right one). Null unless partner.clients.avatar_url
   * is a public object in our own Storage — see isPublicStorageUrl.
   */
  logoUrl?: string | null;
  /**
   * The approved logo and colour pair of the partner page (#1254, BR-B2B-070
   * item 2), from `drive.resolve_partner_brand_public_v1`. Null for every
   * partner without the brand; read only for the partner of a `/d/` or `/@` page.
   */
  brand?: PartnerBrand | null;
  /**
   * The first photo of the welcome POI (`core.attraction_image`, BR-B2B-067
   * item 2.a), only when it is a public object of our own Storage, the set
   * next/image renders. Null: the page shows no photo.
   */
  photoUrl?: string | null;
}

type ClientRow = {
  id: string;
  slug: string | null;
  name: string | null;
  company_name: string | null;
  welcome_poi_id: string | null;
  metadata: { welcome_poi_id?: string } | null;
  client_type: string | null;
  website: string | null;
  social_handle: string | null;
  avatar_url: string | null;
};

const CLIENT_COLUMNS =
  "id, slug, name, company_name, welcome_poi_id, metadata, client_type, website, social_handle, avatar_url";

/**
 * Narrows a free-text avatar_url down to what next/image is allowed to render.
 * Most partners have no logo at all, so null is the ordinary answer here, not
 * an error path — the hero renders without the seal.
 */
function toLogoUrl(avatarUrl: string | null | undefined): string | null {
  const trimmed = avatarUrl?.trim();
  if (!trimmed) return null;
  if (!isPublicStorageUrl(trimmed)) {
    // A seal that never shows up is the worst outcome for the curator who filled
    // the field, so leave a trace: next/image would answer 400 for this URL and
    // the visitor would see a broken image instead of the plain hero.
    console.warn("Ignoring partner logo outside Supabase Storage:", trimmed);
    return null;
  }
  return trimmed;
}

/**
 * A partner row can carry an empty string where a name is absent, and `??` only
 * catches null — an empty trade name would then win over a filled legal name and
 * the hero would render no name at all.
 */
function nonEmpty(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** Maps a next-intl locale to the language code used in core.attraction_descriptions. */
export function getDbLang(locale: string): string {
  switch (locale) {
    case "en": return "en-us";
    case "es": return "es-es";
    case "pt": return "pt-br";
    case "it": return "it-it";
    default: return "en-us";
  }
}

/**
 * Fetches the localized welcome audio + description for a POI already chosen
 * by `resolveWelcomePoiId` (never a raw `welcome_poi_id`), with en-us
 * fallback. `dbLang` is the resolved DB language/dialect (e.g. "pt-pt") — the
 * caller decides it (see src/lib/ptDialect.ts), decoupled from the UI locale.
 */
async function fetchLocalizedWelcome(
  supabase: SupabaseClient,
  poiId: string | null | undefined,
  dbLang: string
): Promise<{ audioUrl?: string; description?: string }> {
  if (!poiId) return {};

  let { data: description } = await supabase
    .schema("core")
    .from("attraction_descriptions")
    .select("audio_url, description")
    .eq("attraction_id", poiId)
    .eq("language", dbLang)
    .single();

  if (!description) {
    const { data: enFallback } = await supabase
      .schema("core")
      .from("attraction_descriptions")
      .select("audio_url, description")
      .eq("attraction_id", poiId)
      .eq("language", "en-us")
      .single();
    if (enFallback) description = enFallback;
  }

  return description
    ? { audioUrl: description.audio_url, description: description.description }
    : {};
}

/**
 * The first photo of the welcome POI, the same POI that gives the page its
 * audio and text (BR-B2B-067 item 2.a). Oldest first: the photo the place was
 * published with. A photo outside our public Storage (a Google reference, a
 * typed URL) is skipped, as next/image would refuse it. Fails soft, like the
 * welcome: on a failed read the page shows no photo.
 */
async function fetchWelcomePhoto(supabase: SupabaseClient, poiId: string | null | undefined): Promise<string | null> {
  if (!poiId) return null;
  const { data, error } = await supabase
    .schema("core")
    .from("attraction_image")
    .select("image_url")
    .eq("attraction_id", poiId)
    .order("created_at", { ascending: true })
    .limit(10);
  if (error) {
    console.warn(`core.attraction_image: ${error.code} ${error.message}`);
    return null;
  }
  const rows = (data ?? []) as { image_url: string | null }[];
  return rows.map((row) => row.image_url?.trim() ?? "").find((url) => isPublicStorageUrl(url)) ?? null;
}

/** Builds the partner view-model from a client row, fetching the localized welcome audio/text. */
async function buildPartnerData(
  supabase: SupabaseClient,
  client: ClientRow,
  dbLang: string
): Promise<PartnerData> {
  // The @tuggi page renders like every other partner page (operator, 2026-11-25:
  // test it end to end). Only a /d/ page with no owner keeps the Tuggi experience.
  const isTuggi = false;
  const welcomePoiId = await resolveWelcomePoiId(
    supabase,
    client.id,
    client.welcome_poi_id || client.metadata?.welcome_poi_id
  );
  const [welcome, photoUrl] = await Promise.all([
    fetchLocalizedWelcome(supabase, welcomePoiId, dbLang),
    isTuggi ? null : fetchWelcomePhoto(supabase, welcomePoiId),
  ]);
  return {
    id: client.id,
    // The TRADE NAME first (`name`), the legal name (`company_name`) only as fallback.
    // `/d/{slug}` is the page the tourist opens from the QR printed on the table: what
    // is on the sign is the trade name ("Cozi +"), not the legal one ("Cozimais
    // Restaurante e Café"). Same order the slug itself uses since migration
    // `20260826_01_client_slug_from_trade_name` (partner.ensure_client_slug). The
    // fallback keeps bare clients working (a driver has no company_name) and keeps
    // legacy rows that only ever filled company_name showing a name at all.
    //
    // A person partner (influencer, driver, guide) has no trade name: its
    // client name is the party of the term, with a CPF the civil name, which no
    // page shows (BR-USUARIO-050 item 2). Null here closes every door at once,
    // the title, the hero, the alt text and the share card, also when the
    // resolver did not answer and `/d/` falls back to this record (#1333).
    name: isTuggi || isPersonPartner(client.client_type)
      ? null
      : (nonEmpty(client.name) ?? nonEmpty(client.company_name)),
    slug: client.slug,
    isTuggi,
    audioLang: dbLang,
    clientType: isTuggi ? null : client.client_type,
    website: isTuggi ? null : client.website,
    social: isTuggi ? null : client.social_handle,
    logoUrl: isTuggi ? null : toLogoUrl(client.avatar_url),
    photoUrl,
    ...welcome,
  };
}

/** What PostgREST answers to `.single()` when no row matched: an answer, not a failure. */
const NO_ROWS = "PGRST116";

/**
 * Throws when the database could not answer, and returns null only when it
 * answered "no such client". The two used to look the same, and the partner
 * read of `/d/<slug>` is now cached (`lookupPartnerSlug`): a failure taken for
 * "no partner" must never be kept as one.
 */
async function resolvePartner(
  column: "id" | "slug",
  value: string,
  dbLang: string
): Promise<PartnerData | null> {
  // service_role, and here it is load-bearing: the only SELECT policy on
  // `partner.clients` requires an admin `cms_users` row or a matching
  // `auth.uid()`, so as `anon` this query returns zero rows **and no error**
  // — every partner landing would 404 and drop out of the sitemap with
  // nothing logged anywhere.
  const supabase = getSupabaseClient("serviceRole");
  const { data: client, error } = await supabase
    .schema("partner")
    .from("clients")
    .select(CLIENT_COLUMNS)
    .eq(column, value)
    .single();

  if (error?.code === NO_ROWS || (!error && !client)) return null;
  if (error) throw new Error(`partner.clients by ${column}: ${error.code} ${error.message}`);
  return await buildPartnerData(supabase, client as ClientRow, dbLang);
}

/** An approved partner as the site publishes it: the slug of its /d/<slug> URL. */
export interface ApprovedPartner {
  slug: string;
  /** `partner.clients.updated_at`, for the sitemap's `lastModified`. Null on a row that never had one. */
  updatedAt: string | null;
}

type ApprovedPartnerRow = { slug: string | null; updated_at: string | null; client_type: string | null };

/**
 * Every partner whose `/d/<slug>` URL the site publishes.
 *
 * **One list, two consumers, and they have to agree**: `src/app/sitemap.ts`
 * submits these URLs to Google, and `/d/[slug]/opengraph-image` pre-renders a
 * share card for each of them at build time. A slug in one list and not in the
 * other is an indexed URL whose preview is generated per request — which is the
 * cost this enumeration exists to remove (#687). The filter therefore lives
 * here, once, and not at either call site.
 *
 * Three exclusions, all deliberate:
 *  - `status = 'approved'` — a partner still in review has no public page;
 *  - a null `slug` has no `/d/` URL at all;
 *  - the Tuggi row itself (`TUGGI_PARTNER_ID`) is the first-party bucket, not a
 *    partner: `/d/tuggi` is where the site's own chrome CTAs point, and it is
 *    deliberately absent from the sitemap;
 *  - a person partner (`isPersonPartner`: influencer, driver, guide): its
 *    slug is its @, its page is the minimal one and out of the index (#1333),
 *    and its client name is the party of the term, which no share card draws.
 *
 * service_role, for the reason spelled out in `resolvePartner`: the only SELECT
 * policy on `partner.clients` answers zero rows **and no error** to `anon`, so
 * on the publishable key this would silently return an empty list and every
 * partner URL would quietly disappear from both consumers.
 *
 * **Build time only.** Both callers run during `next build` — never on a
 * request path — which is what keeps a table-wide read off the hot path.
 *
 * Failure is swallowed on purpose, and returning `[]` is what "the DB was
 * unreachable" looks like to both callers: a hiccup here must not fail the
 * build, it must cost a sitemap section and a batch of pre-rendered cards.
 */
export async function listApprovedPartners(): Promise<ApprovedPartner[]> {
  try {
    const supabase = getSupabaseClient("serviceRole");
    const { data, error } = await supabase
      .schema("partner")
      .from("clients")
      .select("slug, updated_at, client_type")
      .eq("status", "approved")
      .not("slug", "is", null)
      .neq("id", TUGGI_PARTNER_ID);

    if (error) {
      console.error("Error listing approved partners:", error);
      return [];
    }

    return ((data ?? []) as ApprovedPartnerRow[])
      .filter((row): row is ApprovedPartnerRow & { slug: string } => Boolean(row.slug))
      .filter((row) => !isPersonPartner(row.client_type))
      .map((row) => ({ slug: row.slug, updatedAt: row.updated_at }));
  } catch (err) {
    console.error("Error listing approved partners:", err);
    return [];
  }
}

// Wrapped in React cache() so generateMetadata and the page component share a
// single DB lookup per request (same args → one query). `dbLang` is the
// resolved welcome dialect (see src/lib/ptDialect.ts), part of the cache key.

/**
 * Resolve a partner by client UUID (legacy /download?ID= flow). Uncached; a
 * failed read is logged and served as "no partner", as it always was.
 */
export const getPartnerById = cache(
  async (id: string, dbLang: string): Promise<PartnerData | null> => {
    try {
      return await resolvePartner("id", id, dbLang);
    } catch (err) {
      console.error("Error fetching partner by id:", err);
      return null;
    }
  }
);

/** Resolve a partner by friendly slug (new /d/<slug> flow). Throws when the read failed. */
const getPartnerBySlug = cache(
  (slug: string, dbLang: string): Promise<PartnerData | null> => resolvePartner("slug", slug, dbLang)
);

// ────────────────────────────────────────────────────────────────────────────
// Coupon-code variant of the same /d/<slug> route. When a slug matches an
// active coupon (UPPER convention: WEBSUMMIT26), the page renders the
// coupon owner's audio + an extra "Resgatar no app" CTA. Public-safe
// view via the SECURITY DEFINER RPC drive.get_coupon_preview — no direct
// read of drive.coupons from the web layer.
// ────────────────────────────────────────────────────────────────────────────

/**
 * The two concessions a coupon can grant (BR-MONETIZACAO-047), as the redeem
 * block needs them: an `until` coupon is measured in `days`, a `minutes`
 * coupon in whole `hours` of guide balance. Exactly one of the two is set.
 */
export type CouponPreview =
  | { code: string; grantKind: "until"; days: number; hours?: undefined }
  | { code: string; grantKind: "minutes"; hours: number; days?: undefined };

export interface CouponContext {
  /** Owner of the coupon rendered as a partner — drives the existing audio/CTA UI. */
  partner: PartnerData;
  coupon: CouponPreview;
}

interface GetCouponPreviewRpcResult {
  found: boolean;
  code?: string;
  /** `drive.coupons.duration_days` — null on a `minutes` coupon. */
  days?: number | null;
  /** BR-MONETIZACAO-047. Absent on a pre-20260928120000 envelope, which only knew `until`. */
  grant_kind?: "until" | "minutes" | null;
  /** `drive.coupons.grant_minutes` — null on an `until` coupon. */
  minutes?: number | null;
  owner_client_id?: string | null;
  owner_slug?: string | null;
  owner_name?: string | null;
  owner_avatar_url?: string | null;
  owner_bio?: string | null;
  owner_poi_id?: string | null;
}

/**
 * BR-MONETIZACAO-047: reads the concession off the RPC envelope. A coupon
 * whose amount cannot be shown (no days, or under one whole hour) is not
 * rendered as a coupon at all — the URL falls through to the partner pass,
 * exactly as an unknown code does, rather than promising "0 hours".
 */
function toCouponPreview(
  code: string,
  result: GetCouponPreviewRpcResult
): CouponPreview | null {
  if (result.grant_kind === "minutes") {
    const hours = Math.floor((result.minutes ?? 0) / 60);
    return hours >= 1 ? { code, grantKind: "minutes", hours } : null;
  }
  return result.days ? { code, grantKind: "until", days: result.days } : null;
}

/** Throws when the RPC failed, so a failure is never cached as "not a coupon". */
async function resolveCoupon(
  rawCode: string,
  dbLang: string
): Promise<CouponContext | null> {
  // `get_coupon_preview` is SECURITY DEFINER and `anon` may execute it, so
  // this one call would survive the publishable key. It stays on
  // service_role with the rest of the partner page: the reads around it
  // (`partner.clients`, above) do not.
  const supabase = getSupabaseClient("serviceRole");
  const { data, error } = await supabase
    .schema("drive")
    .rpc("get_coupon_preview", { p_code: rawCode });

  if (error) throw new Error(`drive.get_coupon_preview: ${error.code} ${error.message}`);

  const result = data as GetCouponPreviewRpcResult | null;
  if (!result || !result.found || !result.code) return null;
  const coupon = toCouponPreview(result.code, result);
  if (!coupon) return null;

  const ownerClientId = result.owner_client_id ?? "";
  // `owner_poi_id` is the owner's `welcome_poi_id`: the same pick as the partner pass.
  const welcomePoiId = await resolveWelcomePoiId(supabase, ownerClientId, result.owner_poi_id);
  const welcome = await fetchLocalizedWelcome(supabase, welcomePoiId, dbLang);
  const isTuggi = !ownerClientId || ownerClientId === TUGGI_PARTNER_ID;

  const partner: PartnerData = {
    id: ownerClientId,
    slug: result.owner_slug ?? null,
    name: isTuggi ? null : (result.owner_name ?? null),
    isTuggi,
    audioLang: dbLang,
    // Same seal as the partner flow: the RPC already returns the owner's
    // avatar, and a coupon LP renders the very same hero.
    logoUrl: isTuggi ? null : toLogoUrl(result.owner_avatar_url),
    ...welcome,
  };

  return {
    partner,
    coupon,
  };
}

/** Resolve an active redeemable coupon by raw code (case-insensitive). Throws when the RPC failed. */
const getCouponBySlug = cache(
  (code: string, dbLang: string): Promise<CouponContext | null> =>
    resolveCoupon(code, dbLang)
);

/**
 * What the one resolver of `/d/{slug}` says about a slug — `partner.resolve_partner_slug`,
 * BR-B2B-037 item 2 (docs/contracts/places-portal-rascunho.md §9).
 *
 * - `soon`: a place whose slug was reserved at submit and is not approved yet. Its kit may
 *   already be printed (BR-B2B-050 item 1), so the QR must land somewhere that is not an error.
 * - `client`: the slug belongs to `clientSlug`; when they differ, the printed one redirects.
 * - `retired`: a rejected place. Blocked forever, never names the place.
 * - `null`: unknown slug — no row.
 * - `"unavailable"`: the function does not exist (PGRST202, the migration not applied), and the
 *   caller keeps the lookup by slug instead of breaking the page. Any other failure throws, so it
 *   is never cached as an answer.
 */
type SlugResolution =
  | { state: "soon" }
  | { state: "retired" }
  | { state: "client"; clientSlug: string };

const FUNCTION_MISSING = "PGRST202";

const resolveSlug = cache(
  async (slug: string): Promise<SlugResolution | null | "unavailable"> => {
    const { data, error } = await getSupabaseClient("serviceRole")
      .schema("partner")
      .rpc("resolve_partner_slug", { p_slug: slug });
    if (error?.code === FUNCTION_MISSING) return "unavailable";
    if (error) throw new Error(`partner.resolve_partner_slug: ${error.code} ${error.message}`);
    if (!Array.isArray(data)) return "unavailable";
    const row = data[0] as { state?: string; client_slug?: string | null } | undefined;
    if (!row) return null;
    if (row.state === "soon") return { state: "soon" };
    if (row.state === "retired") return { state: "retired" };
    if (row.state === "client" && row.client_slug) {
      return { state: "client", clientSlug: row.client_slug };
    }
    return "unavailable";
  }
);

export type PartnerSlugResult =
  | { kind: "partner"; partner: PartnerData; coupon: CouponPreview | null }
  | { kind: "redirect"; slug: string }
  | { kind: "soon" }
  | { kind: "retired" };

/**
 * Resolves a /d/<slug> URL:
 *   1. Coupon code (UPPERCASE convention: WEBSUMMIT26) — its own door, BR-MONETIZACAO-015/016.
 *      Returns the owner + coupon metadata so the page renders the redeem block.
 *   2. `partner.resolve_partner_slug` (BR-B2B-037 item 2): `soon`, `retired`, or the client —
 *      redirect when the printed slug is not the client's own (item 4: it never stops resolving).
 *   3. The client by slug, as before. Also the whole partner pass while the resolver RPC is
 *      unavailable (migration not applied yet).
 * `null` means nothing matched: the page serves the plain download LP, `noindex`.
 * It throws when a read failed. Callers go through `lookupPartnerSlug`.
 */
async function resolvePartnerOrCoupon(
  slug: string,
  dbLang: string
): Promise<PartnerSlugResult | null> {
  const coupon = await getCouponBySlug(slug, dbLang);
  if (coupon) return { kind: "partner", partner: coupon.partner, coupon: coupon.coupon };

  const resolution = await resolveSlug(slug);
  if (resolution === null) return null;
  if (resolution !== "unavailable") {
    if (resolution.state === "soon") return { kind: "soon" };
    if (resolution.state === "retired") return { kind: "retired" };
    if (resolution.clientSlug !== slug) return { kind: "redirect", slug: resolution.clientSlug };
  }

  const partner = await getPartnerBySlug(slug, dbLang);
  if (partner) {
    // The brand of the page (#1254) is read here, inside the cached read, so the
    // public lookup and its rate limit see one call per slug every few minutes.
    const brand = partner.isTuggi ? null : await fetchPartnerBrand(getSupabaseClient("publishable"), slug);
    return { kind: "partner", partner: { ...partner, brand }, coupon: null };
  }

  return null;
}

/**
 * How long the site keeps what it read about a partner from the CMS, in
 * seconds: an edit reaches `/d/<slug>` and its share card within 5 minutes.
 * Decision of the operator, 2026-10-20 (tuggi-app#987), written in
 * docs/contracts/cms-para-site.md. The share card repeats it as a literal
 * (`revalidate` of `d/[slug]/opengraph-image.tsx`) and asserts the two agree.
 */
export const PARTNER_CACHE_SECONDS = 300;

/** The cached answer, stamped with when the database gave it. */
type CachedSlugResult = { readAt: number; result: PartnerSlugResult };

/** An unknown slug is not kept; see `lookupPartnerSlug`. */
class UnknownSlug extends Error {}

/**
 * The read of `/d/<slug>` in the data cache of Next (R2 on the Worker, the
 * `.next/cache` folder under `next start`).
 *
 * THE KEY IS THE SLUG AND THE WELCOME LANGUAGE, AND NOTHING ELSE ABOUT THE
 * VISITOR. `dbLang` comes out of a closed list (`getDbLang`,
 * `resolveWelcomeLang`): it is which text and audio the partner shows, not who
 * asked. The value holds only what the CMS published.
 *
 * AN UNKNOWN SLUG THROWS INSTEAD OF RETURNING, so nothing is written for it:
 * anyone can type `/d/<anything>`, and each new string would otherwise be one
 * more object in the bucket. It also means a slug that becomes a partner shows
 * up on the very next request.
 *
 * The welcome text and audio are the one read that still fails soft
 * (`fetchLocalizedWelcome`): on a failure there, the partner is kept without
 * them for at most `PARTNER_CACHE_SECONDS`. Who the partner is never is.
 */
const readSlugThroughCache = unstable_cache(
  async (slug: string, dbLang: string): Promise<CachedSlugResult> => {
    const result = await resolvePartnerOrCoupon(slug, dbLang);
    if (!result) throw new UnknownSlug(slug);
    return { readAt: Date.now(), result };
  },
  ["partner-slug-lookup"],
  { revalidate: PARTNER_CACHE_SECONDS }
);

/**
 * What `/d/<slug>` is, for the page, its metadata and its share card, read at
 * most once per `PARTNER_CACHE_SECONDS` for each slug and language (#987).
 *
 * THE 5 MINUTES ARE A CEILING, NOT A MINIMUM GAP BETWEEN READS. Past
 * `revalidate`, `unstable_cache` answers with the old value and refreshes it
 * after the response: on a page nobody opened for an hour, the first visitor
 * would get the hour-old answer, and so would the curator checking an edit.
 * An answer older than the limit is therefore read again here, in the same
 * request, and served fresh; the cache refreshes behind it. If that read
 * fails, the old answer beats an error.
 *
 * Any failure is logged and served as `null`, the plain download page, which
 * is what the page did before the cache: the QR still gets the app.
 */
export const lookupPartnerSlug = cache(
  async (slug: string, dbLang: string): Promise<PartnerSlugResult | null> => {
    let stale: PartnerSlugResult;
    try {
      const entry = await readSlugThroughCache(slug, dbLang);
      if (Date.now() - entry.readAt < PARTNER_CACHE_SECONDS * 1000) return entry.result;
      stale = entry.result;
    } catch (err) {
      if (!(err instanceof UnknownSlug)) console.error("Error resolving /d/ slug:", err);
      return null;
    }
    try {
      return await resolvePartnerOrCoupon(slug, dbLang);
    } catch (err) {
      console.error("Error resolving /d/ slug, serving the previous answer:", err);
      return stale;
    }
  }
);

/** The cached brand of an @, stamped with when the database gave it. */
type CachedBrand = { readAt: number; brand: PartnerBrand | null };

/**
 * The brand of a creator's page (#1303), in the data cache like the client's
 * (`resolvePartnerOrCoupon` reads it inside `readSlugThroughCache`). The
 * creator's page itself is rendered on every request and never stored
 * (`resolvePublicPage`), so without this each opening would spend one lookup
 * of the public read, whose limit counts by the address that calls it: the
 * site's, for every visitor at once (contract `tuggi-do-parceiro.md` §2).
 *
 * The key is the @ the resolver answered, never something a visitor typed: a
 * name without a page does not get this far. `fetchPartnerBrand` fails soft,
 * so a refused read is kept as "no brand" for at most `PARTNER_CACHE_SECONDS`,
 * the same ceiling a client's page has.
 */
const readBrandThroughCache = unstable_cache(
  async (handle: string): Promise<CachedBrand> => ({
    readAt: Date.now(),
    brand: await fetchPartnerBrand(getSupabaseClient("publishable"), handle),
  }),
  ["partner-brand-lookup"],
  { revalidate: PARTNER_CACHE_SECONDS }
);

/**
 * The approved brand of the partner whose @ is `handle`, or null (BR-B2B-070
 * item 2). As in `lookupPartnerSlug`, an answer older than the ceiling is read
 * again in the same request: the logo's signed URL must not outlive its day.
 */
export const lookupPartnerBrand = cache(async (handle: string): Promise<PartnerBrand | null> => {
  try {
    const entry = await readBrandThroughCache(handle);
    if (Date.now() - entry.readAt < PARTNER_CACHE_SECONDS * 1000) return entry.brand;
  } catch (err) {
    console.error("Error reading the cached partner brand:", err);
  }
  return fetchPartnerBrand(getSupabaseClient("publishable"), handle);
});
