import { test, expect, type APIRequestContext } from "@playwright/test";
import { getAllRoutes, routePath, type RouteSnapshot } from "../../src/lib/routes";

/**
 * The creator of a route on its page (#1485, BR-B2B-067 items 2.b and 3,
 * BR-USUARIO-050 item 2.d): the identity her page `/@nome` shows, read from
 * the same resolver, and the way to that page. A route of the Tuggi has no
 * author block.
 *
 * The routes come from the site's snapshot (`authorHandle`, written by
 * scripts/update-routes.mjs); the resolver's answer for each @ comes from
 * mock-supabase-server.mjs, which never holds the real account's data: the
 * first @ in sort order has the authorization (a name of its own, a bio, a
 * network), every other one has not. The authorized name is the hostile one
 * a creator can type, so every test here also reads it through the escapes:
 * the HTML text escape in the block, the JSON escape in the JSON-LD.
 */

const AUTHORIZED_NAME = "</script><svg/onload=alert()>";
/** The name as React writes it in text: the block shows it, never parses it. */
const AUTHORIZED_NAME_HTML = AUTHORIZED_NAME.replace(/</g, "&lt;").replace(/>/g, "&gt;");

const routes = getAllRoutes();
const authors = [...new Set(routes.map((r) => r.authorHandle).filter((h): h is string => Boolean(h)))].sort();
const routeBy = (handle: string): RouteSnapshot => routes.find((r) => r.authorHandle === handle)!;
const tuggiRoute = routes.find((r) => !r.authorHandle && r.locales.includes("pt"))!;

async function html(request: APIRequestContext, path: string): Promise<string> {
  const response = await request.get(path, { maxRedirects: 0 });
  expect(response.status(), path).toBe(200);
  return response.text();
}

/** The `author` of the TouristTrip in the page's JSON-LD, or undefined. */
function tripAuthor(body: string): { "@type": string; name: string; url: string } | undefined {
  const match = body.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  expect(match, "the page carries its JSON-LD").not.toBeNull();
  const graph = JSON.parse(match![1])["@graph"] as Array<Record<string, unknown>>;
  return graph.find((node) => node["@type"] === "TouristTrip")?.author as never;
}

const sectionOf = (body: string): string => {
  const start = body.indexOf('data-testid="route-author"');
  expect(start, "the author block is in the server HTML").toBeGreaterThan(-1);
  return body.slice(start, body.indexOf("</section>", start));
};

test.describe("route page credits its creator (#1485)", () => {
  test("the snapshot has a creator with the authorization and one without", () => {
    expect(authors.length, "update-routes found no two creators' routes").toBeGreaterThanOrEqual(2);
  });

  for (const locale of ["pt", "en"]) {
    test(`BR-B2B-067: a creator's route shows the authorized name, the @, the bio, the network and the link to /@ (${locale})`, async ({ request }) => {
      const handle = authors[0];
      const route = routeBy(handle);
      test.skip(!route.locales.includes(locale), `route not published in ${locale}`);
      const body = await html(request, routePath(locale, route));
      const block = sectionOf(body);

      expect(block).toContain(AUTHORIZED_NAME_HTML);
      expect(block).toMatch(new RegExp(`data-testid="route-author-handle"[^>]*>@${handle.replace(/\./g, "\\.")}<`));
      expect(block).toContain("Bio de teste da autora autorizada (e2e).");
      expect(block).toContain('href="https://www.instagram.com/autora.e2e"');
      expect(block).toContain(`href="/@${handle}"`);

      expect(tripAuthor(body)).toEqual({
        "@type": "Person",
        name: AUTHORIZED_NAME,
        url: `https://www.tuggi.app/@${handle}`,
      });
    });
  }

  test("BR-USUARIO-050 item 2.d: a creator without the authorization appears by the @ only", async ({ request }) => {
    const handle = authors[1];
    const body = await html(request, routePath("pt", routeBy(handle)));
    const block = sectionOf(body);

    expect(block).toContain(`Roteiro de @${handle}`);
    expect(block).not.toContain('data-testid="route-author-handle"');
    expect(block).toContain(`href="/@${handle}"`);
    expect(block).not.toContain(AUTHORIZED_NAME_HTML);
    expect(tripAuthor(body)).toEqual({ "@type": "Person", name: `@${handle}`, url: `https://www.tuggi.app/@${handle}` });
  });

  test("a name the creator typed with </script> stays inside the JSON-LD, which still parses to it, and runs nothing", async ({ page, request }) => {
    const route = routeBy(authors[0]);
    const path = routePath("pt", route);
    const body = await html(request, path);

    // The only way out of a script tag is a raw "</script": the name goes out with its "<" escaped.
    expect(body).not.toContain("</script><svg");
    expect(body).toContain(JSON.stringify(AUTHORIZED_NAME).slice(1, -1).replace(/</g, "\\u003c"));
    expect(tripAuthor(body)?.name).toBe(AUTHORIZED_NAME);

    const dialogs: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await page.goto(path, { waitUntil: "load" });
    await expect(page.getByTestId("route-author-name")).toContainText(AUTHORIZED_NAME);
    expect(await page.locator("svg[onload]").count(), "no element came out of the JSON-LD").toBe(0);
    expect(dialogs).toEqual([]);
  });

  test("a route of the Tuggi has no author block and no author in the JSON-LD", async ({ request }) => {
    const body = await html(request, routePath("pt", tuggiRoute));
    expect(body).not.toContain('data-testid="route-author"');
    expect(tripAuthor(body)).toBeUndefined();
  });
});
