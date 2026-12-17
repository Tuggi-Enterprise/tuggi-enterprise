/**
 * Where a visit came from, decided in ONE place for the whole site (#1370,
 * epic #1367). The store links carry it, the click row stores it, and the app
 * reads it back from the Play referrer or from the row matched by IPv4, so the
 * CMS can say which origin brings installs.
 *
 * The rules are the epic's "Interface fixada", and they are the same on every
 * consumer:
 *
 *  - UTM in the arrival URL wins: `origin_source = utm_source`,
 *    `origin_medium = utm_medium` (`(not set)` when only the source came).
 *  - Without UTM, the host of `document.referrer`: a search engine gives
 *    `<engine>/organic`, a social network `<network>/social`, any other host
 *    `<host>/referral`, and no referrer (or our own site) `(direct)/(none)`.
 *  - `landing_page` is a closed list, read from the path of the first page.
 *  - The invite page is `tuggi_invite/referral`, without UTM and without host
 *    (BR-MONETIZACAO-085 item 2.g.i).
 *
 * THE ORIGIN LIVES IN THIS MODULE'S MEMORY AND NOWHERE ELSE: no cookie, no
 * localStorage, no sessionStorage. It is computed at the first read after the
 * document loads and survives the soft navigations of the Next router, which
 * keep the module alive; a full reload starts over. Storing it on the device
 * would be a second collection the policy does not declare.
 *
 * Pure apart from that memory: no React and no Next import, so a spec can run
 * every function here in Node and the API route can validate with the same
 * list the browser writes from.
 */

import { LOCALES } from "../i18n/locales";
import { pathnames } from "../i18n/pathnames";
import { visitUtmOf } from "./store-click";
import { withoutControlCharacters } from "./attribution";

export const LANDING_PAGES = ["home", "coverage", "partner", "invite", "route", "blog", "legal", "other"] as const;

export type LandingPage = (typeof LANDING_PAGES)[number];

export interface ArrivalOrigin {
  origin_source: string;
  origin_medium: string;
  /** The visit's `utm_campaign`, for the Play referrer. Not a column of its own: the row keeps it as `utm_campaign`. */
  utm_campaign: string | null;
  landing_page: LandingPage;
}

/** The invite page's origin, whatever brought the friend there (BR-MONETIZACAO-085 item 2.g.i). */
export const INVITE_ORIGIN: ArrivalOrigin = Object.freeze({
  origin_source: "tuggi_invite",
  origin_medium: "referral",
  utm_campaign: null,
  landing_page: "invite",
});

/** Hosts that are this site: a referrer from them is an internal page, never an origin. */
export const SITE_HOSTS = ["tuggi.app", "www.tuggi.app"] as const;

/** Column sizes of `drive.click_fingerprints` (epic #1367): a longer value would make Postgres refuse the row. */
export const ORIGIN_SOURCE_MAX_LENGTH = 100;
export const ORIGIN_MEDIUM_MAX_LENGTH = 32;

const DIRECT: Pick<ArrivalOrigin, "origin_source" | "origin_medium"> = {
  origin_source: "(direct)",
  origin_medium: "(none)",
};

type HostRule = readonly [source: string, pattern: RegExp];

/**
 * Search engines of the epic. Google only on its own search host (any country
 * TLD) and its Android search app: `mail.google.com` is a referral, as in GA4.
 */
const SEARCH_ENGINES: readonly HostRule[] = [
  ["google", /^(www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$|^com\.google\.android\.googlequicksearchbox$/],
  ["bing", /(^|\.)bing\.com$/],
  ["duckduckgo", /(^|\.)duckduckgo\.com$/],
  ["yahoo", /(^|\.)yahoo\.[a-z]{2,3}(\.[a-z]{2})?$/],
  ["ecosia", /(^|\.)ecosia\.org$/],
];

/**
 * Social networks of the epic, by their web hosts, short links and Android
 * packages (Chrome reports an app as `android-app://<package>`). `t.co` and
 * `x.com` are the same network, named `x`.
 */
const SOCIAL_NETWORKS: readonly HostRule[] = [
  ["instagram", /(^|\.)instagram\.com$|^com\.instagram\.android$/],
  ["facebook", /(^|\.)(facebook\.com|fb\.com|fb\.me)$|^com\.facebook\.(katana|orca|lite)$/],
  ["x", /^t\.co$|(^|\.)(x\.com|twitter\.com)$|^com\.twitter\.android$/],
  ["linkedin", /(^|\.)linkedin\.com$|^lnkd\.in$|^com\.linkedin\.android$/],
  ["tiktok", /(^|\.)tiktok\.com$|^com\.zhiliaoapp\.musically$/],
  ["youtube", /(^|\.)youtube\.com$|^youtu\.be$|^com\.google\.android\.youtube$/],
  ["whatsapp", /(^|\.)whatsapp\.(com|net)$|^wa\.me$|^com\.whatsapp$/],
  ["pinterest", /(^|\.)pinterest\.[a-z]{2,3}(\.[a-z]{2})?$|^pin\.it$|^com\.pinterest$/],
];

/** The host of a referrer, lower case and without a trailing dot; null when there is none to read. */
function referrerHost(referrer: string): string | null {
  if (!referrer) return null;
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/\.$/, "");
    return host || null;
  } catch {
    return null;
  }
}

