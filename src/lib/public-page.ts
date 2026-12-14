import { createHash } from "node:crypto";
import { cache } from "react";
import type { DownloadTap, PartnerPageVia } from "@/lib/download-tap";
import { partnerSocialOf, type PartnerSocial } from "@/lib/partner-links";
import { clientAddressOf, registerAttempt } from "@/lib/rate-limit";
import { getSupabaseClient } from "@/lib/supabase-server";
import type { VisitUtm } from "@/lib/store-click";

/**
 * The one resolver of the partner page — `partner.resolve_public_page`,
 * BR-B2B-037 item 2 and BR-B2B-067. `tuggi.app/@nome` and `/d/{slug}` both ask
 * it what a name is, and render what it answers (contract
 * `docs/contracts/identidade-publica.md`, "Site (`service_role`, servidor da
 * página)").
 *
 * service_role, because the function is not granted to `anon`: it reads the
 * account behind an @ and answers the same `not_found` for every name without
 * a page, which is what keeps it from becoming a lookup of who has an account
 * (BR-B2B-067 item 5). It runs on this server only.
 *
 * NOT CACHED, on purpose. A removed photo or a creator whose flag was turned
 * off leaves the page on the next read (BR-B2B-067 item 2.b), and an unknown
 * name stored per string would be one more object for anyone typing `/@<x>`.
 * `cache` only shares the one call between the metadata and the page.
 */

export type DbLangMap = Record<string, string>;

export interface PublicRoute {
  id: string;
  slug: string;
  name: string;
}

export interface PublicPoi {
  id: string;
  name: string;
}

export interface FeaturedRoutePreview {
  poiId: string;
  /** Stop name per database language (`pt-br`, `en-us`…). */
  names: DbLangMap;
  /** Clip URL per database language. Never empty: a preview without audio is no preview. */
  audio: DbLangMap;
}

export interface FeaturedRoute {
  id: string;
  slug: string;
  names: DbLangMap;
  distanceKm: number | null;
  stopsCount: number | null;
  durationMin: number | null;
  /** GeoJSON LineString coordinates, `[lng, lat][]`. Null when the route has no drawn path. */
  path: number[][] | null;
  preview: FeaturedRoutePreview | null;
}

export interface CreatorPage {
  state: "page";
  kind: "creator";
  clientId: string;
  name: string;
  /**
   * The name of the account shown above the @, only while the creator keeps
   * the authorization on (BR-B2B-067 item 2.b, BR-USUARIO-050 item 2.d): the
   * resolver sends `display_name` as `drive.published_name`, or the @ without
   * it. Null when it is the @, so the @ is never shown twice (DS-COMPONENTE-133).
   */
  publishedName: string | null;
  photoKey: string | null;
  verified: boolean;
  bio: string | null;
  routes: PublicRoute[];
  discoveredPois: PublicPoi[];
  /** Distinct listeners, all time. Null below the floor the database keeps (BR-B2B-067). */
  listenersTotal: number | null;
  featuredRoute: FeaturedRoute | null;
  /** The account's networks (BR-B2B-061 item 6); `{}` without any. */
  social: PartnerSocial;
}

export interface ClientPage {
  state: "page";
  kind: "client";
  clientId: string;
  /** The client's slug: the blocks of the page come from the `/d/{slug}` read of it. */
  name: string;
  verified: boolean;
  /** False when the contract ended (BR-B2B-067 item 6): the page stays, the capture does not. */
  attributes: boolean;
  /** The networks of the guide or of the client's place (BR-B2B-061 item 6); `{}` without any. */
  social: PartnerSocial;
}

export type PublicPage =
  | CreatorPage
  | ClientPage
  | MinimalPage
  | { state: "redirect"; to: string }
  | { state: "not_found" };

/**
 * The partners without a place whose client record is a person: the
 * influencer and the driver of the app request (BR-B2B-066), and the guide
 * (BR-B2B-064). Their client name is the party of the term, with a CPF the
 * civil name, which a page never shows (BR-USUARIO-050 item 2).
 */
