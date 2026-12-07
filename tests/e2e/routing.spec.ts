import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import {
  EXTERNAL_ROUTES,
  buildSegmentPathnames,
  localizedPathname,
  movedRedirects,
  pathnames,
} from "../../src/i18n/pathnames";
import { LOCALES, DEFAULT_LOCALE, type SiteLocale } from "../../src/i18n/locales";
import {
  PUBLISHABLE_MODELS,
  SEGMENTS,
  segmentPathname,
  type Segment,
} from "../../src/lib/segments";
import { NAV_ITEMS, VISIBLE_NAV_ITEMS, isExternalHref, type NavItem } from "../../src/lib/nav";
import { PARTNER_PORTAL_URL } from "../../src/lib/partner-portal";
import { CREATORS_PAGE_PUBLISHED } from "../../src/lib/creators-page";
import { getAllRoutes, routePath, tourRedirects } from "../../src/lib/routes";

/**
 * DS-COPY-006 — "the slug is text shown to the user: translated, unaccented,
 *                and it does not change once indexed".
 * DS-COMPONENTE-005 — "a surface that repeats per variant is a template plus a
 *                      registry; a new variant costs content, not code".
 * BR-IDIOMA-001 item 3 — four interface locales.
 *
 * The route map in src/i18n/pathnames.ts is the single source of route truth.
 * This spec is what makes that claim true rather than stated: it walks the map
 * itself, so nothing here is a hand-written list that can fall out of date
 * with the map it is supposed to guard.
 *
 * The failure this exists to prevent is not cosmetic. Before the map, seo.ts
 * built all four hreflang URLs out of one string; the first route with a
 * translated slug would have made the four language versions of a page point
 * at each other with URLs that 404 — the classic way to lose all four at once.
 */

const REPO_ROOT = path.resolve(__dirname, "../..");
const APP_DIR = path.join(REPO_ROOT, "src/app/[locale]");
const MESSAGES_DIR = path.join(REPO_ROOT, "src/messages");

/** Internal pathnames with no dynamic segment — the ones a URL can be built for. */
const STATIC_ROUTES = Object.keys(pathnames).filter((route) => !route.includes("["));

/** Whether a page file exists for an internal pathname. Derived, never listed. */
function hasPage(internalRoute: string): boolean {
  const dir = internalRoute === "/" ? APP_DIR : path.join(APP_DIR, internalRoute);
  return fs.existsSync(path.join(dir, "page.tsx"));
}

const ROUTABLE = STATIC_ROUTES.filter((route) => hasPage(route));

function url(locale: string, internalRoute: string): string {
  const slug = localizedPathname(locale, internalRoute);
  return slug === "/" ? `/${locale}` : `/${locale}${slug}`;
}

/** The href a menu item renders: another product's URL as is, a page of the site per locale. */
function menuHref(locale: string, item: NavItem): string {
  return isExternalHref(item.href) ? item.href : url(locale, item.href);
}

/**
 * Declared, but with no page: the word is decided and the URL does not exist.
 *
 * Two kinds, and the same rule answers for both. A route that sits in the map
 * with no page file, and
 * a **reserved** segment (spec §1.2), whose four slugs are decided in
 * `SEGMENTS` and which deliberately never enters the map. So `pathnames` alone
 * cannot be where this list looks: it would have gone empty the day the hub
 * landed, and the assertion below would have started passing over nothing.
 *
 * The reserved URL is built from the registry rather than from
 * `localizedPathname`, which would resolve it through the `/partners` prefix
 * and hand back `/pt/parcerias/restaurants` — an address nobody declared, so a
 * 404 for the wrong reason.
 */
/**
 * Routes whose page left for another product answer 301 there, not 404 — that
 * is asserted in tests/e2e/partners-portal.spec.ts, so they are out of here.
 * The whole subtree left with them (operator, 2026-10-21, #990), so a reserved
 * segment under `/parcerias/` answers 301 too.
 */