function matchHost(host: string, rules: readonly HostRule[]): string | null {
  for (const [source, pattern] of rules) if (pattern.test(host)) return source;
  return null;
}

/** Source and medium from the referrer alone (the visit had no UTM). */
export function referrerOriginOf(
  referrer: string,
  ownHost?: string
): Pick<ArrivalOrigin, "origin_source" | "origin_medium"> {
  const host = referrerHost(referrer);
  if (!host || isSiteHost(host, ownHost)) return DIRECT;
  const engine = matchHost(host, SEARCH_ENGINES);
  if (engine) return { origin_source: engine, origin_medium: "organic" };
  const network = matchHost(host, SOCIAL_NETWORKS);
  if (network) return { origin_source: network, origin_medium: "social" };
  return { origin_source: host.replace(/^www\./, ""), origin_medium: "referral" };
}

function isSiteHost(host: string, ownHost?: string): boolean {
  return (SITE_HOSTS as readonly string[]).includes(host) || (!!ownHost && host === ownHost.toLowerCase());
}

/** True when the referrer is a page of this site (a reload or a plain link inside it), not an arrival. */
export function isInternalReferrer(referrer: string, ownHost?: string): boolean {
  const host = referrerHost(referrer);
  return !!host && isSiteHost(host, ownHost);
}

const LOCALE_PREFIX = new RegExp(`^/(?:${LOCALES.join("|")})(?=/|$)`);

const segmentsOf = (entry: string | Record<string, string>): string[] =>
  (typeof entry === "string" ? [entry] : Object.values(entry)).map((path) => path.split("/")[1]);

/** First path segments of each landing, the translated slugs read from the route map (SSOT). */
const COVERAGE_SEGMENTS = new Set(["coverage", "tours"]);
const BLOG_SEGMENTS = new Set(["updates", ...segmentsOf(pathnames["/updates"])]);

function decodedPath(pathname: string): string {
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    // A malformed escape is read as written.
  }
  const bare = path.replace(LOCALE_PREFIX, "").replace(/\/+$/, "");
  return bare || "/";
}

/**
 * The landing page of a path, from the closed list. `/@nome` reads as
 * `partner`: an invite page under the same address says so itself
 * (`pinArrivalOrigin(INVITE_ORIGIN)`), because only the server knows which
 * of the two the name is. `/download` is a partner's page only with `?ID=`.
 */
export function landingPageOf(pathname: string, search = ""): LandingPage {
  const path = decodedPath(pathname);
  if (path === "/") return "home";
  if (path.startsWith("/@")) return "partner";
  const first = path.split("/")[1];
  if (first === "d" || first === "at") return "partner";
  if (first === "download") return new URLSearchParams(search).get("ID") ? "partner" : "other";
  if (first === "c") return "invite";
  // `/t/<slug>` attributes as `/r/` does (BR-B2B-066 item 3, #1615): same family, same landing label.
  if (first === "r" || first === "route" || first === "t") return "route";
  if (first === "trust-center") return "legal";
  if (COVERAGE_SEGMENTS.has(first)) return "coverage";
  if (BLOG_SEGMENTS.has(first)) return "blog";
  return "other";
}

/**
 * The pages whose own hook decides the capture of their load: the shared
 * links that run `usePartnerFirstTouch` or `useInviteClick` (`/d/`, `/@`,
 * `/download`, `/c/`, `/r/`, `/route/`, `/t/`). There the layout stays out, so one
 * load never writes two rows; the hook writes the partner's or the invite's
 * click, or the visit when it has neither (`conversionHooks.ts`).
 */
export function pageOwnsItsCapture(pathname: string): boolean {
  const path = decodedPath(pathname);
  if (path.startsWith("/@")) return true;
  return ["d", "at", "download", "c", "r", "route", "t"].includes(path.split("/")[1]);
}