export const PERSON_PARTNER_TYPES: ReadonlySet<string> = new Set(["influencer", "driver", "tour_guide"]);

export const isPersonPartner = (clientType: string | null | undefined): boolean =>
  Boolean(clientType && PERSON_PARTNER_TYPES.has(clientType));

/**
 * The minimal page, BR-B2B-067 item 2.d: the one partner page with only the
 * blocks a person partner without routes has, photo, @, networks and the way
 * to the app (DS-COMPONENTE-110). No seal (BR-USUARIO-050 item 10), bio,
 * itineraries, POIs or report. It credits and counts as the other pages do
 * (item 3), and stops crediting when the contract ended (item 6).
 *
 * The resolver answers these names as a client page today, without the
 * account's photo, authorized name or networks: until it sends `kind: minimal`
 * with them (contract `identidade-publica.md`, "Site", item 2 of the pending
 * list), the page shows the initial, the @ and the networks the client answer
 * carries. Both answers are read, so the migration can come first.
 */
export interface MinimalPage {
  state: "page";
  kind: "minimal";
  clientId: string;
  /** The @, which is the client's slug (BR-B2B-066, the slug of a person partner is its @). */
  name: string;
  /** The authorized name, by the rule of `drive.published_name` (BR-USUARIO-050 item 2.d); null shows the @. */
  publishedName: string | null;
  photoKey: string | null;
  attributes: boolean;
  social: PartnerSocial;
}

/** The minimal page of a client answer whose record is a person partner, or null for a place or a client. */
export function minimalPageOf(page: ClientPage, clientType: string | null | undefined): MinimalPage | null {
  if (!isPersonPartner(clientType)) return null;
  return {
    state: "page",
    kind: "minimal",
    clientId: page.clientId,
    name: page.name,
    publishedName: null,
    photoKey: null,
    attributes: page.attributes,
    social: page.social,
  };
}

/** A page built from an account (BR-B2B-067 items 2.b and 2.d): photo, @ and the blocks it has. */
export type AccountPage = CreatorPage | MinimalPage;

export const NOT_FOUND: PublicPage = { state: "not_found" };

/**
 * The longest name worth asking the database about. An @ is far shorter
 * (BR-USUARIO-050) and so is a slug; anything longer is an answer already.
 */
const NAME_MAX_LENGTH = 64;

/** The name in the URL, without the `@` in front, or null when it cannot be one. */
export function publicNameOf(raw: string): string | null {
  let value = raw;
  try {
    value = decodeURIComponent(raw);
  } catch {
    return null;
  }
  value = value.trim().replace(/^@/, "");
  if (!value || value.length > NAME_MAX_LENGTH || /[\s/\\]/.test(value)) return null;
  return value;
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value : null;

const count = (value: unknown): number | null =>
  typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;

const measure = (value: unknown): number | null => {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null;
};

/** A `{ "<lang>": "<text>" }` object, keeping only the non-empty strings. */
function langMap(value: unknown): DbLangMap {
  if (!isObject(value)) return {};
  const out: DbLangMap = {};
  for (const [lang, entry] of Object.entries(value)) {
    const v = text(entry);
    if (v) out[lang] = v;
  }
  return out;
}

function lineString(value: unknown): number[][] | null {
  if (!isObject(value) || value.type !== "LineString" || !Array.isArray(value.coordinates)) return null;
  const coords = value.coordinates.filter(
    (pair): pair is number[] =>
      Array.isArray(pair) && pair.length >= 2 && pair.every((n) => typeof n === "number" && Number.isFinite(n))
  );
  return coords.length > 1 ? coords : null;
}

function featuredRouteOf(value: unknown): FeaturedRoute | null {
  if (!isObject(value)) return null;
  const id = text(value.id);
  const slug = text(value.slug);
  const names = langMap(value.names);
  if (!id || !slug || !Object.keys(names).length) return null;

  let preview: FeaturedRoutePreview | null = null;
  if (isObject(value.preview)) {
    const poiId = text(value.preview.poi_id);
    const audio = langMap(value.preview.audio);
    const previewNames = langMap(value.preview.names);
    if (poiId && Object.keys(audio).length && Object.keys(previewNames).length) {
      preview = { poiId, names: previewNames, audio };
    }
  }

  return {
    id,
    slug,
    names,
    distanceKm: measure(value.distance_km),
    stopsCount: count(value.stops_count),
    durationMin: measure(value.duration_min),
    path: lineString(value.path),
    preview,
  };
}

function listOf<T>(value: unknown, pick: (row: Json) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    const item = isObject(row) ? pick(row) : null;
    return item ? [item] : [];
  });
}