const LEFT_THE_SITE: string[] = EXTERNAL_ROUTES.map(({ from }) => from);
const LEFT_PREFIXES: string[] = EXTERNAL_ROUTES.flatMap(({ from }) =>
  LOCALES.map((locale) => `/${locale}${localizedPathname(locale, from)}/`)
);

function underLeftSubtree(publicUrl: string): boolean {
  return LEFT_PREFIXES.some((prefix) => publicUrl.startsWith(prefix));
}

const DECLARED_WITHOUT_PAGE: { route: string; urlFor: (locale: SiteLocale) => string }[] = [
  ...STATIC_ROUTES.filter((route) => !hasPage(route) && !LEFT_THE_SITE.includes(route)).map(
    (route) => ({
      route,
      urlFor: (locale: SiteLocale) => url(locale, route),
    })
  ),
  ...SEGMENTS.filter(
    (segment) =>
      !segment.published &&
      !LOCALES.some((locale) => underLeftSubtree(`/${locale}/${segment.slugs[locale]}`))
  ).map((segment) => ({
    route: segmentPathname(segment.key),
    urlFor: (locale: SiteLocale) => `/${locale}/${segment.slugs[locale]}`,
  })),
];

test.describe("route map", () => {
  test("the map covers every page under src/app/[locale]", () => {
    // A page that exists and is not declared is a route nobody can link to
    // with a typed <Link>, and one that seo.ts cannot translate.
    const declared = new Set(Object.keys(pathnames));
    const missing: string[] = [];

    const walk = (dir: string, prefix: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        // The catch-all only exists to answer 404.
        if (entry.name === "[...rest]") continue;
        const internal = `${prefix}/${entry.name}`;
        if (fs.existsSync(path.join(dir, entry.name, "page.tsx")) && !declared.has(internal)) {
          missing.push(internal);
        }
        walk(path.join(dir, entry.name), internal);
      }
    };
    walk(APP_DIR, "");

    expect(missing, `routes with a page but no entry in the map: ${missing.join(", ")}`)
      .toEqual([]);
  });

  test("DS-COPY-006: no slug carries an accent, an upper case letter or a space", () => {
    for (const route of STATIC_ROUTES) {
      for (const locale of LOCALES) {
        const slug = localizedPathname(locale, route);
        expect(slug, `${route} in ${locale}`).toMatch(/^\/[a-z0-9\-/]*$/);
      }
    }
  });

  test("BR-IDIOMA-001: hreflang is reciprocal across the four locales, and no alternate 404s", async ({
    request,
  }) => {
    // Read from the served HTML rather than a rendered page: the <link> tags
    // are in the document Next serves, and 17 routes × 4 locales through a
    // browser is minutes of nothing.
    const seen = new Map<string, number>();

    for (const route of ROUTABLE) {
      for (const locale of LOCALES) {
        const target = url(locale, route);
        const response = await request.get(target, { maxRedirects: 0 });
        expect(response.status(), `${target} (internal ${route})`).toBe(200);

        const html = await response.text();
        const alternates = Object.fromEntries(
          [...html.matchAll(/<link rel="alternate" hrefLang="([^"]+)" href="([^"]+)"/g)].map(
            (match) => [match[1], new URL(match[2]).pathname]
          )
        );

        const expected: Record<string, string> = {};
        for (const other of LOCALES) expected[other] = url(other, route);
        expected["x-default"] = url(DEFAULT_LOCALE, route);

        expect(alternates, `hreflang on ${target}`).toEqual(expected);

        // Reciprocity is worth nothing if the addresses do not resolve.
        for (const href of Object.values(alternates)) {
          if (seen.has(href)) continue;
          const alternate = await request.get(href, { maxRedirects: 0 });
          seen.set(href, alternate.status());
          expect(alternate.status(), `alternate ${href}, reached from ${target}`).toBe(200);
        }
      }
    }
  });

  test("a declared route with no page answers 404, and does not redirect", async ({ request }) => {
    // A redirect here would hide the fact that the page does not exist — and
    // would turn a typo into a silent success for whoever is testing.
    // Skipped, visibly, rather than passing over nothing: the reserved segments
    // were the only case, and they sit under `/parcerias/`, which left for the
    // Locais portal with its whole subtree (#990).
    test.skip(
      DECLARED_WITHOUT_PAGE.length === 0,
      "no declared route is without a page today; the reserved segments left with /partners (#990)"
    );
    for (const { route, urlFor } of DECLARED_WITHOUT_PAGE) {
      for (const locale of LOCALES) {
        const target = urlFor(locale);
        const response = await request.get(target, { maxRedirects: 0 });
        expect(response.status(), `${target} (internal ${route})`).toBe(404);
      }
    }
  });
});