/** The origin of an arrival, from what the browser knows at the first page. */
export function originOf(arrival: {
  search: string;
  referrer: string;
  pathname: string;
  /** This page's hostname, without the port: a referrer from it is internal. */
  ownHost?: string;
}): ArrivalOrigin {
  const landing_page = landingPageOf(arrival.pathname, arrival.search);
  if (landing_page === "invite") return INVITE_ORIGIN;
  const utm = visitUtmOf(arrival.search);
  const utm_campaign = utm.utm_campaign ?? null;
  if (utm.utm_source) {
    return {
      origin_source: utm.utm_source,
      origin_medium: utm.utm_medium ?? "(not set)",
      utm_campaign,
      landing_page,
    };
  }
  return { ...referrerOriginOf(arrival.referrer, arrival.ownHost), utm_campaign, landing_page };
}

/** The three columns of a click row, for the body of `POST /api/attribution`. */
export function originFieldsOf(
  origin: ArrivalOrigin | null
): Partial<Pick<ArrivalOrigin, "origin_source" | "origin_medium" | "landing_page">> {
  if (!origin) return {};
  const { origin_source, origin_medium, landing_page } = origin;
  return { origin_source, origin_medium, landing_page };
}

/**
 * The three columns as the API route accepts them from an untrusted body:
 * text, control characters out, cut to the column, and a landing page from
 * the closed list. Null when any of the three is missing or unusable, so a row
 * never carries half an origin. The database lowers and trims (epic #1367).
 */
export function originColumnsOf(
  body: Record<string, unknown>
): Pick<ArrivalOrigin, "origin_source" | "origin_medium" | "landing_page"> | null {
  const text = (value: unknown, max: number): string | null => {
    if (typeof value !== "string") return null;
    const clean = withoutControlCharacters(value).trim();
    return clean ? clean.slice(0, max) : null;
  };
  const origin_source = text(body.origin_source, ORIGIN_SOURCE_MAX_LENGTH);
  const origin_medium = text(body.origin_medium, ORIGIN_MEDIUM_MAX_LENGTH);
  const landing = body.landing_page;
  if (!origin_source || !origin_medium) return null;
  if (typeof landing !== "string" || !(LANDING_PAGES as readonly string[]).includes(landing)) return null;
  return { origin_source, origin_medium, landing_page: landing as LandingPage };
}

// ── The memory of this page load ────────────────────────────────────────────

interface Arrival {
  origin: ArrivalOrigin;
  /** The path of the first page: a capture only happens there, never after a soft navigation. */
  landingPath: string;
  /** Whether the load came from outside the site. */
  external: boolean;
}

let arrival: Arrival | undefined;
let captureSpent = false;
const listeners = new Set<() => void>();

function currentArrival(): Arrival | null {
  if (typeof window === "undefined") return null;
  if (!arrival) {
    const { search, pathname, hostname } = window.location;
    const referrer = document.referrer;
    arrival = {
      origin: originOf({ search, referrer, pathname, ownHost: hostname }),
      landingPath: pathname,
      external: !isInternalReferrer(referrer, hostname),
    };
  }
  return arrival;
}

/** This load's origin; null on the server, which never knows it (pages are cached by the CDN). */
export function arrivalOrigin(): ArrivalOrigin | null {
  return currentArrival()?.origin ?? null;
}

/** For `useSyncExternalStore`: the origin only changes when a page pins it. */
export function subscribeArrivalOrigin(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const onLandingPage = (current: Arrival) => window.location.pathname === current.landingPath;

/**
 * A page that knows better than its path what it is replaces the origin's
 * landing, only while it is still the first page of the load. Today that is
 * the invite page at `/@nome`, which the path reads as a partner's.
 */
export function pinArrivalOrigin(origin: ArrivalOrigin): void {
  const current = currentArrival();
  if (!current || !onLandingPage(current) || current.origin === origin) return;
  current.origin = origin;
  listeners.forEach((listener) => listener());
}

/** A partner's or an invite's capture took this load: no visit row after it. */
export function spendPageLoadCapture(): void {
  captureSpent = true;
}

/**
 * Whether this load may write its visit row, asked once: true only on the
 * first page, when the load came from outside the site and nothing captured
 * yet. Spent by asking, so a second caller, or the same one after a soft
 * navigation, gets false.
 */
export function claimVisitCapture(): boolean {
  const current = currentArrival();
  if (!current || captureSpent || !onLandingPage(current)) return false;
  captureSpent = true;
  return current.external;
}
