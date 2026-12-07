import { CONTENT_LANGUAGES } from "./product-facts";
import { clickToken, hasAttributionTokenShape, hasPersonalDataShape, UUID_PATTERN } from "./attribution";
import type { ArrivalOrigin } from "./arrival-origin";

/**
 * Single source of truth for app-level metadata.
 * Reused by JSON-LD (structured data), /llms.txt, and (optionally) the
 * download CTAs that currently hardcode the store URLs.
 */

export const APP_NAME = "TUGGI";
export const SITE_URL = "https://www.tuggi.app";
/**
 * The one mailbox the company actually reads (confirmed by the operator on
 * 2026-08-14). `legal@`, `press@`, `accessibility@` and the English `support@`
 * were all published without ever existing — see #325. Any other `@tuggi.app`
 * address, here or in `src/messages/*.json`, fails
 * `tests/e2e/contact-address.spec.ts` (BR-USUARIO-028).
 */
export const SUPPORT_EMAIL = "suporte@tuggi.app";

/** App Store id of the app. Read by the store URL and by the Smart App Banner of `/r/<slug>` (#946). */
export const APP_STORE_ID = "6744379818";
export const APP_STORE_URL = `https://apps.apple.com/app/tuggi-drive/id${APP_STORE_ID}`;
export const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.tuggidrive.app";

/**
 * Provider token of the Tuggi account in App Store Connect. With `ct` it makes
 * a campaign link: App Analytics credits the page views and the installs of
 * that link to the campaign (#1060). The one place this number is written.
 */
export const APP_STORE_PROVIDER_TOKEN = "127712004";

/** App Store Connect cuts the campaign token at 40 characters. */
const CAMPAIGN_TOKEN_MAX_LENGTH = 40;

/**
 * A text as an App Store `ct`: lower case, accents folded,
 * blanks become `-`, anything outside `[a-z0-9-_]` is dropped, at most 40
 * characters. Null when no letter or digit is left, so the caller keeps the
 * bare link.
 *
 * Null as well for a value shaped like a person's data (BR-USUARIO-032,
 * `hasPersonalDataShape`), tested on the text and on the token: dropping the
 * dots of `2199999.9999` would otherwise hand Apple a phone number.
 */
export function campaignToken(campaign: string | null | undefined): string | null {
  if (!campaign || hasPersonalDataShape(campaign)) return null;
  const token = campaign
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, CAMPAIGN_TOKEN_MAX_LENGTH);
  // Separators alone name no campaign.
  return /[a-z0-9]/.test(token) && !hasPersonalDataShape(token) ? token : null;
}

/**
 * The App Store campaign token of a visit's origin (#1370, epic #1367):
 * `<origin_source>_<landing_page>`, sanitized like any `ct`, at most 40
 * characters. The source gives way so the landing always survives the cut.
 */
export function originCampaignToken(origin: ArrivalOrigin): string {
  const landing = origin.landing_page;
  const room = CAMPAIGN_TOKEN_MAX_LENGTH - landing.length - 1;
  const source = campaignToken(origin.origin_source)?.slice(0, room);
  return source ? `${source}_${landing}` : landing;
}

/**
 * The App Store link of a store CTA. With the visit's origin it carries `pt`,
 * `ct` (`originCampaignToken`) and `mt=8`, the App Store media type; without
 * one (the server render, before the browser knows the origin) it is
 * APP_STORE_URL, exactly. Apple only reports `ct` in App Analytics: nothing
 * reaches the app (contract §5). The iOS side of the partner attribution rides
 * on the pasteboard and is not touched here (BR-B2B-002).
 *
 * Since #1370 the `ct` is the origin and no longer the visit's
 * `utm_campaign` (#1060): a UTM visit's origin is its `utm_source`.
 */
export function buildAppStoreUrl(origin?: ArrivalOrigin | null): string {
  if (!origin) return APP_STORE_URL;
  return `${APP_STORE_URL}?pt=${APP_STORE_PROVIDER_TOKEN}&ct=${originCampaignToken(origin)}&mt=8`;
}