test.describe("segment registry", () => {
  test("DS-COMPONENTE-005: the pathnames map is derived from the registry", () => {
    // The proof is mechanical: feed the derivation a registry it has never
    // seen and it produces four URLs. Nothing in src/app or src/components has
    // to change for that — which is the literal ready criterion of the rule.
    // (The key reuses a real one because SegmentKey is closed; what is under
    // test is the derivation, not the registry's own contents.)
    const invented: Segment = {
      key: "lodging",
      slugs: { pt: "parcerias/teste", en: "partners/test", es: "alianzas/prueba", it: "partner/prova" },
      icon: "Car",
      published: true,
      audioSamples: ["sample"],
      order: 99,
    };

    const derived = buildSegmentPathnames([invented]);
    expect(derived).toEqual({
      "/partners/lodging": {
        pt: "/parcerias/teste",
        en: "/partners/test",
        es: "/alianzas/prueba",
        it: "/partner/prova",
      },
    });
  });

  test("DS-COMPONENTE-005: no segment slug or key is written under src/app or src/components", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.tsx?$/.test(entry.name)) files.push(full);
      }
    };
    walk(path.join(REPO_ROOT, "src/app"));
    walk(path.join(REPO_ROOT, "src/components"));

    const words = SEGMENTS.flatMap((segment) => Object.values(segment.slugs));
    for (const file of files) {
      const text = fs.readFileSync(file, "utf8");
      for (const word of words) {
        expect(text, `${path.relative(REPO_ROOT, file)} names the segment slug "${word}"`)
          .not.toContain(word);
      }
    }
  });

  test("BR-IDIOMA-001: every segment declares four slugs, and no two share one", () => {
    for (const locale of LOCALES) {
      const seen = new Map<string, string>();
      for (const segment of SEGMENTS) {
        const slug = segment.slugs[locale as SiteLocale];
        expect(slug, `${segment.key} has no ${locale} slug`).toBeTruthy();
        expect(slug, `${segment.key}/${locale}`).toMatch(/^[a-z0-9-]+\/[a-z0-9-]+$/);
        expect(seen.has(slug), `${slug} belongs to both ${seen.get(slug)} and ${segment.key}`)
          .toBe(false);
        seen.set(slug, segment.key);
      }
    }
  });

  test("BR-B2B-009: a segment can only state a publishable commercial model", () => {
    for (const segment of SEGMENTS) {
      for (const model of segment.businessModels ?? []) {
        expect(PUBLISHABLE_MODELS as readonly string[]).toContain(model);
      }
    }
  });

  test("restaurants is a reserved route: declared, unpublished, absent from the map", async ({
    request,
  }) => {
    const restaurants = SEGMENTS.find((segment) => segment.key === "restaurants");
    expect(restaurants).toBeDefined();
    expect(restaurants!.published, "restaurants is reserved, not published").toBe(false);
    expect(Object.keys(pathnames)).not.toContain("/partners/restaurants");

    // No page exists, in any locale. The hub it would live under left for the
    // Locais portal with its whole subtree (#990), so the URL answers 301 there.
    for (const locale of LOCALES) {
      const target = `/${locale}/${restaurants!.slugs[locale]}`;
      expect(underLeftSubtree(target), target).toBe(true);
      const response = await request.get(target, { maxRedirects: 0 });
      expect(response.status(), target).toBe(301);
      expect(new URL(response.headers()["location"]).href, target).toBe(
        new URL(PARTNER_PORTAL_URL).href
      );
    }
  });

  test("no reserved segment slug reaches the sitemap", async ({ request }) => {
    const xml = await (await request.get("/sitemap.xml")).text();
    for (const segment of SEGMENTS) {
      if (segment.published) continue;
      for (const slug of Object.values(segment.slugs)) {
        expect(xml, `sitemap lists the reserved route ${slug}`).not.toContain(slug);
      }
    }
  });

  test("every static URL in the sitemap answers 200", async ({ request }) => {
    const xml = await (await request.get("/sitemap.xml")).text();
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    // The tour subtree is 200+ URLs generated from the snapshot and is covered
    // by its own pages; what this asserts is that the static list the sitemap
    // declares by hand did not go stale when a slug moved.
    const staticLocs = locs.filter((loc) => !loc.includes("/tours") && !loc.includes("/d/"));
    expect(staticLocs.length).toBeGreaterThan(0);
    for (const loc of staticLocs) {
      const response = await request.get(new URL(loc).pathname, { maxRedirects: 0 });
      expect(response.status(), loc).toBe(200);
    }
  });
});