/** `display_name` of the resolver when it is a name of its own, null when it is the @ (or absent). */
function publishedNameOf(value: unknown, name: string): string | null {
  const shown = text(value)?.trim() ?? null;
  return shown && shown !== name ? shown : null;
}

/**
 * The title of a creator: the authorized name, or the @ (BR-B2B-067 item 2.b).
 * The page, its alt text and its share card all say this one.
 */
export const creatorTitleOf = (page: Pick<AccountPage, "name" | "publishedName">): string =>
  page.publishedName ?? `@${page.name}`;

/**
 * The answer of the resolver as the page reads it. A missing new field is
 * the same as `null` (DS-COMPONENTE-110: a block without content does not
 * appear), so this page works before and after the migrations that add
 * `listeners_total`, `featured_route` and `social`. An answer it cannot read throws:
 * an unknown shape taken for `not_found` would answer the invite for a real page.
 *
 * A page of a kind it does not know yet is not one of those: it has a client
 * and an @, and it opens as the minimal page, the one that shows the least
 * (the @, never a name the database did not authorize, BR-USUARIO-050 item 2).
 * A new kind from the database is then a poorer page for a while, never a 500.
 */
export function parsePublicPage(data: unknown): PublicPage {
  if (!isObject(data)) throw new Error("resolve_public_page: answer is not an object");

  if (data.state === "not_found") return NOT_FOUND;

  if (data.state === "redirect") {
    const to = text(data.to);
    if (!to) throw new Error("resolve_public_page: redirect without a target");
    return { state: "redirect", to };
  }

  if (data.state === "page") {
    const clientId = text(data.client_id);
    const name = text(data.name);
    if (!clientId || !name) throw new Error("resolve_public_page: page without client_id or name");

    if (data.kind === "client") {
      return {
        state: "page",
        kind: "client",
        clientId,
        name,
        verified: data.verified === true,
        attributes: data.attributes === true,
        social: partnerSocialOf(data.social),
      };
    }

    if (data.kind === "creator") {
      return {
        state: "page",
        kind: "creator",
        clientId,
        name,
        publishedName: publishedNameOf(data.display_name, name),
        photoKey: text(data.photo_key),
        verified: data.verified === true,
        bio: text(data.bio),
        routes: listOf(data.routes, (row) => {
          const id = text(row.id);
          const slug = text(row.slug);
          const routeName = text(row.name);
          return id && slug && routeName ? { id, slug, name: routeName } : null;
        }),
        discoveredPois: listOf(data.discovered_pois, (row) => {
          const id = text(row.id);
          const poiName = text(row.name);
          return id && poiName ? { id, name: poiName } : null;
        }),
        listenersTotal: count(data.listeners_total),
        featuredRoute: featuredRouteOf(data.featured_route),
        social: partnerSocialOf(data.social),
      };
    }

    const known = data.kind === "minimal";
    if (!known) console.error(`resolve_public_page: unknown page kind ${String(data.kind)}, shown as minimal`);
    return {
      state: "page",
      kind: "minimal",
      clientId,
      name,
      publishedName: known ? publishedNameOf(data.display_name, name) : null,
      photoKey: known ? text(data.photo_key) : null,
      attributes: data.attributes === true,
      social: partnerSocialOf(data.social),
    };
  }

  throw new Error(`resolve_public_page: unknown answer ${String(data.state)}/${String(data.kind)}`);
}

/**
 * What a name is. Throws when the database could not answer: a failure is
 * never served as "no page" (that would be a 404 for a real partner).
 */
