/**
 * The route map — single source of truth for every public URL of the site.
 *
 * Decision (operator, 2026-08-06): a new or rewritten route has a **slug
 * translated per locale**, declared here. Legacy routes migrate as each one is
 * rewritten; there is no single migration. Everything that needs to know a URL
 * — the next-intl middleware, every internal `<Link>`, hreflang, the sitemap
 * and the 301s in next.config.ts — reads this map. Nobody writes a URL twice
 * (CLAUDE.md §6, SSOT).
 *
 * Three rules the entries follow:
 *
 *  - **Segment entries are derived from `SEGMENTS`, never typed here.** Adding
 *    a segment is one object in the registry, not a line in this file
 *    (DS-COMPONENTE-005). Only *published* segments enter the map: a reserved
 *    route has its word decided and no URL (spec §1.2).
 *  - **`/download`, `/d/[slug]`, `/c/[code]` and `/at/[name]` (the page of
 *    `/@nome`) never translate**, and this is not a
 *    preference: `middleware.ts` rewrites them *before* next-intl,
 *    deliberately without a locale prefix, because the URL is printed on QR
 *    codes and lives in partner links. Translating the slug breaks physical
 *    material already handed out and drops commission attribution in silence
 *    (DS-COPY-006, edge case 1).
 *  - **A route with no page still 404s.** Declaring a word here does not
 *    publish anything. tests/e2e/routing.spec.ts asserts exactly that. The one
 *    exception is a route whose page left for another product: it stays in the
 *    map so its old URLs can answer 301 (`EXTERNAL_ROUTES` below).
 *
 * Not translated yet, by cost and not by preference (spec §8.3 and §8.4):
 * `/tours` and its country and state segments (the route leaf is translated
 * since #1472, from the snapshot: `routeSlug` and `tourRedirects` in
 * src/lib/routes.ts), `/drive`, `/purpose`, `/contact`,
 * `/coverage`, `/trust-center/*` and `/unsubscribe`.
 * The words for `/tours` are already decided in spec §8.4 so that card costs
 * zero decisions.
 */
import { DEFAULT_LOCALE, LOCALES, type SiteLocale } from "./locales";
import { SEGMENTS, segmentPathname } from "../lib/segments";
import { PARTNER_PORTAL_URL } from "../lib/partner-portal";

/** An entry is either one slug for every locale, or a slug per locale. */
type PathnameEntry = string | Record<SiteLocale, string>;

/**
 * Routes whose public slug is the same in every locale.
 * Listed as data so the map below stays one object literal.
 */
const SHARED_SLUG_ROUTES = [
  "/",
  "/download",
  "/d/[slug]",
  "/at/[name]",
  "/c/[code]",
  // The route link and the legacy app link (#946): rewritten by middleware.ts
  // before next-intl, like `/d/[slug]`, and printed on QR material, so never translated.
  "/r/[slug]",
  "/route/[id]",
  // The tips package link (#1615): same handling, shared by a creator in a post.
  "/t/[slug]",
  // The share link of a card (#1572): same handling as the route link.
  "/poi/[id]",
  "/place/[id]",
  "/event/[id]",
  "/drive",
  "/purpose",
  "/contact",
  "/coverage",
  "/unsubscribe",
  "/tours",
  "/tours/[country]",
  "/tours/[country]/[slug]",
  "/tours/[country]/state/[state]",
  "/trust-center/terms-of-use",
  "/trust-center/privacy-policy",
  "/trust-center/accessibility",
  "/trust-center/data-deletion",
  "/trust-center/security-sla",
  "/trust-center/third-party-licenses",
] as const;

const sharedSlugPathnames = Object.fromEntries(
  SHARED_SLUG_ROUTES.map((route) => [route, route])
) as Record<(typeof SHARED_SLUG_ROUTES)[number], string>;

