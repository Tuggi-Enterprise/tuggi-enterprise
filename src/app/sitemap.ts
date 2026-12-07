import { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import type { StaticAppPathname } from "@/i18n/pathnames";
import {
  buildUrl,
  buildLeafUrl,
  buildSitemapAlternates,
  buildSitemapAlternatesFor,
  buildSitemapAlternatesForLeaf,
} from "@/lib/seo";
import { UPDATES_SECTION, getUpdateArticles, slugsByLocale } from "@/lib/updates";
import { listApprovedPartners } from "@/lib/partner";
import { CREATORS_PAGE_PUBLISHED } from "@/lib/creators-page";
import {
  getAllRoutes,
  getCountriesForLocale,
  getGeneratedAt,
  getRoutesByCountry,
  getRoutesByState,
  routeSlugsByLocale,
} from "@/lib/routes";

/**
 * XML Sitemap
 *
 * URL strategy mirrors the canonical rules in src/lib/seo.ts (localePrefix="always"):
 *   - every locale is prefixed, incl. the default → https://www.tuggi.app/en/drive
 *   - other locales                               → https://www.tuggi.app/es/drive
 *
 * Each entry includes <xhtml:link rel="alternate" hreflang="..."> for all
 * 4 locales + x-default, so Google can map translations from any entry.
 *
 * Exception: partner pages (/@<name>, and the printed /d/<slug>) are
 * intentionally locale-agnostic (resolved via a middleware rewrite), so they
 * get a single clean URL: the canonical `/@` one (BR-B2B-037 item 1).
 */

/**
 * The static pages that are indexed, as **internal** pathnames.
 *
 * The list stays explicit because which pages we ask Google to index is an
 * editorial decision, not a consequence of a route existing — the reserved
 * segment routes have their word decided and no page, and the trust-center
 * pages we deliberately do not all list. What is no longer written twice is
 * the URL: `buildUrl` and `buildSitemapAlternates` resolve the slug per locale
 * from src/i18n/pathnames.ts, so a translated slug reaches the sitemap without
 * anybody retyping it. The type makes a route that left the map a compile
 * error, and tests/e2e/routing.spec.ts asserts none of these 404.
 *
 * `/partners` left with #990: its URLs answer 301 to the Locais portal, and a
 * sitemap that lists a redirect asks Google to index a page that is not there.
 * Technology, Destinations and Fleets left the same way with #1470.
 */
const routes: StaticAppPathname[] = [
  "/",
  "/drive",
  "/purpose",
  "/contact",
  "/trust-center/accessibility",
  // The editorial section. It is deliberately out of the main menu
  // (DS-LAYOUT-011), so the sitemap and /llms.txt are two of its four doors —
  // leaving it out is how a published section stays unfound.
  "/updates",
  // Listed only once the page is public (src/lib/creators-page.ts, #1477).
  ...(CREATORS_PAGE_PUBLISHED ? (["/creators"] as const) : []),
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [];

  for (const route of routes) {
    const alternates = { languages: buildSitemapAlternates(route) };

    for (const locale of routing.locales) {
      entries.push({
        url: buildUrl(locale, route),
        lastModified: new Date(),
        changeFrequency: "weekly",
        priority: route === "/" ? 1 : 0.8,
        alternates,
      });
    }
  }

  // ── Editorial articles ────────────────────────────────────────────────────
  // One entry per (article × locale the article exists in), and the hreflang
  // set comes from the registry, never from `buildSitemapAlternates`: the leaf
  // is translated and the route map only knows the section, so a path built as
  // `updates/<slug>` would list one language's leaf under all four prefixes
  // (DS-COMPONENTE-057). A locale with no translation is simply absent — an
  // alternate pointing at a piece that is not there is the same loss.
  for (const article of getUpdateArticles()) {
    const leaves = slugsByLocale(article.id);
    const alternates = { languages: buildSitemapAlternatesForLeaf(UPDATES_SECTION, leaves) };
    for (const [locale, leaf] of Object.entries(leaves)) {
      entries.push({
        url: buildLeafUrl(locale, UPDATES_SECTION, leaf),
        lastModified: new Date(`${article.publishedAt}T00:00:00Z`),
        changeFrequency: "yearly",
        priority: 0.6,
        alternates,
      });
    }
  }

  // ── Self-guided audio tour pages (from the static snapshot, no DB) ─────────
  const snapshotDate = (() => {
    const d = new Date(getGeneratedAt());
    return isNaN(d.getTime()) ? new Date() : d;
  })();

  // Global hub — emitted only for locales that actually have routes; hreflang
  // limited to those locales (so we never point to an empty/noindex hub).
  const hubLocales = routing.locales.filter(
    (loc) => getCountriesForLocale(loc).length > 0
  );
  const hubAlternates = { languages: buildSitemapAlternatesFor("tours", hubLocales) };
  for (const locale of hubLocales) {
    entries.push({
      url: buildUrl(locale, "tours"),
      lastModified: snapshotDate,
      changeFrequency: "weekly",
      priority: 0.7,
      alternates: hubAlternates,
    });
  }

  // Country hubs — one per (country × locale-with-routes), hreflang limited.
  const countrySlugs = new Set(getAllRoutes().map((r) => r.countrySlug));
  for (const countrySlug of countrySlugs) {
    const localesForCountry = routing.locales.filter(
      (loc) => getRoutesByCountry(countrySlug, loc).length > 0
    );
    const alternates = {
      languages: buildSitemapAlternatesFor(`tours/${countrySlug}`, localesForCountry),
    };
    for (const locale of localesForCountry) {
      entries.push({
        url: buildUrl(locale, `tours/${countrySlug}`),
        lastModified: snapshotDate,
        changeFrequency: "weekly",
        priority: 0.7,
        alternates,
      });
    }
  }

  // State hubs — /tours/<country>/state/<state>, only where the data has a state
  // layer at all. A hub holding one route is noindex on the page itself, so it
  // stays out of here too.
  const stateKeys = new Set(
    getAllRoutes()
      .filter((r) => r.stateSlug)
      .map((r) => `${r.countrySlug}|${r.stateSlug}`)
  );
  for (const key of stateKeys) {
    const [countrySlug, stateSlug] = key.split("|");
    const localesForState = routing.locales.filter(
      (loc) => getRoutesByState(countrySlug, stateSlug, loc).length > 1
    );
    if (!localesForState.length) continue;
    const pagePath = `tours/${countrySlug}/state/${stateSlug}`;
    const alternates = { languages: buildSitemapAlternatesFor(pagePath, localesForState) };
    for (const locale of localesForState) {
      entries.push({
        url: buildUrl(locale, pagePath),
        lastModified: snapshotDate,
        changeFrequency: "weekly",
        priority: 0.7,
        alternates,
      });
    }
  }

  // Route detail pages — one per (route × eligible locale), hreflang limited to
  // the route's available locales, each with the slug of its own locale (#1472).
  for (const route of getAllRoutes()) {
    const section = `tours/${route.countrySlug}`;
    const slugs = routeSlugsByLocale(route);
    const alternates = { languages: buildSitemapAlternatesForLeaf(section, slugs) };
    const routeDate = route.updatedAt ? new Date(route.updatedAt) : snapshotDate;
    const lastModified = isNaN(routeDate.getTime()) ? snapshotDate : routeDate;
    for (const locale of route.locales) {
      entries.push({
        url: buildLeafUrl(locale, section, slugs[locale]),
        lastModified,
        changeFrequency: "monthly",
        priority: 0.8,
        alternates,
      });
    }
  }

  // Partner download pages: one clean, locale-agnostic URL per approved partner.
  // The list itself is `listApprovedPartners()` (src/lib/partner.ts) — the same
  // one `/d/[slug]/opengraph-image` pre-renders its share cards from, so a URL
  // submitted here always has a card built for it. It answers `[]` rather than
  // throwing when the DB is unreachable: a hiccup costs this section, never the
  // build.
  for (const partner of await listApprovedPartners()) {
    entries.push({
      // Clean, locale-agnostic URL: the canonical `/@` address both doors of
      // the page declare (BR-B2B-037 item 1) — NOT buildUrl(), which would
      // prefix it with a locale.
      url: `https://www.tuggi.app/@${partner.slug}`,
      lastModified: partner.updatedAt ? new Date(partner.updatedAt) : new Date(),
      changeFrequency: "monthly",
      priority: 0.6,
    });
  }

  return entries;
}