export const resolvePublicPage = cache(async (rawName: string): Promise<PublicPage> => {
  const name = publicNameOf(rawName);
  if (!name) return NOT_FOUND;
  const { data, error } = await getSupabaseClient("serviceRole")
    .schema("partner")
    .rpc("resolve_public_page", { p_name: name });
  if (error) throw new Error(`partner.resolve_public_page: ${error.code} ${error.message}`);
  return parsePublicPage(data);
});

/**
 * What a route page shows of its creator (#1485): the identity blocks of the
 * creator's own page, and nothing else.
 */
export type RouteAuthor = Pick<CreatorPage, "name" | "publishedName" | "bio" | "social"> & {
  /** The photo by this site's path (`creatorPhotoSrc`), never the storage key. */
  photoSrc: string | null;
  /**
   * The creator's partner record, the one her page `/@nome` hands to its store
   * buttons, so the route page downloads for her (#1489, BR-B2B-067 item 3).
   * Null when the resolver did not answer: no capture, nothing credited.
   */
  clientId: string | null;
};

/**
 * The creator credited on a route page (#1485, BR-B2B-067 items 2.b and 3),
 * read live from the resolver of `tuggi.app/@nome`, so the route page shows
 * what the creator's page shows and nothing more: the name only with the
 * authorization (BR-USUARIO-050 item 2.d), the moderated photo, the bio and
 * the networks.
 *
 * `handle` is the @ the route snapshot recorded (scripts/update-routes.mjs).
 * An @ changed since then redirects once to the current one, as the page does
 * (BR-B2B-067 item 4). Null when that page no longer lists the route: a flag
 * turned off, a contract ended, a route taken down. The credit leaves with it.
 *
 * A resolver that did not answer gives the @ alone: the snapshot already knew
 * this route is the creator's, the @ is what anyone may see (BR-USUARIO-050
 * item 2), and a build or a revalidation never fails over a credit.
 */
export async function resolveRouteAuthor(handle: string, routeId: string): Promise<RouteAuthor | null> {
  try {
    let page = await resolvePublicPage(handle);
    if (page.state === "redirect") page = await resolvePublicPage(page.to);
    if (page.state !== "page" || page.kind !== "creator") return null;
    if (!page.routes.some((route) => route.id === routeId)) return null;
    // A new object with the blocks the route page shows and the partner id
    // its download credits, so the storage key and the creator's other routes
    // never travel with it.
    const { clientId, name, publishedName, bio, social } = page;
    return { clientId, name, publishedName, photoSrc: creatorPhotoSrc(page), bio, social };
  } catch (err) {
    console.error("route author: the resolver did not answer", err instanceof Error ? err.message : "unknown");
    return { clientId: null, name: handle, publishedName: null, photoSrc: null, bio: null, social: {} };
  }
}

/**
 * The text of a `{ "<lang>": "<text>" }` map in the visitor's language: the
 * same order the welcome audio of `/d/{slug}` follows (`fetchLocalizedWelcome`
 * in src/lib/partner.ts), the exact dialect first and `en-us` after it, and
 * then the first one there is.
 */
export function pickLang(map: DbLangMap, dbLang: string): { lang: string; value: string } | null {
  for (const lang of [dbLang, "en-us"]) {
    if (map[lang]) return { lang, value: map[lang] };
  }
  const first = Object.keys(map)[0];
  return first ? { lang: first, value: map[first] } : null;
}

/**
 * WHERE THE CREATOR'S PHOTO IS READ FROM: a path of this site, and never a
 * storage address (BR-B2B-067 item 2.b). The key of the moderated copy
 * (`<user id>/<file>.jpg` in the private `profile-photos` bucket) carries the
 * account id, which is also the purchase system's id of that person; a signed
 * URL carries the key twice, in the path and in its token, and a page a robot
 * indexed cannot take it back. The page names the photo by the public @ and
 * the route below serves the bytes.
 *
 * `v` changes when the photo does, so a new photo is fetched at once instead
 * of waiting for the browser's copy to expire. It is a digest of the key and
 * says nothing about it: the file part is random.
 */