/** Routes whose slug is translated. Words from spec §8.3. */
const TRANSLATED_ROUTES = {
  // No page since #990: the four slugs stay because the old URLs answer 301 to the Locais
  // portal (`EXTERNAL_ROUTES`).
  "/partners": {
    pt: "/parcerias",
    en: "/partners",
    es: "/alianzas",
    it: "/partner",
  },
  // The creators program (#1477, spec-site-home-e-criadores-2026-12 §5).
  // `it` keeps the English word: it is the one Italian creators use.
  "/creators": {
    pt: "/criadores",
    en: "/creators",
    es: "/creadores",
    it: "/creator",
  },
  /**
   * The editorial section — news and release notes (spec §1.1).
   *
   * `news` was rejected in `en`: "newsroom" is press office, and the search
   * intent we want is "Tuggi app what's new". `novità` was rejected in `it`
   * for its accent — the URL becomes `novit%C3%A0`, which breaks when pasted
   * into WhatsApp and vanishes from a store screenshot. `blog` was rejected in
   * all four: it promises cadence and opinion, and this is a product record.
   */
  "/updates": {
    pt: "/novidades",
    en: "/updates",
    es: "/novedades",
    it: "/aggiornamenti",
  },
} as const satisfies Record<string, Record<SiteLocale, string>>;

/**
 * The editorial article (spec §1.2) — one dynamic key, composed.
 *
 * The word of the section is NOT retyped here: the entry is built from
 * `TRANSLATED_ROUTES["/updates"]`. Renaming the section moves every article
 * with it, and nobody writes `novidades` twice.
 *
 * The `[slug]` is the *public* leaf, and next-intl passes it through
 * untranslated: `/pt/novidades/passes-por-hora` rewrites to the internal
 * `/updates/passes-por-hora`, so the page receives the Portuguese slug and
 * resolves the article from the registry in `src/lib/updates.ts`. That is why
 * hreflang for an article may NOT be built from this map — `localizedPathname`
 * translates the ancestor and carries the leaf through unchanged, which would
 * publish `/pt/novidades/hour-passes`. See DS-COMPONENTE-057 and
 * `buildAlternatesForLeaf` in src/lib/seo.ts.
 */
const updateArticlePathnames = {
  "/updates/[slug]": Object.fromEntries(
    LOCALES.map((locale) => [locale, `${TRANSLATED_ROUTES["/updates"][locale]}/[slug]`])
  ) as Record<SiteLocale, string>,
};

/**
 * Segment routes, derived — never written by hand.
 *
 * A published segment's internal pathname (`/partners/car-rental`) matches the
 * dynamic file `src/app/[locale]/partners/[segment]/page.tsx`: next-intl
 * rewrites the localized pathname to the internal one and the App Router
 * resolves `[segment]` from it. That is why five segments with translated
 * slugs in four languages cost one page file, not five.
 */
export function buildSegmentPathnames(
  segments: readonly (typeof SEGMENTS)[number][]
): Record<string, Record<SiteLocale, string>> {
  return Object.fromEntries(
    segments
      .filter((segment) => segment.published)
      .map((segment) => [
        segmentPathname(segment.key),
        Object.fromEntries(
          LOCALES.map((locale) => [locale, `/${segment.slugs[locale]}`])
        ) as Record<SiteLocale, string>,
      ])
  );
}

export const pathnames = {
  ...sharedSlugPathnames,
  ...TRANSLATED_ROUTES,
  ...updateArticlePathnames,
  ...buildSegmentPathnames(SEGMENTS),
} satisfies Record<string, PathnameEntry>;

/** Every internal pathname the site declares. */
export type AppPathname = keyof typeof pathnames;

/**
 * The internal pathnames without a dynamic segment — the ones a `<Link>` can
 * take as a bare string, and the ones the sitemap lists.
 */
export type StaticAppPathname = Exclude<AppPathname, `${string}[${string}`>;

/** Normalizes "", "/", "drive" and "/drive/" to a single internal form. */
function normalizeInternal(pathname: string): string {
  const trimmed = pathname.replace(/^\/+/, "").replace(/\/+$/, "");
  return trimmed ? `/${trimmed}` : "/";
}

function localizeEntry(entry: PathnameEntry, locale: string): string {
  if (typeof entry === "string") return entry;
  return (entry as Record<string, string>)[locale] ?? entry.en;
}

/**
 * Declared prefixes, longest first — used to localize a path whose *ancestor*
 * is translated but whose leaf is dynamic (a tour detail page, say). "/" is out
 * because it prefixes everything.
 */
const PREFIX_KEYS = (Object.keys(pathnames) as AppPathname[])
  .filter((key) => key !== "/" && !key.includes("["))
  .sort((a, b) => b.length - a.length);

