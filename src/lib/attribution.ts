/**
 * First touch, as the browser keeps it — BR-B2B-002.
 *
 * One module, imported by the API route that WRITES the cookie and by the
 * client hook that READS it, because the two have to agree on the name, the
 * shape and the lifetime of the same fact. It is deliberately free of React,
 * of `next/*` and of anything server-only: a "use client" module cannot be
 * imported by a route handler without the export turning into a client
 * reference, and a server-only one cannot be imported by a badge.
 *
 * The contract is `docs/contracts/atribuicao-de-parceiro.md`, sections 1, 3 and 9.
 */

/**
 * First-party, `SameSite=Lax`, 90 days, and NOT `HttpOnly`: every store CTA on
 * the site is a client component that reads this to build its link, so the
 * document has to be able to see it. Nothing secret is in it — the two UUIDs
 * are already travelling in a URL the visitor can read.
 */
export const ATTRIBUTION_COOKIE = "tuggi_attr";

/**
 * How long an attribution lives, in days — ONE number for the cookie and for
 * the row, because they are two halves of the same fact.
 *
 * It is the retention of `drive.click_fingerprints` (contract §8;
 * BR-USUARIO-032, item 3; and a declared safeguard of the legitimate-interest
 * assessment BR-USUARIO-034, item 5(b) — shortening it is free, LENGTHENING IT
 * REQUIRES REDOING THAT ASSESSMENT). The cron that prunes the rows lives in the
 * database and is `data`'s; what this side owes is to never outlive it.
 *
 * IT USED TO BE 90 HERE AND 30 THERE, and the gap was not conservative, it was
 * backwards. From day 31 to day 90 the cookie still refused a second partner's
 * capture — first touch, correctly — while the `click_id` it carried pointed at
 * a row that had already been deleted, so it credited nobody. Partner B lost an
 * attribution it had earned to a partner A that could no longer receive it. A
 * cookie that outlives the row it names is not a longer window, it is a window
 * that is closed at both ends.
 */
export const ATTRIBUTION_RETENTION_DAYS = 30;

/**
 * The same number, in the unit `Set-Cookie` speaks. Derived, never retyped:
 * this pair is exactly the shape of the `kRetryDelayMs` defect (2.0 in one
 * file, 2000.0 in another, with the comment next to the wrong one).
 */
export const ATTRIBUTION_COOKIE_MAX_AGE_SECONDS = ATTRIBUTION_RETENTION_DAYS * 24 * 60 * 60;

// ── The IPv4 complement of a click — contract §3 and §4a ────────────────────

/**
 * The path of the Edge Function that completes an existing click row with the
 * visitor's IPv4 — `attribution-ip` in tuggi-drive-v2, BR-B2B-002, contract
 * §4a (#988).
 *
 * WHY A SECOND OBSERVATION EXISTS AT ALL. The two ends of the probabilistic
 * match sat in disjoint address families and neither could reach the other:
 * measured 2026-09-03, 100% of clicks arrive over IPv6 (every hostname
 * Cloudflare proxies publishes AAAA, and browsers prefer v6 — RFC 8305) while
 * every install measured — 219 of them — arrives over IPv4, because the
 * Supabase endpoint publishes no AAAA at all and the app is forced onto v4 no
 * matter what the handset has. No window, radius or extra signal crosses that;
 * a second observation does.
 *
 * WHY IT IS A FUNCTION ON SUPABASE AND NOT A ROUTE OF THIS SITE. The site runs
 * as a Cloudflare Worker, and a Worker hostname is proxied, so it always
 * publishes AAAA. The Supabase host is the same edge the install arrives
 * through and answers over IPv4 only, which is the family the match compares.
 * The function decides everything (origin list, rate limit, IPv4 only,
 * write-once); this site only sends it the click id.
 */
export const ATTRIBUTION_IP_PATH = "/functions/v1/attribution-ip";

/**
 * The origin of that function, read at BUILD time —
 * `NEXT_PUBLIC_ATTRIBUTION_IP_ORIGIN`, which is the project URL of the app's
 * Supabase (`https://tysnkzmljlmmqpbotkxv.supabase.co`).
 *
 * The name is spelled here as a literal on purpose and this is the one place
 * it is: Next only inlines `process.env.NEXT_PUBLIC_*` into the browser bundle
 * when the access is statically analysable, so `process.env[SOME_CONST]` would
 * compile to `undefined` in the very place that needs it. One literal, one
 * owner, and every caller goes through `attributionIpEndpoint()`. On the
 * Worker it is a build variable of Workers Builds, not a runtime one.
 *
 * ABSENT IS A LEGAL STATE AND IT MEANS "DO NOT CALL". A tourist must never see
 * an error for a host that is not his problem, and the deterministic path does
 * not depend on any of this.
 */
const ATTRIBUTION_IP_ORIGIN = (process.env.NEXT_PUBLIC_ATTRIBUTION_IP_ORIGIN ?? "")
  .trim()
  .replace(/\/+$/, "");

/** The absolute URL to complement a click with, or null when unconfigured. */
export function attributionIpEndpoint(): string | null {
  return ATTRIBUTION_IP_ORIGIN ? `${ATTRIBUTION_IP_ORIGIN}${ATTRIBUTION_IP_PATH}` : null;
}

/** The one string that crosses the store, in both channels — contract §2. */
export const CLICK_REFERRER_PREFIX = "tuggi_click_";

/**
 * The legacy token, `partner_id_<uuid>`. The site stopped emitting it, but the
 * app in the field still reads it anywhere in the Play referrer (contract §2),
 * so a value that carries it must never ride in a referrer the site builds.
 */