export function creatorPhotoSrc(page: Pick<AccountPage, "name" | "photoKey">): string | null {
  if (!page.photoKey) return null;
  const version = createHash("sha256").update(page.photoKey, "utf8").digest("base64url").slice(0, 12);
  return `/@${encodeURIComponent(page.name)}/photo?v=${version}`;
}

/**
 * The image types a public image can be. Raster only: an SVG served from this
 * origin would run its script as the site. Anything else is not served.
 */
const PUBLIC_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export interface PublicImage {
  bytes: ArrayBuffer;
  contentType: string;
}

/** Where one kind of public image comes from: the function that names the object, and its bucket. */
interface PublicImageSource {
  fn: "public_photo_key" | "public_logo_key";
  param: "p_name" | "p_handle";
  bucket: "profile-photos" | "partner-logos";
}

/**
 * The bytes of a public image of an exact @: the function of `partner` gives
 * the key of the object when that image is public, the object is read here
 * with service_role, and the key never leaves this server.
 *
 * Null for every name without that image, and for an object that could not be
 * read or is not a raster image: the one 404. Throws when the database did not
 * answer (a function not yet deployed included), so a failure is never served
 * as "no image". The log never names the key, which carries an account id.
 */
async function fetchPublicImage(rawName: string, source: PublicImageSource): Promise<PublicImage | null> {
  const name = publicNameOf(rawName);
  if (!name) return null;
  const client = getSupabaseClient("serviceRole");
  const { data: key, error } = await client.schema("partner").rpc(source.fn, { [source.param]: name });
  if (error) throw new Error(`partner.${source.fn}: ${error.code} ${error.message}`);
  if (typeof key !== "string" || !key) return null;

  const { data, error: downloadError } = await client.storage.from(source.bucket).download(key);
  if (downloadError || !data) {
    console.error(`${source.bucket}: could not read the public image`, downloadError?.message ?? "no data");
    return null;
  }
  const contentType = data.type.split(";")[0].trim().toLowerCase();
  if (!PUBLIC_IMAGE_TYPES.has(contentType)) {
    console.error(`${source.bucket}: the public image is not a type this site serves`, contentType || "none");
    return null;
  }
  return { bytes: await data.arrayBuffer(), contentType };
}

/**
 * The bytes behind `tuggi.app/@<name>/photo`: the moderated copy of the
 * account (BR-USUARIO-052 item 2.e) when the photo of that exact @ is public,
 * a creator with a page (BR-B2B-067 item 2.b) or a guide shown in "Parceiros"
 * (BR-B2B-064 item 4.a). The database decides both cases in one place,
 * `partner.public_photo_key` (contract `parceiro-sem-local.md` 8.7).
 */
export function fetchPublicPhoto(rawName: string): Promise<PublicImage | null> {
  return fetchPublicImage(rawName, { fn: "public_photo_key", param: "p_name", bucket: "profile-photos" });
}

/**
 * The bytes behind `tuggi.app/@<handle>/logo` (#1574): the approved logo of
 * the partner (`approved_logo_path` in the private bucket `partner-logos`),
 * which the partner sheet of the app shows when the account has no photo. The
 * database decides whose logo is public, `partner.public_logo_key`.
 */
export function fetchPublicLogo(rawHandle: string): Promise<PublicImage | null> {
  return fetchPublicImage(rawHandle, { fn: "public_logo_key", param: "p_handle", bucket: "partner-logos" });
}

/**
 * A user agent that says it is a robot: a search crawler, a link preview
 * (WhatsApp, Facebook, Slack, Telegram…) or a page measurer. An empty one
 * counts too: a person's browser always sends one.
 */
const DECLARED_ROBOT =
  /bot\b|bot\/|crawl|spider|slurp|facebookexternalhit|facebookcatalog|whatsapp|embedly|preview|lighthouse|pagespeed|headless|python-requests|curl\/|wget/i;

export function isDeclaredRobot(userAgent: string | null | undefined): boolean {
  const ua = userAgent?.trim();
  return !ua || DECLARED_ROBOT.test(ua);
}

export type PageVisitVia = PartnerPageVia;

