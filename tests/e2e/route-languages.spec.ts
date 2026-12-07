import { test, expect, type APIRequestContext } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { getAllRoutes, routePath, type RouteSnapshot } from "../../src/lib/routes";
import { CONTENT_LANGUAGES } from "../../src/lib/product-facts";

/**
 * Every route page names every language the app narrates (#1489,
 * BR-IDIOMA-001 item 2), the creator's and the Tuggi's alike, and not only
 * the languages a route already has text in: the app translates and voices a
 * stop when the tourist asks, so each language exists for every route.
 *
 * The list has one owner on the site, `Languages.langs` of the page's locale,
 * which product-facts.spec.ts keeps equal to CONTENT_LANGUAGES. This spec
 * reads that same list and asserts the page shows it whole, in its order, in
 * the facts panel, the FAQ and the JSON-LD.
 */

const MESSAGES_DIR = path.join(__dirname, "../../src/messages");
const LOCALES = ["pt", "en", "es", "it"] as const;

type Messages = { Languages: { langs: string[] }; Tours: { facts: { listenIn: string } } };
const messagesFor = (locale: string): Messages =>
  JSON.parse(fs.readFileSync(path.join(MESSAGES_DIR, `${locale}.json`), "utf8"));

const routes = getAllRoutes();
const tuggiRouteIn = (locale: string) => routes.find((r) => !r.authorHandle && r.locales.includes(locale));
const creatorRouteIn = (locale: string) => routes.find((r) => r.authorHandle && r.locales.includes(locale));

async function html(request: APIRequestContext, url: string): Promise<string> {
  const response = await request.get(url, { maxRedirects: 0 });
  expect(response.status(), url).toBe(200);
  return response.text();
}

/** The value next to the "listen in" label of the facts panel, split back into names. */
function listenInValue(body: string, label: string): string[] {
  const match = body.match(new RegExp(`>${label}</dt><dd[^>]*>([^<]*)</dd>`));
  expect(match, `the facts panel carries "${label}"`).not.toBeNull();
  return match![1].split(" · ");
}

function tripGraph(body: string): Array<Record<string, unknown>> {
  const match = body.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  expect(match, "the page carries its JSON-LD").not.toBeNull();
  return JSON.parse(match![1])["@graph"];
}

test.describe("a route page lists every language the app narrates (#1489)", () => {
  test("BR-IDIOMA-001 item 2: the site's list is the content catalogue offered to the tourist", () => {
    for (const locale of LOCALES) {
      expect(messagesFor(locale).Languages.langs, locale).toHaveLength(CONTENT_LANGUAGES);
    }
  });

  for (const locale of LOCALES) {
    for (const [kind, pick] of [
      ["Tuggi", tuggiRouteIn],
      ["creator", creatorRouteIn],
    ] as const) {
      test(`BR-IDIOMA-001 item 2: a ${kind} route names all ${CONTENT_LANGUAGES} in ${locale}, beyond the ones it has text in`, async ({
        request,
      }) => {
        const route: RouteSnapshot | undefined = pick(locale);
        test.skip(!route, `no ${kind} route published in ${locale}`);
        const messages = messagesFor(locale);
        const langs = messages.Languages.langs;
        const body = await html(request, routePath(locale, route!));

        // The whole list, in its order: never the route's own text locales.
        expect(listenInValue(body, messages.Tours.facts.listenIn)).toEqual(langs);
        expect(route!.locales.length).toBeLessThan(langs.length);

        const graph = tripGraph(body);
        const trip = graph.find((node) => node["@type"] === "TouristTrip")!;
        const available = (trip.additionalProperty as Array<{ name: string; value: unknown }>).find(
          (p) => p.name === "availableLanguages"
        );
        expect(available?.value).toBe(langs.join(", "));

        const faq = graph.find((node) => node["@type"] === "FAQPage")!;
        const answers = (faq.mainEntity as Array<{ acceptedAnswer: { text: string } }>).map((q) => q.acceptedAnswer.text);
        expect(answers.some((a) => a.includes(langs.join(", "))), "the FAQ names the same list").toBe(true);
      });
    }
  }
});