test.describe("moved routes", () => {
  test("every moved route answers 301 — not 302, not 307 — at the right URL", async ({
    request,
  }) => {
    for (const { source, destination } of movedRedirects()) {
      const response = await request.get(source, { maxRedirects: 0 });
      expect(response.status(), `${source} should be a permanent redirect`).toBe(301);
      expect(new URL(response.headers()["location"], "http://x").pathname, source)
        .toBe(destination);

      const landed = await request.get(destination, { maxRedirects: 0 });
      expect(landed.status(), `${source} lands on ${destination}`).toBe(200);
    }
  });

  /**
   * #1470 — Technology, Destinations and Fleets left the site (operator,
   * 2026-12-07): they sold infrastructure the Tuggi does not use. Every public
   * slug they ever had answers 301 to the home of its locale, in one hop, and
   * the bare form lands on the default locale.
   *
   * Written out by hand on purpose: the test above walks `MOVED_ROUTES`, so it
   * cannot notice an entry that was deleted from it. This table is the list of
   * addresses that are indexed or printed somewhere today.
   */
  const RETIRED: Record<string, string> = {
    "/pt/tecnologia": "/pt",
    "/pt/technology": "/pt",
    "/pt/destinos": "/pt",
    "/pt/destinations": "/pt",
    "/pt/enterprise/fleets": "/pt",
    "/pt/enterprise/city-os": "/pt",
    "/en/technology": "/en",
    "/en/destinations": "/en",
    "/en/enterprise/fleets": "/en",
    "/en/enterprise/city-os": "/en",
    "/es/tecnologia": "/es",
    "/es/technology": "/es",
    "/es/destinos": "/es",
    "/es/destinations": "/es",
    "/es/enterprise/fleets": "/es",
    "/es/enterprise/city-os": "/es",
    "/it/tecnologia": "/it",
    "/it/technology": "/it",
    "/it/destinazioni": "/it",
    "/it/destinations": "/it",
    "/it/enterprise/fleets": "/it",
    "/it/enterprise/city-os": "/it",
    "/technology": "/en",
    "/tecnologia": "/en",
    "/destinations": "/en",
    "/destinos": "/en",
    "/destinazioni": "/en",
    "/enterprise/fleets": "/en",
    "/enterprise/city-os": "/en",
  };

  test("#1470: every old URL of Technology, Destinations and Fleets answers 301 to the home", async ({
    request,
  }) => {
    for (const [source, home] of Object.entries(RETIRED)) {
      const response = await request.get(source, { maxRedirects: 0 });
      expect(response.status(), `${source} should be a permanent redirect`).toBe(301);
      expect(new URL(response.headers()["location"], "http://x").pathname, source).toBe(home);
    }
  });

  test("#1470: the retired pages left the route map and the sitemap", async ({ request }) => {
    for (const route of ["/technology", "/destinations", "/enterprise/fleets"]) {
      expect(Object.keys(pathnames), route).not.toContain(route);
      expect(hasPage(route), `${route} still has a page file`).toBe(false);
    }
    const xml = await (await request.get("/sitemap.xml")).text();
    for (const slug of ["/tecnologia", "/technology", "/destinos", "/destinations", "/destinazioni", "/fleets"]) {
      expect(xml, `sitemap lists ${slug}`).not.toContain(slug);
    }
  });
});