export const LEGACY_PARTNER_REFERRER_PREFIX = "partner_id_";

/**
 * True when a text carries either attribution token prefix, in any case (the
 * app's readers ignore case). The app reads the FIRST token of the referrer,
 * so a `utm_source=tuggi_click_<A>` typed on partner B's page would credit A
 * (#1370, security review). `originReferrerPairs` drops such a value.
 */
export function hasAttributionTokenShape(value: string): boolean {
  const text = value.toLowerCase();
  return text.includes(CLICK_REFERRER_PREFIX) || text.includes(LEGACY_PARTNER_REFERRER_PREFIX);
}

/** Shape of any id that may be credited: the plain UUID, in either case. */
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What the cookie holds. `ts` is ISO-8601, and it is when FIRST touch happened. */
export interface StoredAttribution {
  partner_id: string;
  click_id: string;
  ts: string;
}

/**
 * The referrer/clipboard payload for a click — `tuggi_click_<uuid>`.
 *
 * Returns null for anything that is not a click id, so a caller cannot build
 * `tuggi_click_undefined` and hand the app a token it will try to resolve.
 */
export function clickToken(clickId: string | null | undefined): string | null {
  if (!clickId || !UUID_PATTERN.test(clickId)) return null;
  return `${CLICK_REFERRER_PREFIX}${clickId}`;
}

/**
 * The cookie value for a first touch — plain JSON, NOT percent-encoded here.
 *
 * `NextResponse.cookies.set` encodes the value on the way out, so encoding it
 * first produced `%257B` on the wire: the reader decoded once, got `%7B`, and
 * every first touch read as absent. The pair is `serialize` → (transport
 * encodes) → `parse` (decodes once), and it round-trips in either direction
 * because JSON of two UUIDs and a timestamp contains nothing to encode.
 */
export function serializeAttribution(value: StoredAttribution): string {
  return JSON.stringify(value);
}

/**
 * The stored first touch, or null when there is none.
 *
 * Validates instead of trusting: this value survives 90 days in a store the
 * visitor can edit, and a malformed one must read as "no first touch yet"
 * rather than as a partner. A cookie holding junk therefore does not
 * permanently block the capture — the next partner visit writes over it.
 */
export function parseAttribution(raw: string | null | undefined): StoredAttribution | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(raw)) as Partial<StoredAttribution> | null;
    if (!parsed || typeof parsed !== "object") return null;
    const { partner_id, click_id, ts } = parsed;
    if (typeof partner_id !== "string" || !UUID_PATTERN.test(partner_id)) return null;
    if (typeof click_id !== "string" || !UUID_PATTERN.test(click_id)) return null;
    return { partner_id, click_id, ts: typeof ts === "string" ? ts : "" };
  } catch {
    return null;
  }
}

/** Picks one cookie out of a `Cookie:` header or out of `document.cookie`. */
export function readCookie(jar: string | null | undefined, name: string): string | null {
  if (!jar) return null;
  for (const part of jar.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    return part.slice(eq + 1).trim();
  }
  return null;
}

/** The first touch this browser is carrying, read from `document.cookie`. */
export function readStoredAttribution(): StoredAttribution | null {
  if (typeof document === "undefined") return null;
  return parseAttribution(readCookie(document.cookie, ATTRIBUTION_COOKIE));
}

// ── Normalisation, and both ends obey it — contract §3 ──────────────────────

/**
 * The primary subtag, lowercased: `pt-BR` → `pt`, so the site writes what the
 * app writes. This single mismatch is what killed the probabilistic match in
 * production — the site stored `pt-BR`, the app sent `pt`, and string equality
 * never fired.
 *
 * Returns null rather than the old literal `"Unknown"`: the column is
 * nullable, a NULL never matches anything, and a row saying "Unknown" both
 * lies and matches every other row that lies the same way.
 */
export function normalizeLanguage(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const subtag = value.trim().split("-")[0]?.toLowerCase() ?? "";
  // `Unknown` was the literal this route used to store when the field was
  // missing, and rows still carry it. It is not a language: it is the sentinel
  // that made every ignorant row match every other ignorant row.
  if (subtag === "unknown") return null;
  return /^[a-z]{2,8}$/.test(subtag) ? subtag : null;
}

/**
 * The text without C0 control characters and DEL (U+0000 to U+001F, U+007F).
 * Postgres refuses NUL in `text` (22P05), so a body carrying one turned an
 * ordinary write into a 500; the others are never part of a user agent or a
 * zone, and a log line is better without them.
 */
export function withoutControlCharacters(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, "");
}

/**
 * BR-USUARIO-032, edge case: a UTM value that contains `@`, or ten or more
 * ASCII digits in a row, is a person's e-mail or phone and not a campaign.
 * Same test as `partner.normalize_utm` in the database, also run after the
 * control characters are removed. The database records such a value as NULL;
 * the store links leave it out (`originReferrerPairs`, `campaignToken`), so it
 * reaches neither Google nor Apple.
 */
export function hasPersonalDataShape(value: string): boolean {
  return /@|[0-9]{10}/.test(withoutControlCharacters(value));
}

/**
 * An IANA zone, or NULL. `Etc/Unknown` is what `Intl` answers when the host
 * has no zone, and storing it made 33% of the rows match each other by
 * agreeing on their own ignorance.
 */
export function normalizeTimezone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = withoutControlCharacters(value).trim();
  if (!trimmed || trimmed.toLowerCase() === "etc/unknown") return null;
  return trimmed.slice(0, 50);
}
