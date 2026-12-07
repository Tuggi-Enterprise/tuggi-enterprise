import { test, expect, type APIRequestContext } from "@playwright/test";
import { LOCALES } from "../../src/i18n/locales";
import { CONTENT_LANGUAGES } from "../../src/lib/product-facts";
import { MOBILE_APP_SCHEMA_ID } from "../../src/lib/mobile-app-schema";

/**
 * #1472 — what a crawler and an assistant read about the app.
 *
 * The home declares the app once, as a `MobileApplication`, from a module that
 * survives the home being rebuilt (#1476). The structured data and `/llms.txt`
 * are read as fact by search and AI engines, so the two claims the rules forbid
 * are checked in what the site serves, not in the source.
 *
 * BR-AUDIO-028 item 9: no captions that follow the speech.
 * BR-IDIOMA-002: the language figure travels with its noun, "options" for 10.
 */

type JsonLdNode = Record<string, unknown>;

async function jsonLdOf(request: APIRequestContext, path: string): Promise<JsonLdNode[]> {
  const response = await request.get(path, { maxRedirects: 0 });
  expect(response.status(), path).toBe(200);
  const html = await response.text();
  return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(
    (match) => JSON.parse(match[1]) as JsonLdNode,
  );
}

const FORBIDDEN_LANGUAGE_FIGURE = /\b\d+\s+(languages|idiomas|lingue)\b/i;
const FORBIDDEN_CAPTIONS = /synchroni[sz]ed|sincronizad|sincronizzat/i;

test.describe("the app in structured data and llms.txt", () => {
  for (const locale of LOCALES) {
    test(`#1472: /${locale} declares one MobileApplication, without a rating`, async ({ request }) => {
      const nodes = await jsonLdOf(request, `/${locale}`);
      const apps = nodes.filter((node) => node["@type"] === "MobileApplication");
      expect(apps).toHaveLength(1);
      const [app] = apps;
      expect(app["@id"]).toBe(MOBILE_APP_SCHEMA_ID);
      expect(app.name).toBe("TUGGI");
      expect(app.operatingSystem).toBe("iOS, Android");
      expect(app.applicationCategory).toBe("TravelApplication");
      expect(app.url).toBe(`https://www.tuggi.app/${locale}`);
      expect(app.offers).toEqual({ "@type": "Offer", price: "0", priceCurrency: "USD" });
      expect(app).not.toHaveProperty("aggregateRating");
      expect(nodes.some((node) => node["@type"] === "SoftwareApplication")).toBe(false);
    });

    // The app, the organization and the site, which every crawler reads. The home's FAQPage
    // is the home's copy and is rewritten with it (#1475), so it is not judged here.
    test(`#1472 BR-AUDIO-028 BR-IDIOMA-002: /${locale} app, organization and site nodes have no synced captions and no "N languages"`, async ({
      request,
    }) => {
      const nodes = await jsonLdOf(request, `/${locale}`);
      const own = nodes.filter((node) =>
        ["MobileApplication", "Organization", "WebSite"].includes(String(node["@type"])),
      );
      expect(own).toHaveLength(3);
      const text = JSON.stringify(own);
      expect(text).not.toMatch(FORBIDDEN_CAPTIONS);
      expect(text).not.toMatch(FORBIDDEN_LANGUAGE_FIGURE);
    });
  }

  test("#1472: the app entity is the home's, not every page's", async ({ request }) => {
    const nodes = await jsonLdOf(request, "/en/drive");
    expect(nodes.some((node) => node["@type"] === "MobileApplication")).toBe(false);
    expect(nodes.some((node) => node["@type"] === "SoftwareApplication")).toBe(false);
    expect(nodes.some((node) => node["@type"] === "Organization")).toBe(true);
  });

  test("#1472 BR-AUDIO-028 BR-IDIOMA-002: llms.txt states options, not languages, and no synced captions", async ({
    request,
  }) => {
    const response = await request.get("/llms.txt");
    expect(response.status()).toBe(200);
    const body = await response.text();
    expect(body).not.toMatch(FORBIDDEN_CAPTIONS);
    expect(body).not.toMatch(new RegExp(`\\b${CONTENT_LANGUAGES} languages\\b`));
    expect(body).toContain(`choose the audio language from ${CONTENT_LANGUAGES} options`);
  });
});