/**
 * The origin as Play referrer pairs (#1370, epic #1367): `utm_source`,
 * `utm_medium`, `utm_campaign` when the visit had one, and
 * `utm_content=<landing_page>`. Each value is encoded on its own, so no `&` or
 * `=` of a value can split a pair. The app reads `install_utm` from them
 * (epic #1367, the app's card); the app in the field reads `tuggi_invite` and
 * `tuggi_route` pair by pair, so these pairs are skipped by it.
 *
 * A value is left out, as if the visit never had it, when it is shaped like a
 * person's data (BR-USUARIO-032, `hasPersonalDataShape`) or carries a token
 * prefix (`hasAttributionTokenShape`): the app in the field reads the first
 * `tuggi_click_` or `partner_id_` anywhere in the referrer, so a forged UTM
 * would credit someone else's click.
 */
export function originReferrerPairs(origin: ArrivalOrigin): string[] {
  const pairs: Array<[string, string | null]> = [
    ["utm_source", origin.origin_source],
    ["utm_medium", origin.origin_medium],
    ["utm_campaign", origin.utm_campaign],
    ["utm_content", origin.landing_page],
  ];
  return pairs
    .filter((pair): pair is [string, string] => {
      const value = pair[1];
      return !!value && !hasPersonalDataShape(value) && !hasAttributionTokenShape(value);
    })
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`);
}

/** `PLAY_STORE_URL` with a `referrer` made of these segments, or the bare link when there are none. */
function playStoreUrlWith(segments: string[]): string {
  if (segments.length === 0) return PLAY_STORE_URL;
  // PLAY_STORE_URL already carries `?id=`, hence the `&`.
  return `${PLAY_STORE_URL}&referrer=${encodeURIComponent(segments.join("&"))}`;
}

// ── Download attribution ────────────────────────────────────────────────────
//
// Everything below decides how a download is credited to a partner. It lives in
// this module, and not in lib/partner.ts, because that module reaches for the
// server-only Supabase client while every consumer here is a client component
// or an API route.

/**
 * Internal "Tuggi" client — a real row in partner.clients, but not a partner:
 * it refers nobody and earns no commission, so its installs stay unattributed.
 * lib/partner.ts reads it from here to render that client as the plain
 * experience (PartnerData.isTuggi).
 */
export const TUGGI_PARTNER_ID = "8be94d35-282d-46bf-bc12-6fcd2f83a432";

/**
 * A partner id reaches us as untrusted text — a resolved /d/<slug>, a
 * `/download?ID=` query string, or a POST body — so it is matched before it is
 * used. Same UUID shape the app's InstallReferrerService parses out of the Play
 * referrer: anything else can never match an install, whatever we store.
 */
export const PARTNER_ID_PATTERN = UUID_PATTERN;

/** True when an install by this visitor may be credited to `id`. */
export function isAttributablePartnerId(
  id: string | null | undefined
): id is string {
  if (!id || !PARTNER_ID_PATTERN.test(id)) return false;
  return id.toLowerCase() !== TUGGI_PARTNER_ID;
}

/**
 * The Play Store URL for a download, carrying the install referrer whenever
 * this visitor has a captured click — `referrer=tuggi_click_<uuid>`, the token
 * of contract §2. Android hands it to the app through InstallReferrerClient on
 * first launch, and it is the one attribution channel that survives the
 * network changing between the QR scan and the install, so a link that drops it
 * is a lost commission, silently.
 *
 * IT TAKES THE CLICK ID AND NOT THE PARTNER ID, since #4xx. The click id is the
 * primary key of the row this visit wrote, so the app's match becomes a lookup
 * instead of a guess, the row can be marked as consumed (which is what kills
 * reuse behind a NAT), the attribution keeps its provenance, and a partner's
 * UUID stops being printed on public material. The app still parses the legacy
 * `partner_id_<uuid>` for the pieces already in the field — it is the site that
 * stops emitting it.
 *
 * The visit's origin rides after the token since #1370 (`originReferrerPairs`);
 * without either, the link is the bare PLAY_STORE_URL. The token goes FIRST:
 * the app reads the first token of the text, so nothing the visitor typed can
 * stand in front of it.
 *
 * Single owner on purpose. This rule used to be written inline inside the
 * partner page's floating CTA; the campaign band's Play badge linked to the
 * bare PLAY_STORE_URL, and every install started from that badge landed
 * unattributed. Every store CTA of the site calls this now — `useAttributionClickId`
 * hands them the id — and so does anything added later.
 */
export function buildPlayStoreUrl(clickId?: string | null, origin?: ArrivalOrigin | null): string {
  const token = clickToken(clickId);
  return playStoreUrlWith([...(token ? [token] : []), ...(origin ? originReferrerPairs(origin) : [])]);
}

/**
 * The Play link of the route page, `tuggi.app/r/<slug>` (contract
 * `link-da-rota.md` §3, BR-ROTA-005 items 6 and 8.a). Play hands `referrer` to
 * the app on its first launch, and the app reads two things from it:
 *
 *  - `tuggi_route=<slug>` (`slugFromInstallReferrer`, `tuggi-drive-v2`
 *    `src/modules/customRoutes/utils/routeLink.ts`), which opens the route;
 *  - this browser's partner click, the same `tuggi_click_<uuid>` and the same
 *    `clickToken` as `buildPlayStoreUrl` above, whenever there is one. On a
 *    creator's route it is the author's first touch (#1222).
 *
 * Since #1370 the UTM pairs are the visit's origin (`originReferrerPairs`) and
 * no longer the fixed `tuggi_site`/`route_link`/`route` tags, which nothing in
 * the app read; before the browser knows the origin, the referrer is the slug
 * and the token only.
 *
 * The token rides first, as a segment of its own, without `=`: the app takes
 * the first token anywhere in the referrer (`InstallReferrerService` ›
 * `parseAttributionToken`) and the slug reader skips a segment that has no
 * value. Kept here and not in
 * `route-link.ts` because the click id only exists in the browser, and that
 * module talks to the database.
 */
export function routePlayStoreUrl(slug: string, clickId?: string | null, origin?: ArrivalOrigin | null): string {
  const token = clickToken(clickId);
  return playStoreUrlWith([
    ...(token ? [token] : []),
    ...(origin ? originReferrerPairs(origin) : []),
    `tuggi_route=${slug}`,
  ]);
}

/** Public social profiles for schema.org `sameAs`. */
export const SOCIAL_PROFILES: string[] = [
  "https://www.linkedin.com/company/tuggi/",
  "https://www.instagram.com/tuggi_app",
  "https://www.tiktok.com/@tuggi_app",
  "https://www.facebook.com/people/Tuggi-Personal-tour-guide/61580839157589/",
];

/**
 * Key product features (English) for MobileApplication.featureList.
 *
 * The language count is interpolated from lib/product-facts rather than
 * typed: this list is one of the four places the same figure used to be
 * written by hand, and the structured data a crawler reads has to agree with
 * the sentence a visitor reads (BR-IDIOMA-001, DS-COPY-005).
 */
export const APP_FEATURES = [
  // The copy of #1475 (BR-AUDIO-028 items 1 and 2: it narrates on its own as
  // you pass, with no radius; offline and the language choice are pass benefits,
  // BR-MONETIZACAO-019, 030 and 071).
  "Self-guided audio stories that start on their own as you pass near a place",
  "Plays with the screen off while you walk, cycle or drive",
  "Runs alongside your navigation app and your music",
  "With a pass, download an area before you leave and listen offline",
  // BR-IDIOMA-002: the figure and its noun go together ("options", never
  // "languages"). BR-AUDIO-028 item 9: no captions that follow the speech.
  `With a pass, choose the audio language from ${CONTENT_LANGUAGES} options`,
  "Open the full text of any story on screen",
  // BR-MONETIZACAO-048 and 061: three Consumables, named by hours, one-time
  // purchase. BR-MONETIZACAO-050: the balance has no validity, which is why the
  // sentence says so instead of naming a window.
  //
  // "do not expire" and not the `design`'s "never expire" (#312): this string
  // reaches SoftwareApplication.featureList, which the layout serves on *every*
  // page, and partner-claims.spec.ts bans an unbacked absolute there with no
  // waiver path for prose. Same fact, same strength, one word apart.
  "Free to start; optional Tuggi Passes of 10, 25 or 45 hours of use that do not expire",
];