/**
 * The public pathname of an internal pathname, for one locale.
 *
 * Falls back to the input when the route is not declared, which keeps every
 * caller that passes a built-at-runtime path (`/tours/portugal/<slug>`)
 * correct — those live under a route whose slug is not translated.
 *
 * @example
 *   localizedPathname("pt", "updates")              // "/novidades"
 *   localizedPathname("pt", "/updates/[slug]")      // "/novidades/[slug]"
 *   localizedPathname("pt", "tours/portugal/x")     // "/tours/portugal/x"
 */
export function localizedPathname(locale: string, internalPathname: string): string {
  const path = normalizeInternal(internalPathname);

  const exact = (pathnames as Record<string, PathnameEntry>)[path];
  if (exact !== undefined) return localizeEntry(exact, locale);

  for (const key of PREFIX_KEYS) {
    if (path.startsWith(`${key}/`)) {
      const head = localizeEntry((pathnames as Record<string, PathnameEntry>)[key], locale);
      return `${head}${path.slice(key.length)}`;
    }
  }

  return path;
}

/**
 * The URL of an internal pathname in one locale, prefix included. The home is
 * `/pt`, never `/pt/`: the trailing slash would cost a second redirect.
 */
export function localePath(locale: string, internalPathname: string): string {
  const localized = localizedPathname(locale, internalPathname);
  return localized === "/" ? `/${locale}` : `/${locale}${localized}`;
}

/**
 * Routes that moved or left, and are answered with a permanent redirect.
 *
 * `from` holds every public slug that was ever indexed for the old page: one
 * string when it was the same in the four locales, or one slug per locale.
 * `to` is the internal pathname it now lives at; the destination per locale is
 * derived from the map, so nobody writes a slug twice. next.config.ts turns
 * `movedRedirects()` into `redirects()`; tests/e2e/routing.spec.ts asserts the
 * 301s.
 *
 * Technology, Destinations and Fleets left the site (operator, 2026-12-07,
 * #1470): they sold infrastructure the Tuggi does not use. Their words left the
 * route map and live only here now, and every old URL lands on the home of its
 * locale. `/technology` and `/destinations` are listed twice on purpose: the
 * translated slugs, and the internal one that answered under every locale
 * prefix (and was indexed before the translation). `/enterprise/city-os` is
 * the address Destinations had before it.
 */
export const MOVED_ROUTES = [
  { from: { pt: "/tecnologia", en: "/technology", es: "/tecnologia", it: "/tecnologia" }, to: "/" },
  { from: "/technology", to: "/" },
  { from: { pt: "/destinos", en: "/destinations", es: "/destinos", it: "/destinazioni" }, to: "/" },
  { from: "/destinations", to: "/" },
  { from: "/enterprise/city-os", to: "/" },
  { from: "/enterprise/fleets", to: "/" },
] as const satisfies readonly { from: PathnameEntry; to: StaticAppPathname }[];

/**
 * The 301s of `MOVED_ROUTES`, one per source URL. Each locale-prefixed slug goes
 * to the destination in that locale. The un-prefixed slug exists so an old bare
 * link resolves in one hop instead of taking the middleware's locale redirect
 * first, and it lands in the default locale. A source that is already its own
 * destination gets no rule.
 */
export function movedRedirects(): { source: string; destination: string }[] {
  const rules = new Map<string, string>();
  for (const { from, to } of MOVED_ROUTES) {
    for (const locale of LOCALES) {
      const slug = localizeEntry(from, locale);
      rules.set(`/${locale}${slug}`, localePath(locale, to));
      if (!rules.has(slug)) rules.set(slug, localePath(DEFAULT_LOCALE, to));
    }
  }
  return [...rules]
    .filter(([source, destination]) => source !== destination)
    .map(([source, destination]) => ({ source, destination }));
}

/**
 * Routes whose page left the site for another product, answered with a permanent redirect to it.
 *
 * `/partners` is the Locais portal since #990: the portal is where an establishment registers
 * and pays (BR-B2B-043), and the site's own partnership page was a detour before it. The whole
 * subtree moves with it: the proposal (`/pt/parcerias/proposta`) left the site in #990 and
 * #966. next.config.ts turns this into `redirects()` for the four public slugs, their
 * un-prefixed forms and everything under them, and tests/e2e/partners-portal.spec.ts asserts
 * the 301s.
 */
export const EXTERNAL_ROUTES = [
  { from: "/partners", to: PARTNER_PORTAL_URL },
] as const satisfies readonly { from: StaticAppPathname; to: `https://${string}` }[];