export const PAGE_VISIT_BUCKET = "page-visit";
export const PAGE_VISIT_WINDOW_SECONDS = 60 * 60;
/**
 * Openings of one page counted per address per hour (BR-B2B-068 item 2.e).
 * The same ceiling as a kit scan: a hotel Wi-Fi full of guests opening the
 * hotel's page stays under it, a script reloading a page to inflate it does
 * not. Above it the page opens as always and the opening is not counted.
 */
export const PAGE_VISIT_LIMIT_PER_WINDOW = 30;

/**
 * Taps on the download button of one page counted per address per hour
 * (BR-B2B-068 item 2.f), in a bucket of their own: the ceiling and the window
 * of the opening, since a tap never outnumbers the openings of a person.
 */
export const DOWNLOAD_TAP_BUCKET = "download-tap";
export const DOWNLOAD_TAP_LIMIT_PER_WINDOW = PAGE_VISIT_LIMIT_PER_WINDOW;

/** What became of one count: `ignored` is a robot or an address above the ceiling. */
export type PartnerPageCount = "recorded" | "ignored" | "unknown_client" | "failed";

/** Whether one opening may be counted: `ignored` is a robot or an address above the ceiling. */
export type OpeningAdmission = "admitted" | "ignored" | "failed";

/**
 * The one gate every opening the site counts goes through (BR-B2B-068 items
 * 2.e, 2.f and 13.b): never a declared robot, at most `limit` per address and
 * page in the window. `page` names what is counted (a client, a route), so
 * browsing many pages spends nobody's budget. The counter keeps only a keyed
 * digest of the address (item 11); a counter that cannot be consulted counts
 * nothing.
 */
export async function admitOpening(
  bucket: string,
  page: string,
  limit: number,
  requestHeaders: Headers
): Promise<OpeningAdmission> {
  if (isDeclaredRobot(requestHeaders.get("user-agent"))) return "ignored";
  try {
    const decision = await registerAttempt({
      bucket: `${bucket}:${page}`,
      clientAddress: clientAddressOf(requestHeaders),
      windowSeconds: PAGE_VISIT_WINDOW_SECONDS,
      maxAttempts: limit,
    });
    if (decision.allowed) return "admitted";
    return decision.reason === "limit" ? "ignored" : "failed";
  } catch (err) {
    console.error(`${bucket}: the ceiling could not be consulted:`, (err as Error)?.name ?? "unknown");
    return "failed";
  }
}

/**
 * The one way the partner page counts something (2.e and 2.f): through
 * `admitOpening`, then the function with the UTM of the arrival, raw (the
 * database normalizes it), null when absent. Nothing about the person is
 * sent: the row has no person, address nor agent (BR-B2B-068 item 11).
 */
async function countOnPartnerPage(
  fn: "record_page_visit_v2" | "record_download_tap_v1",
  bucket: string,
  limit: number,
  { clientId, via, utm }: DownloadTap,
  requestHeaders: Headers
): Promise<PartnerPageCount> {
  const admission = await admitOpening(bucket, clientId, limit, requestHeaders);
  if (admission !== "admitted") return admission;
  try {
    const { data, error } = await getSupabaseClient("serviceRole")
      .schema("partner")
      .rpc(fn, {
        p_client_id: clientId,
        p_via: via,
        p_utm_source: utm.utm_source ?? null,
        p_utm_medium: utm.utm_medium ?? null,
        p_utm_campaign: utm.utm_campaign ?? null,
      });
    if (error) {
      console.error(`partner.${fn}:`, error.code, error.message);
      return "failed";
    }
    return data === false ? "unknown_client" : "recorded";
  } catch (err) {
    console.error(`partner.${fn} failed:`, err);
    return "failed";
  }
}

/**
 * Counts one opening of the page, for "visitaram o perfil" (BR-B2B-067 item 7,
 * BR-B2B-068 item 2.e): every render, with the UTM of the URL opened. The
 * bucket names the page, so browsing many pages spends nobody's budget. A
 * failure costs one count and never the page.
 */