test.describe("URLs that live outside the site", () => {
  // DS-COPY-006, edge case 1: these are printed on QR codes and sit inside
  // partner links. A locale prefix or a translated slug breaks physical
  // material already handed out and drops commission attribution in silence —
  // with no error anywhere.
  test("/download answers without a locale prefix and without redirecting", async ({ request }) => {
    const response = await request.get("/download", { maxRedirects: 0 });
    expect(response.status()).toBe(200);
  });

  test("/d/<slug> answers without a locale prefix and without redirecting", async ({ request }) => {
    const response = await request.get("/d/e2e-com-logo", { maxRedirects: 0 });
    expect(response.status()).toBe(200);
  });

  test("the tour subtree kept its slug in every locale", async ({ request }) => {
    // Coupling with the CMS, documented in docs/contracts/cms-para-site.md:
    // the route slug comes from the CMS snapshot, and only the menu label for
    // this destination changed.
    for (const locale of LOCALES) {
      for (const route of ["/tours", "/tours/brazil"]) {
        const response = await request.get(`/${locale}${route}`, { maxRedirects: 0 });
        expect(response.status(), `/${locale}${route}`).toBe(200);
      }
    }
  });
});

/**
 * #1472 — the route page carries the slug of its locale.
 *
 * The slug comes from the route's name in that locale (`routeSlug`), and the
 * Portuguese slug under /en, /es and /it answers 301 to it. So does every slug
 * a rename left behind: the curators shortened names, and the long slugs still
 * indexed (`eletrico-28-pelos-morros-de-lisboa`) answered 404.
 *
 * The tables are written by hand on purpose, like `RETIRED` above: the walk over
 * `tourRedirects()` cannot notice a rule that stopped being generated.
 */
