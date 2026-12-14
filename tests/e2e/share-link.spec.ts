import { test, expect, devices, type APIRequestContext } from "@playwright/test";
import { visitorHeaders } from "./visitor-headers";

/**
 * The card share link — `tuggi.app/poi|place|event/<uuid>`, card #1572,
 * contract `docs/contracts/link-da-ficha.md`. No database: served HTML only.
 */

const IPHONE_UA = devices["iPhone 13"].userAgent;
const DESKTOP_UA = devices["Desktop Chrome"].userAgent;
const ID = "6a1f3c2e-9b7d-4e21-8f00-1c2d3e4f5a6b";
const KINDS = ["poi", "place", "event"] as const;

async function html(request: APIRequestContext, path: string, userAgent = IPHONE_UA) {
  const response = await request.get(path, {
    headers: { ...visitorHeaders(), "user-agent": userAgent, "accept-language": "pt-BR,pt;q=0.9" },
    maxRedirects: 0,
  });
  return { status: response.status(), body: await response.text() };
}

test.describe("share link — served HTML (#1572)", () => {
  test("the AASA claims /poi/*, /place/* and /event/* beside the old paths", async ({ request }) => {
    const response = await request.get("/.well-known/apple-app-site-association");
    expect(response.status()).toBe(200);
    const paths: string[] = JSON.parse(await response.text()).applinks.details[0].paths;
    expect(paths).toEqual(expect.arrayContaining(["/poi/*", "/place/*", "/event/*", "/r/*", "/route/*", "/d/*"]));
  });

  for (const kind of KINDS) {
    test(`${kind}: answers 200 noindex, opens the app by its scheme and offers the store`, async ({ request }) => {
      const { status, body } = await html(request, `/${kind}/${ID}`);
      expect(status).toBe(200);
      expect(body).toContain('data-testid="share-valid"');
      expect(body).toMatch(/<meta name="robots" content="noindex, nofollow"/);
      expect(body).toContain("Abra no app Tuggi");
      const button = body.match(/<a[^>]*data-testid="route-open-app"[^>]*>/)?.[0] ?? "";
      expect(button).toContain(`href="tuggi://${kind}?id=${ID}"`);
      expect(body).toContain('data-testid="route-store-app"');
      expect(body).toContain(`https://tuggi.app/${kind}/${ID}`);
      expect(body).not.toMatch(/ShareLink\.\w+/);
    });

    test(`${kind}: a desktop gets both stores and no Open in the app`, async ({ request }) => {
      const { status, body } = await html(request, `/${kind}/${ID}`, DESKTOP_UA);
      expect(status).toBe(200);
      expect(body).not.toContain('data-testid="route-open-app"');
      expect(body).toContain('data-testid="route-store-app"');
      expect(body).toContain('data-testid="route-store-play"');
    });

    test(`${kind}: an id that is not a UUID keeps the store and never builds a scheme link`, async ({ request }) => {
      for (const bad of ["nao-e-uuid", "6a1f3c2e", `${ID}x`]) {
        const { status, body } = await html(request, `/${kind}/${bad}`);
        expect(status).toBe(200);
        expect(body).toContain('data-testid="share-invalid"');
        expect(body).not.toContain("tuggi://");
        expect(body).toContain('data-testid="route-store-app"');
        expect(body).toMatch(/<meta name="robots" content="noindex, nofollow"/);
      }
    });
  }
});