export async function recordPageVisit(
  clientId: string,
  via: PageVisitVia,
  utm: VisitUtm,
  requestHeaders: Headers
): Promise<void> {
  await countOnPartnerPage(
    "record_page_visit_v2",
    PAGE_VISIT_BUCKET,
    PAGE_VISIT_LIMIT_PER_WINDOW,
    { clientId, via, utm },
    requestHeaders
  );
}

/**
 * Counts one tap on the download button of the page (BR-B2B-068 item 2.f),
 * posted by the browser (`sendDownloadTap`) with the UTM of the page where it
 * was tapped. Never an install.
 */
export function recordDownloadTap(tap: DownloadTap, requestHeaders: Headers): Promise<PartnerPageCount> {
  return countOnPartnerPage(
    "record_download_tap_v1",
    DOWNLOAD_TAP_BUCKET,
    DOWNLOAD_TAP_LIMIT_PER_WINDOW,
    tap,
    requestHeaders
  );
}

/**
 * What a visitor can report on a creator's page (BR-USUARIO-051 item 5): the
 * three fields the database knows, `nickname` being the @. The function
 * refuses anything else with 22023.
 */
export const PAGE_REPORT_FIELDS = ["display_name", "nickname", "bio"] as const;
export type PageReportField = (typeof PAGE_REPORT_FIELDS)[number];

export const isPageReportField = (value: unknown): value is PageReportField =>
  typeof value === "string" && (PAGE_REPORT_FIELDS as readonly string[]).includes(value);

export const PAGE_REPORT_BUCKET = "page-report";
export const PAGE_REPORT_WINDOW_SECONDS = 60 * 60;
/**
 * Reports of one page sent per address per hour. A repeated report adds to
 * the count of the open one (contract `identidade-publica.md`, "Denúncia"),
 * so the ceiling is what keeps one address from pushing a page up the queue
 * of the CMS. Ten is more than a hotel Wi-Fi of guests reporting the same
 * page in one hour; a script reposting the form meets it at once.
 */
export const PAGE_REPORT_LIMIT_PER_WINDOW = 10;

/**
 * What the visitor is told. `received` for every answer about the name
 * (reported, no page, an empty field, the ceiling), so the form never says
 * whether a name has an account (BR-B2B-067 item 5); `failed` only when
 * nothing could be recorded and trying again can work.
 */
export type PageReportOutcome = "received" | "failed";

/**
 * Sends a report of the page named in the URL to the CMS queue
 * (`partner.report_public_page_as`, BR-USUARIO-051 item 5). The report
 * changes nothing on the page; a curator decides. Nothing about the person
 * is sent, and the report id and count stay on this server. The name is the
 * one the page showed: the function does not follow a redirect.
 */
export async function reportPublicPage(
  rawName: string,
  field: PageReportField,
  requestHeaders: Headers
): Promise<PageReportOutcome> {
  const name = publicNameOf(rawName);
  if (!name) return "received";
  try {
    const decision = await registerAttempt({
      bucket: `${PAGE_REPORT_BUCKET}:${name.toLowerCase()}`,
      clientAddress: clientAddressOf(requestHeaders),
      windowSeconds: PAGE_REPORT_WINDOW_SECONDS,
      maxAttempts: PAGE_REPORT_LIMIT_PER_WINDOW,
    });
    // The ceiling answers like a report taken. A counter that could not
    // count is the server failing, and waiting works.
    if (!decision.allowed) return decision.reason === "limit" ? "received" : "failed";

    const { data, error } = await getSupabaseClient("serviceRole")
      .schema("partner")
      .rpc("report_public_page_as", { p_name: name, p_field: field });
    if (error) {
      // 22023: a field the page has not got, an empty bio. Same answer as a name without a page.
      if (error.code === "22023") return "received";
      console.error("partner.report_public_page_as:", error.code || error.message);
      return "failed";
    }
    if (isObject(data) && (data.state === "reported" || data.state === "not_found")) return "received";
    console.error("partner.report_public_page_as: unknown answer");
    return "failed";
  } catch (err) {
    console.error("partner.report_public_page_as failed:", err instanceof Error ? err.message : "unknown");
    return "failed";
  }
}