test.describe("tour slugs per locale", () => {
  const NY = "/tours/united-states";
  const TRANSLATED: Record<string, string> = {
    [`/en${NY}/cenas-de-cinema-em-nova-york`]: `/en${NY}/movie-scenes-in-new-york`,
    [`/es${NY}/cenas-de-cinema-em-nova-york`]: `/es${NY}/cenas-de-cine-en-nueva-york`,
    [`/it${NY}/cenas-de-cinema-em-nova-york`]: `/it${NY}/scene-da-cinema-a-new-york`,
    // The locale switcher keeps the leaf and swaps the prefix.
    [`/es${NY}/movie-scenes-in-new-york`]: `/es${NY}/cenas-de-cine-en-nueva-york`,
    [`/pt${NY}/movie-scenes-in-new-york`]: `/pt${NY}/cenas-de-cinema-em-nova-york`,
  };
  const RENAMED: Record<string, string> = {
    "/pt/tours/portugal/eletrico-28-pelos-morros-de-lisboa": "/pt/tours/portugal/eletrico-28",
    "/en/tours/portugal/eletrico-28-pelos-morros-de-lisboa": "/en/tours/portugal/the-tram-28",
    "/pt/tours/brazil/rio-boemio-samba-lapa-santa-teresa-e-a-alma-carioca": "/pt/tours/brazil/rio-boemio",
    [`/en${NY}/ny-no-cinema-ghostbusters-vingadores-madagascar-spider-man-e-mais`]: `/en${NY}/movie-scenes-in-new-york`,
  };

  async function expectOneHop(
    request: import("@playwright/test").APIRequestContext,
    table: Record<string, string>,
  ) {
    for (const [source, destination] of Object.entries(table)) {
      const response = await request.get(source, { maxRedirects: 0 });
      expect(response.status(), `${source} should be a permanent redirect`).toBe(301);
      expect(new URL(response.headers()["location"], "http://x").pathname, source).toBe(destination);
      const landed = await request.get(destination, { maxRedirects: 0 });
      expect(landed.status(), `${source} lands on ${destination}`).toBe(200);
    }
  }

  test("#1472: the Portuguese slug under another locale answers 301 to the slug of that locale", async ({
    request,
  }) => {
    await expectOneHop(request, TRANSLATED);
  });

  test("#1472: the long slugs a rename left as 404 answer 301, in one hop, to the current slug", async ({
    request,
  }) => {
    await expectOneHop(request, RENAMED);
  });

  test("#1472: every generated tour redirect is one 301 hop to a page, and none hides a page", async ({
    request,
  }) => {
    test.setTimeout(240_000);
    const rules = tourRedirects();
    const live = new Set(
      getAllRoutes().flatMap((route) => route.locales.map((locale) => routePath(locale, route))),
    );
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of Object.entries({ ...TRANSLATED, ...RENAMED })) {
      expect(rules, `${rule[0]} left the generated rules`).toContainEqual({
        source: rule[0],
        destination: rule[1],
      });
    }
    const landed = new Map<string, number>();
    for (const { source, destination } of rules) {
      expect(live.has(source), `${source} is a page and a redirect`).toBe(false);
      expect(live.has(destination), `${destination} is not a page`).toBe(true);
      const response = await request.get(source, { maxRedirects: 0 });
      expect(response.status(), source).toBe(301);
      expect(new URL(response.headers()["location"], "http://x").pathname, source).toBe(destination);
      if (!landed.has(destination)) {
        landed.set(destination, (await request.get(destination, { maxRedirects: 0 })).status());
      }
      expect(landed.get(destination), `${source} lands on ${destination}`).toBe(200);
    }
  });

  test("#1472 BR-IDIOMA-001: hreflang of a translated route points at the slug of each locale, and canonical is its own", async ({
    request,
  }) => {
    const expected: Record<string, string> = {
      en: `/en${NY}/movie-scenes-in-new-york`,
      es: `/es${NY}/cenas-de-cine-en-nueva-york`,
      pt: `/pt${NY}/cenas-de-cinema-em-nova-york`,
      it: `/it${NY}/scene-da-cinema-a-new-york`,
      "x-default": `/en${NY}/movie-scenes-in-new-york`,
    };
    for (const locale of LOCALES) {
      const target = expected[locale];
      const response = await request.get(target, { maxRedirects: 0 });
      expect(response.status(), target).toBe(200);
      const html = await response.text();
      const alternates = Object.fromEntries(
        [...html.matchAll(/<link rel="alternate" hrefLang="([^"]+)" href="([^"]+)"/g)].map(
          (match) => [match[1], new URL(match[2]).pathname],
        ),
      );
      expect(alternates, `hreflang on ${target}`).toEqual(expected);
      const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
      expect(canonical && new URL(canonical).pathname, `canonical on ${target}`).toBe(target);
    }
  });

  test("#1472: the sitemap lists the slug of each locale, and never the Portuguese one under /en", async ({
    request,
  }) => {
    const xml = await (await request.get("/sitemap.xml")).text();
    expect(xml).toContain(`https://www.tuggi.app/en${NY}/movie-scenes-in-new-york`);
    expect(xml).toContain(`https://www.tuggi.app/pt${NY}/cenas-de-cinema-em-nova-york`);
    expect(xml).not.toContain(`https://www.tuggi.app/en${NY}/cenas-de-cinema-em-nova-york`);
    expect(xml).not.toContain("eletrico-28-pelos-morros-de-lisboa");
  });
});

/**
 * BR-B2B-001 — the partner link is an instrument of attribution: only a
 * partner's own link may claim a download. The Tuggi landing resolves the
 * internal Tuggi client, which is a row in partner.clients and not a partner, so
 * nothing is credited and no commission moves.
 *
 * The chrome draws "Download app" four times — the header at two breakpoints,
 * the mobile drawer, and the footer — and each writes its own href, which is
 * how they drifted apart before. On a computer (this suite's browser) they
 * point at the Tuggi landing, which plays our own welcome audio, and not at
 * the bare `/download`, which with no `?ID=` resolves nobody. Since #1476 the
 * three header ones are `AppDownloadButton` (the store on a phone, the landing
 * here), and the anchor is the data attribute, which is also the `placement`
 * of `click_store`.
 */
test("the four download CTAs in the chrome point at the Tuggi landing", async ({ page }) => {
  await page.goto(`/${DEFAULT_LOCALE}/purpose`);

  const scopes = ["header", "header_compact", "header_drawer", "footer"];
  // The mobile drawer lives in the DOM at every width — it slides, it does not
  // mount — so all four are there without opening anything.
  await expect(page.locator("[data-download-cta]")).toHaveCount(scopes.length);

  for (const scope of scopes) {
    // Strict mode: this also asserts each scope is rendered exactly once.
    await expect(
      page.locator(`[data-download-cta="${scope}"]`),
      `${scope} href`
    ).toHaveAttribute("href", new RegExp(`^(/${DEFAULT_LOCALE})?/d/tuggi$`));
  }
});

test.describe("main menu", () => {
  const EXPECTED_LABELS: Record<SiteLocale, string[]> = {
    // The fourth label was "Planos"/"Plans"/"Planes"/"Piani" until #312.
    // BR-MONETIZACAO-061: the passes are Consumables and do not renew, and
    // "plano" imports the anxiety of an automatic renewal into a product that
    // has none. The key stays `navPlans` — this list transcribes what the
    // visitor reads, not what the code calls it.
    // Destinations and Technology left with their pages in #1470. The
    // traveller's items come first since #1477 (spec-site-home-e-criadores
    // §6); "Criadores" joins before Partners, its page switched on with the
    // route import live (BR-B2B-075 item 7).
    pt: ["Áudio-guias", "Passes", "Propósito", "Criadores", "Parcerias"],
    en: ["Audio Guides", "Passes", "Purpose", "Creators", "Partners"],
    es: ["Audioguías", "Pases", "Propósito", "Creadores", "Alianzas"],
    it: ["Audioguide", "Pass", "Il nostro scopo", "Creator", "Partner"],
  };

  test("the menu labels exist in the four message files, in menu order", () => {
    for (const locale of LOCALES) {
      const messages = JSON.parse(
        fs.readFileSync(path.join(MESSAGES_DIR, `${locale}.json`), "utf8")
      );
      const labels = VISIBLE_NAV_ITEMS.map((item) => messages.Header[item.labelKey]);
      expect(labels, `Header labels in ${locale}`).toEqual(EXPECTED_LABELS[locale]);
    }
  });

  test("the Platform grouper, Destinations, Technology and their keys are gone from the four message files", () => {
    // An orphan i18n key is the same defect as code with no caller.
    for (const locale of LOCALES) {
      const raw = fs.readFileSync(path.join(MESSAGES_DIR, `${locale}.json`), "utf8");
      const messages = JSON.parse(raw);
      for (const key of [
        "navPlatform",
        "navCityOs",
        "navFleets",
        "navB2c",
        "navTours",
        "navContact",
        "navDestinations",
        "navTech",
      ]) {
        expect(Object.keys(messages.Header), `${key} in ${locale}.json`).not.toContain(key);
      }
    }
  });

  test("desktop and mobile list the same destinations, in the same order", async ({ page }) => {
    for (const locale of LOCALES) {
      await page.goto(`/${locale}`);

      const expectedHrefs = VISIBLE_NAV_ITEMS.map((item) => menuHref(locale, item));

      // `data-nav-scope`, not the landmark name: the names are copy now
      // (A11y.mainNavigation / A11y.mobileNavigation, #198) and change with the
      // locale, while this loop runs over four of them. Asserting the hook
      // resolves before reading it is what keeps a renamed attribute from
      // arriving here as an empty list instead of a failure.
      const desktopNav = page.locator('nav[data-nav-scope="desktop"]');
      await expect(desktopNav, `desktop nav in ${locale}`).toHaveCount(1);

      const desktop = await desktopNav
        .locator("a[data-nav-item]")
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")));
      expect(desktop, `desktop menu in ${locale}`).toEqual(expectedHrefs);

      // The panel used to carry a different set of items than the row above —
      // including one (Contact) the desktop never had. One registry, two
      // presentations.
      const mobileNav = page.locator('nav[data-nav-scope="mobile"]');
      await expect(mobileNav, `mobile nav in ${locale}`).toHaveCount(1);

      const mobile = await mobileNav
        .locator("a[data-nav-item]")
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")));
      expect(mobile, `mobile panel in ${locale}`).toEqual(expectedHrefs);
    }
  });

  test("an item whose destination has no page stays out of the menu", async ({ page }) => {
    // Partners was that item until #195 built the hub, and the rule it proved
    // is not about Partners: a menu entry that leads to a 404 is worse than a
    // missing entry. So the assertion is the invariant rather than the
    // snapshot — every item's `published` flag has to agree with whether a
    // page file exists, in both directions, and the menu has to show exactly
    // the ones that do. Listing the hidden hrefs by hand is what would have
    // gone quietly true-because-empty the day the list emptied.
    // An item that is another product (the Locais portal, #990) has no page
    // file here by definition; what it must be is published.
    // The creators page is the one item with a page and a switch (#1477,
    // src/lib/creators-page.ts): it shows only when the switch is on.
    for (const item of NAV_ITEMS) {
      const switchedOff = item.href === "/creators" && !CREATORS_PAGE_PUBLISHED;
      expect(item.published, `${item.href}: published flag vs. its page file`).toBe(
        isExternalHref(item.href) || (hasPage(item.href) && !switchedOff)
      );
    }

    const hidden = NAV_ITEMS.filter((item) => !item.published);

    for (const locale of LOCALES) {
      await page.goto(`/${locale}`);
      const header = page.locator('nav[data-nav-scope="desktop"]');
      // The loop below asserts absences, and an absence inside a locator that
      // matched nothing is free. So the locator itself is asserted first: a
      // renamed or dropped `data-nav-scope` fails here rather than turning the
      // whole test green-because-empty. (The same reason the second loop
      // exists — one guards the locator, the other guards the emptiness of
      // `hidden`.)
      await expect(header, `desktop nav in ${locale}`).toHaveCount(1);
      for (const item of hidden) {
        await expect(header.locator(`a[href="${menuHref(locale, item)}"]`)).toHaveCount(0);
      }
      // The other half, and it is what keeps the loop above from proving
      // nothing while `hidden` is empty: what is published is on screen.
      for (const item of VISIBLE_NAV_ITEMS) {
        await expect(
          header.locator(`a[data-nav-item][href="${menuHref(locale, item)}"]`)
        ).toHaveCount(1);
      }
    }
  });
});
