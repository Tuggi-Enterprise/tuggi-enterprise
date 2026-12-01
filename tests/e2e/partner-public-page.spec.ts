import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { MOCK_SUPABASE_PORT } from "../../playwright.config";
import { DOWNLOAD_TAP_LIMIT_PER_WINDOW, PAGE_VISIT_LIMIT_PER_WINDOW, parsePublicPage } from "../../src/lib/public-page";
import { CONSENT_KEY } from "../../src/lib/consent";
import { ATTRIBUTION_IP_PATH, UUID_PATTERN } from "../../src/lib/attribution";
import pt from "../../src/messages/pt.json";
import { visitorHeaders } from "./visitor-headers";

/**
 * The partner page, `tuggi.app/@nome` and `/d/{slug}` (#1141).
 *
 * BR-B2B-037 item 2: one resolver (`partner.resolve_public_page`), two doors,
 * the same page and the same attribution.
 * BR-B2B-067: blocks by what the partner has (2.a, 2.b); opening attributes
 * like `/d/{slug}` and nothing else (3); spelling and the old @ redirect for
 * good (4); every name without a page is the invite page, the same for all, with
 * no capture (5; BR-B2B-037 items 6.b and 6.d, #1333); the minimal page of a
 * person partner (2.d, #1333); a
 * client whose contract ended stops attributing (6); each opening counts and
 * never for a robot (7); no commission nor registration data (edge cases).
 * DS-COMPONENTE-110: no empty block, no number without a base, content in the
 * server HTML.
 *
 * Fixtures: PUBLIC_PAGE_FIXTURES in mock-supabase-server.mjs. Serial, because
 * the visit counts are read as a difference on shared fixtures.
 */

test.describe.configure({ mode: "serial" });

const MOCK = `http://127.0.0.1:${MOCK_SUPABASE_PORT}`;
const CREATOR_ID = "7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a";
const EMPTY_CREATOR_ID = "7b7b7b7b-7b7b-4b7b-8b7b-7b7b7b7b7b7b";
const CLIENT_ID = "11111111-1111-4111-8111-111111111111";
const ENDED_CLIENT_ID = "55555555-5555-4555-8555-555555555555";
const INFLUENCER_ID = "8a8a8a8a-8a8a-4a8a-8a8a-8a8a8a8a8a8a";
const DRIVER_ID = "8b8b8b8b-8b8b-4b8b-8b8b-8b8b8b8b8b8b";
const ENDED_INFLUENCER_ID = "8d8d8d8d-8d8d-4d8d-8d8d-8d8d8d8d8d8d";
/** The client names of the person partners in the double: civil names, never on a page. */
const CIVIL_NAMES = [
  "Marina Civil Teixeira",
  "Roberto Civil Andrade",
  "Joana Civil Prado",
  "Paula Civil Encerrada",
  "Lucas Civil Fallback",
  "Clara Civil Minima",
];
const MINIMAL_INFLUENCER_ID = "8f8f8f8f-8f8f-4f8f-8f8f-8f8f8f8f8f8f";
/** The account id inside the photo key of the double (PHOTO_OWNER_UID in mock-supabase-server.mjs). */
const PHOTO_OWNER_UID = "5f0d3e2a-9b1c-4c7e-a6d2-114100c0ffee";

/** A person's browser. Playwright's headless one says "HeadlessChrome", which the page counts as a robot. */
const PERSON_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const GOOGLEBOT_UA = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

// Brazil: the page speaks pt and the attribution gate lets the capture through.
// The address gives the capture and the visit count rate-limit buckets of
// their own, new on every run: the double keeps its counters while it runs,
// and a local rerun reuses it.
const SPEC_ADDRESS = `2001:db8:1141:1::${Math.floor(Math.random() * 0xffff).toString(16)}`;
test.use({
  userAgent: PERSON_UA,
  extraHTTPHeaders: visitorHeaders({ country: "BR", address: SPEC_ADDRESS }),
});

interface CountRow {
  client_id: string;
  via: string;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
}

async function visitsOf(clientId: string): Promise<CountRow[]> {
  const res = await fetch(`${MOCK}/__page-visits?client_id=${clientId}`);
  return ((await res.json()) as { rows: CountRow[] }).rows;
}

async function tapsOf(clientId: string): Promise<CountRow[]> {
  const res = await fetch(`${MOCK}/__download-taps?client_id=${clientId}`);
  return ((await res.json()) as { rows: CountRow[] }).rows;
}

async function fingerprintOf(partnerId: string): Promise<unknown> {
  const res = await fetch(`${MOCK}/__fingerprints?partner_id=${partnerId}`);
  return ((await res.json()) as { row: unknown }).row;
}

async function html(request: APIRequestContext, path: string, ua = PERSON_UA) {
  const res = await request.get(path, { maxRedirects: 0, headers: { "user-agent": ua } });
  return { status: res.status(), headers: res.headers(), body: await res.text() };
}

/** The rendered page, without the layout nor the serialized payload after it. */
const mainOf = (body: string) => /<main[^>]*data-partner-page[\s\S]*?<\/main>/.exec(body)?.[0] ?? "";
const canonicalOf = (body: string) => /<link rel="canonical" href="([^"]+)"/.exec(body)?.[1] ?? null;
const robotsOf = (body: string) => /<meta name="robots" content="([^"]+)"/.exec(body)?.[1] ?? "";
const metaOf = (body: string, property: string) =>
  new RegExp(`<meta property="${property}" content="([^"]*)"`).exec(body)?.[1] ?? null;

/** The page's own content, without the layout around it. */
async function pageText(page: Page, path: string): Promise<string> {
  await page.goto(path);
  // The map of the featured route draws its controls on hydration: compare both doors once drawn.
  if (await page.getByTestId("featured-route").count()) await page.locator(".leaflet-control-attribution").waitFor();
  return (await page.locator("main[data-partner-page]").innerText()).replace(/\s+/g, " ").trim();
}

/** Every capture the browser asks for, to prove there was none. */
function capturesOn(page: Page): string[] {
  const posts: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST" && new URL(req.url()).pathname === "/api/attribution") posts.push(req.postData() ?? "");
  });
  return posts;
}

/**
 * A page with no partner to credit still writes the visit of a load from
 * outside since #1370, a row with no owner, then its IPv4 complement. Answered
 * here so the complement does not keep the network busy against the app
 * itself, and waited a beat so a capture that must not come has time to.
 */
async function openWithoutCredit(page: Page, path: string) {
  await page.route(`**${ATTRIBUTION_IP_PATH}`, (route) => route.fulfill({ status: 204 }));
  return page.goto(path);
}

/** At most that visit: never a partner's capture nor an invite's click. */
async function expectNobodyCredited(page: Page, posts: string[]) {
  await page.waitForTimeout(2000);
  expect(posts.length).toBeLessThanOrEqual(1);
  for (const post of posts) {
    const sent = JSON.parse(post) as Record<string, unknown>;
    expect(sent).not.toHaveProperty("partner_id");
    expect(sent).not.toHaveProperty("invite");
  }
}

test.describe("BR-B2B-067 item 2.b: the creator's page", () => {
  test("is in the server HTML with name, @, bio, the three numbers, the itineraries and the featured one", async ({ request }) => {
    const { status, body: doc } = await html(request, "/@e2e.criadora");
    expect(status).toBe(200);
    const body = mainOf(doc);
    expect(body).toContain("Ana Serra");
    expect(body).toContain("@e2e.criadora");
    expect(body).toContain("Guia credenciada na Serra Gaúcha");
    // pt, from Brazil: the grouping of the language, and the plural from i18n.
    expect(body).toMatch(/data-testid="creator-stat-listeners"[\s\S]*?1\.284/);
    expect(body).toMatch(/data-testid="creator-stat-routes"[\s\S]*?>3</);
    expect(body).toMatch(/data-testid="creator-stat-discovered"[\s\S]*?>2</);
    expect(body).toContain('href="/r/centro-de-gramado-a-pe"');
    expect(body).toContain("Mirante do Vale do Quilombo");
    expect(body).toContain('data-testid="featured-route"');
    expect(body).toContain("Escadaria da Rua Torta");
    expect(canonicalOf(doc)).toBe("http://127.0.0.1:3100/@e2e.criadora");
    expect(robotsOf(doc)).not.toContain("noindex");
    // Edge case: no commission nor registration data on the page.
    expect(body).not.toMatch(/CNPJ|CPF|comiss/i);
  });

  test("BR-B2B-067 item 2.b, DS-COMPONENTE-133: the authorized name is the title and the @ the line under it", async ({ request }) => {
    const { body: doc } = await html(request, "/@e2e.criadora");
    const body = mainOf(doc);
    expect(body).toMatch(/<h1[^>]*>[\s\S]*?Ana Serra[\s\S]*?<\/h1>\s*<p[^>]*>@e2e\.criadora<\/p>/);
    expect(body).toContain("Descoberto por Ana Serra");
    expect(doc).toMatch(/<title>Ana Serra:/);
  });

  test("BR-B2B-067 item 2.b, DS-COMPONENTE-133: without the authorization the title is the @, said once", async ({ request }) => {
    const { status, body: doc } = await html(request, "/@e2e-criador-sem-nome");
    expect(status).toBe(200);
    const body = mainOf(doc);
    expect(body).toMatch(/<h1[^>]*>[\s\S]*?@e2e-criador-sem-nome[\s\S]*?<\/h1>/);
    // The @ only in the title: no line under it repeating it.
    expect(body).not.toMatch(/<\/h1>\s*<p/);
    expect(body).toMatch(/data-testid="creator-initial"[^>]*>E</);
    expect(doc).toMatch(/<title>@e2e-criador-sem-nome:/);
  });

  test("DS-COMPONENTE-110: before the second migration, with nothing published, no block is empty and no number is zero", async ({ request }) => {
    const { status, body: doc } = await html(request, "/@e2e-criador-vazio");
    expect(status).toBe(200);
    const body = mainOf(doc);
    expect(body).toContain("Bruno Lima");
    expect(body).toContain('data-testid="creator-initial"');
    expect(body).not.toContain("creator-stat-");
    expect(body).not.toContain('data-testid="featured-route"');
    expect(body).not.toContain('id="routes"');
    expect(body).not.toContain("creator-bio");
  });

  test("BR-B2B-067 item 2.b: the photo is named by the public @ and nothing of the storage reaches the visitor", async ({ request }) => {
    for (const path of ["/@e2e-criador-foto", "/d/e2e-criador-foto"]) {
      const { status, body: doc } = await html(request, path);
      expect(status).toBe(200);
      expect(mainOf(doc)).toMatch(/<img[^>]+src="\/@e2e-criador-foto\/photo\?v=[\w-]+"/);
      // The whole document: the HTML, the metadata and the payload serialized after it.
      for (const leak of ["profile-photos", "/sign/", "token=", PHOTO_OWNER_UID, "googleusercontent"]) {
        expect(doc, `${path} carries ${leak}`).not.toContain(leak);
      }
    }
  });

  test("BR-B2B-067 item 2.b: the RSC payload of the page does not carry the photo key either", async ({ request }) => {
    const res = await request.get("/@e2e-criador-foto", { headers: { "user-agent": PERSON_UA, RSC: "1" } });
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("text/x-component");
    const payload = await res.text();
    expect(payload).toContain("Carla Dias");
    for (const leak of ["profile-photos", "/sign/", "token=", PHOTO_OWNER_UID]) {
      expect(payload, `the payload carries ${leak}`).not.toContain(leak);
    }
  });

  test("BR-B2B-067 item 2.b: the photo route serves the moderated bytes, cached for minutes only", async ({ request }) => {
    const { body: doc } = await html(request, "/@e2e-criador-foto");
    const src = /<img[^>]+src="(\/@e2e-criador-foto\/photo\?v=[\w-]+)"[^>]+data-testid="creator-photo"/.exec(mainOf(doc))![1];
    const res = await request.get(src);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("image/jpeg");
    expect(res.headers()["cache-control"]).toBe("public, max-age=300");
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
    const bytes = await res.body();
    expect([bytes[0], bytes[1]]).toEqual([0xff, 0xd8]);
    expect(res.headers()["location"]).toBeUndefined();
    // Nothing of the storage in the answer either: not the key, not the account id.
    expect(JSON.stringify(res.headers())).not.toContain(PHOTO_OWNER_UID);
  });

  test("BR-B2B-064 item 4.a: the guide shown in Parceiros has its photo at the same address, without a page", async ({ request }) => {
    // The resolver has no page for this @ (the invite answers it, #1333): the route asks partner.public_photo_key alone.
    const at = await request.get("/@e2e-guia-listado", { maxRedirects: 0 });
    expect(at.status()).toBe(200);
    expect(await at.text()).toContain('data-testid="referral-valid"');
    const res = await request.get("/@e2e-guia-listado/photo", { maxRedirects: 0 });
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("image/jpeg");
    expect(res.headers()["cache-control"]).toBe("public, max-age=300");
    expect(JSON.stringify(res.headers())).not.toContain(PHOTO_OWNER_UID);
  });

  test("BR-B2B-067 item 5: a database that did not answer is a 503, never the 404 of a name without a photo", async ({ request }) => {
    const res = await request.get("/@e2e-foto-instavel/photo", { maxRedirects: 0 });
    expect(res.status()).toBe(503);
    expect(res.headers()["cache-control"]).toBe("no-store");
  });

  test("BR-B2B-067 item 5: the photo route answers one 404 for every name without a photo", async ({ request }) => {
    const answers: string[] = [];
    // No page, a regular user, a creator without a photo, a client, another spelling.
    for (const name of ["nao.existe", "e2e-usuario-comum", "e2e-criador-vazio", "e2e-sem-logo", "E2E.Criadora"]) {
      const res = await request.get(`/@${name}/photo`, { maxRedirects: 0 });
      expect(res.status(), name).toBe(404);
      answers.push(JSON.stringify([res.headers()["content-type"], res.headers()["cache-control"], await res.text()]));
    }
    expect(new Set(answers).size).toBe(1);
  });
});

test.describe("BR-B2B-070 item 2 (#1303): a creator with the approved logo has the brand, as a place has", () => {
  /** The identity band, from its opening tag to the end of its name. */
  const bandOf = (main: string) => /<section[^>]*data-testid="partner-identity"[\s\S]*?data-testid="partner-name"/.exec(main)?.[0] ?? "";

  test("the logo plate in the photo's place and the server's colour pair, by either door", async ({ request }) => {
    for (const path of ["/@e2e-criador-marca", "/d/e2e-criador-marca"]) {
      const { status, body: doc } = await html(request, path);
      expect(status).toBe(200);
      const band = bandOf(mainOf(doc));
      expect(band, path).toContain('data-testid="partner-logo"');
      expect(band, path).toMatch(/partner-logos(?:\/|%2F)13031303-1303-4303-8303-130313031303(?:\/|%2F)e2e-logo\.png/);
      expect(band, path).not.toContain('data-testid="creator-photo"');
      expect(band, path).not.toContain('data-testid="creator-initial"');
      // DS-MARCA-002: the pair as the server sent it, never recomputed.
      expect(band, path).toMatch(/style="background-color:#5B2A86;color:#FFFFFF"/i);
    }
  });

  test("without the brand the creator keeps the initial and the neutral band", async ({ request }) => {
    const band = bandOf(mainOf((await html(request, "/@e2e.criadora")).body));
    expect(band).toContain('data-testid="creator-initial"');
    expect(band).not.toContain('data-testid="partner-logo"');
    expect(band).not.toContain("background-color");
  });
});

test.describe("BR-B2B-037 item 2: /d/{slug} and /@nome are the same page", () => {
  test("a creator: same content, canonical at /@", async ({ page, request }) => {
    const at = await pageText(page, "/@e2e.criadora");
    const d = await pageText(page, "/d/e2e.criadora");
    expect(d).toBe(at);
    expect(canonicalOf((await html(request, "/d/e2e.criadora")).body)).toBe("http://127.0.0.1:3100/@e2e.criadora");
  });

  test("a client: the page /d/ already served, canonical at /@", async ({ page, request }) => {
    const at = await pageText(page, "/@e2e-sem-logo");
    const d = await pageText(page, "/d/e2e-sem-logo");
    expect(at).toContain("Delícias do Vale do Café");
    expect(d).toBe(at);
    expect(canonicalOf((await html(request, "/@e2e-sem-logo")).body)).toBe("http://127.0.0.1:3100/@e2e-sem-logo");
    expect(canonicalOf((await html(request, "/d/e2e-sem-logo")).body)).toBe("http://127.0.0.1:3100/@e2e-sem-logo");
  });

  test("the internal path is not a third door: it redirects to /@", async ({ request }) => {
    const { status, headers } = await html(request, "/pt/at/e2e.criadora");
    expect(status).toBe(308);
    expect(headers["location"]).toMatch(/\/@e2e\.criadora$/);
  });
});

test.describe("BR-B2B-067 item 4: spelling and the old @ redirect for good", () => {
  test("another spelling goes to the recorded one, with the visit's query", async ({ request }) => {
    const { status, headers } = await html(request, "/@E2E.Criadora?utm_campaign=kit");
    expect(status).toBe(308);
    expect(headers["location"]).toMatch(/\/@e2e\.criadora\?utm_campaign=kit$/);
  });

  test("the @ before the change goes to the current one", async ({ request }) => {
    const { status, headers } = await html(request, "/@e2e-antiga");
    expect(status).toBe(308);
    expect(headers["location"]).toMatch(/\/@e2e\.criadora$/);
  });
});

test.describe("BR-B2B-037 items 6.b and 6.d, BR-B2B-067 item 5 (#1333): every name without a page opens the invite", () => {
  test("an unknown @, a regular user's and one with a dot: 200, noindex, the same page but the @ of the address", async ({ request }) => {
    const names = ["nao.existe", "e2e-usuario-comum", "e2e-conta-apagada"];
    const bodies: string[] = [];
    for (const name of names) {
      const { status, body } = await html(request, `/@${name}`);
      expect(status, name).toBe(200);
      expect(robotsOf(body)).toContain("noindex");
      expect(body).toContain('data-testid="referral-valid"');
      expect(body).toContain(`@${name}`);
      // No partner page; the canonical is the address itself, never the locale root of the layout.
      expect(mainOf(body)).toBe("");
      expect(canonicalOf(body)).toBe(`http://127.0.0.1:3100/@${name}`);
      expect(body).not.toContain('hreflang="x-default"');
      const content = /data-testid="referral-valid"[\s\S]*?data-testid="referral-stores"[\s\S]*?<\/section>/.exec(body)?.[0] ?? "";
      expect(content, name).not.toBe("");
      // The QR draws the address, so its modules differ by name: compared without the drawing.
      bodies.push(content.replace(/<svg role="img"[\s\S]*?<\/svg>/, "QR").replaceAll(name, "NAME"));
    }
    expect(new Set(bodies).size).toBe(1);
  });

  test("BR-MONETIZACAO-085 item 2.b: the @ comes from the address, and nobody is asked who it is", async ({ request }) => {
    const before = (await (await fetch(`${MOCK}/__referral-lookups`)).json()) as string[];
    const { body } = await html(request, "/@e2e-usuario-comum");
    expect(body).toContain("@e2e-usuario-comum");
    const after = (await (await fetch(`${MOCK}/__referral-lookups`)).json()) as string[];
    expect(after.slice(before.length)).toEqual([]);
  });

  test("a name that can never be an @ gets the same page without the invite, decided by the URL alone", async ({ request }) => {
    for (const name of ["ab", "-ana", "a..b"]) {
      const { status, body } = await html(request, `/@${name}`);
      expect(status, name).toBe(200);
      expect(body, name).toContain('data-testid="referral-inactive"');
      expect(robotsOf(body)).toContain("noindex");
    }
  });

  test("BR-MONETIZACAO-085 item 2.g.i: it sends the invite click like any invite, the click writes no row, and nothing is counted", async ({
    page,
  }) => {
    const posts = capturesOn(page);
    // The IPv4 complement the page sends after the click is answered here: it
    // would keep the network busy against the app itself.
    await page.route(`**${ATTRIBUTION_IP_PATH}`, (route) => route.fulfill({ status: 204 }));
    const capture = page.waitForResponse(
      (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/attribution"
    );
    const before = (await visitsOf(CREATOR_ID)).length;
    const res = await page.goto("/@nao.existe");
    expect(res?.status()).toBe(200);
    await expect(page.getByTestId("referral-valid")).toBeVisible();

    // The same answer as an invite with an owner (BR-B2B-037 item 6.d), and
    // the id it carries names no row.
    const answer = await capture;
    expect(answer.status()).toBe(201);
    const { click_id: clickId } = (await answer.json()) as { click_id: string };
    expect(clickId).toMatch(UUID_PATTERN);
    expect(((await (await fetch(`${MOCK}/__fingerprints?id=${clickId}`)).json()) as { row: unknown }).row).toBeNull();

    // The page cannot know the name is nobody's, so it sends the invite click,
    // one, and never a visit nor a partner's capture.
    await page.waitForTimeout(1500);
    expect(posts).toHaveLength(1);
    const sent = JSON.parse(posts[0]) as Record<string, unknown>;
    expect(sent.invite).toBe("@nao.existe");
    expect(sent).not.toHaveProperty("partner_id");
    expect((await visitsOf(CREATOR_ID)).length).toBe(before);
  });
});

test.describe("BR-B2B-067 item 2.d (#1333): the influencer, the driver and the guide get the minimal page", () => {
  test("photo or initial, the @ and the way to the app, in the server HTML, by both doors", async ({ request }) => {
    for (const [name, door] of [["e2e.influencer", "/@"], ["e2e-motorista", "/@"], ["e2e-guia", "/@"], ["e2e.influencer", "/d/"]]) {
      const { status, body } = await html(request, `${door}${name}`);
      expect(status, `${door}${name}`).toBe(200);
      const main = mainOf(body);
      expect(main, `${door}${name}`).toContain('data-partner-page="minimal"');
      expect(main).toContain(`@${name}`);
      expect(main).toContain('data-testid="creator-initial"');
      expect(main).toContain(pt.PartnerPage.download);
      // No seal, bio, itineraries, POIs, numbers or report (BR-USUARIO-050 item 10).
      expect(main).not.toContain(pt.PartnerPage.verifiedA11y);
      expect(main).not.toContain('data-testid="creator-bio"');
      expect(main).not.toContain('data-testid="creator-route-card"');
      expect(main).not.toContain('data-testid="creator-stat-');
      expect(main).not.toContain(pt.PartnerPage.report);
      expect(main).not.toContain(pt.PartnerPage.step1TextCreator);
    }
  });

  test("BR-USUARIO-050 item 2: the civil name of the client record is nowhere, not in the page, the tags nor the payload", async ({ request }) => {
    for (const path of ["/@e2e.influencer", "/@e2e-motorista", "/@e2e-guia", "/d/e2e.influencer", "/@e2e-influencer-encerrado"]) {
      const { body } = await html(request, path);
      for (const civil of CIVIL_NAMES) expect(body, path).not.toContain(civil);
    }
  });

  test("the networks the resolver sends are on the page", async ({ request }) => {
    const { body } = await html(request, "/@e2e-motorista");
    expect(mainOf(body)).toContain("instagram.com/motorista.rio");
  });

  test("in the index by both doors, canonical at /@, and the @ is all that names the person", async ({ request }) => {
    for (const [name, door] of [["e2e.influencer", "/@"], ["e2e.influencer", "/d/"], ["e2e-motorista", "/@"], ["e2e-guia", "/d/"]]) {
      const where = `${door}${name}`;
      const { body } = await html(request, where);
      expect(robotsOf(body), where).toBe("index, follow");
      expect(canonicalOf(body), where).toBe(`http://127.0.0.1:3100/@${name}`);
      expect(/<title>([^<]*)<\/title>/.exec(body)?.[1] ?? "", where).toContain(`@${name}`);
      expect(metaOf(body, "og:title"), where).toContain(`@${name}`);
      // `/d/` takes the alt of its card file, the site's own line (d/[slug]/opengraph-image.tsx).
      if (door === "/@") expect(metaOf(body, "og:image:alt"), where).toBe(`@${name}`);
      // No structured data of a person: the JSON-LD of the page is the site's own.
      expect(body, where).not.toContain('"@type":"Person"');
      for (const civil of CIVIL_NAMES) expect(body, where).not.toContain(civil);
    }
  });

  test("BR-B2B-067 item 6: a contract that ended keeps the page out of the index", async ({ request }) => {
    const { body } = await html(request, "/@e2e-influencer-encerrado");
    expect(robotsOf(body)).toBe("noindex, nofollow");
  });

  test("and in the sitemap at /@, next to a place", async ({ request }) => {
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).toContain("/@e2e-sem-logo<");
    for (const name of ["e2e.influencer", "e2e-motorista", "e2e-guia", "e2e-influencer-minima"]) {
      expect(sitemap, name).toContain(`<loc>https://www.tuggi.app/@${name}</loc>`);
    }
    expect(sitemap).not.toContain("/d/e2e.influencer<");
  });

  test("BR-B2B-067 item 3: opening credits the partner and counts, by either door", async ({ page, request }) => {
    const before = (await visitsOf(DRIVER_ID)).length;
    await html(request, "/@e2e-motorista");
    await html(request, "/d/e2e-motorista");
    expect((await visitsOf(DRIVER_ID)).slice(before).map((r) => r.via)).toEqual(["at_name", "d_slug"]);

    const posts = capturesOn(page);
    await page.goto("/@e2e.influencer");
    await expect.poll(() => posts.length).toBe(1);
    expect(JSON.parse(posts[0]).partner_id).toBe(INFLUENCER_ID);
  });

  test("BR-B2B-067 item 6: a contract that ended keeps the page and credits nobody", async ({ page }) => {
    const posts = capturesOn(page);
    const res = await openWithoutCredit(page, "/@e2e-influencer-encerrado");
    expect(res?.status()).toBe(200);
    await expect(page.locator("main[data-partner-page='minimal']")).toContainText("@e2e-influencer-encerrado");
    await expectNobodyCredited(page, posts);
    expect(await fingerprintOf(ENDED_INFLUENCER_ID)).toBeNull();
  });
});

test.describe("BR-USUARIO-050 item 2 (#1333): the civil name stays off when the resolver fails or changes its answer", () => {
  test("/d/ of a driver whose resolver call failed: the record's page, without the name and out of the index", async ({ request }) => {
    const { status, body } = await html(request, "/d/e2e-motorista-sem-resolvedor");
    expect(status).toBe(200);
    for (const civil of CIVIL_NAMES) expect(body).not.toContain(civil);
    expect(robotsOf(body)).toContain("noindex");
    const card = await request.get("/d/e2e-motorista-sem-resolvedor/opengraph-image");
    expect(card.status()).toBe(200);
  });

  test("BR-B2B-067 item 2.d: the resolver's kind minimal opens the minimal page by both doors, with the authorized name", async ({ request }) => {
    for (const door of ["/@", "/d/"]) {
      const { status, body } = await html(request, `${door}e2e-influencer-minima`);
      expect(status, door).toBe(200);
      const main = mainOf(body);
      expect(main, door).toContain('data-partner-page="minimal"');
      expect(main).toContain("Clara Viaja");
      expect(main).toContain("@e2e-influencer-minima");
      expect(main).toContain("instagram.com/clara.viaja");
      expect(main).not.toContain(pt.PartnerPage.report);
      for (const civil of CIVIL_NAMES) expect(body, door).not.toContain(civil);
      expect(robotsOf(body)).toBe("index, follow");
      expect(canonicalOf(body)).toBe("http://127.0.0.1:3100/@e2e-influencer-minima");
    }
  });

  test("BR-B2B-067 item 3: the kind minimal page counts by either door", async ({ request }) => {
    const before = (await visitsOf(MINIMAL_INFLUENCER_ID)).length;
    await html(request, "/@e2e-influencer-minima");
    await html(request, "/d/e2e-influencer-minima");
    expect((await visitsOf(MINIMAL_INFLUENCER_ID)).slice(before).map((r) => r.via)).toEqual(["at_name", "d_slug"]);
  });

  test("a page kind the site does not know yet is the minimal page, never a throw nor an unauthorized name", () => {
    const minimal = parsePublicPage({
      state: "page",
      kind: "minimal",
      client_id: "c",
      name: "ana",
      display_name: "Ana Viaja",
      photo_key: "u/f.jpg",
      attributes: true,
      social: { instagram: "ana" },
    });
    expect(minimal).toMatchObject({ kind: "minimal", name: "ana", publishedName: "Ana Viaja", photoKey: "u/f.jpg", attributes: true });

    const unknown = parsePublicPage({
      state: "page",
      kind: "someday",
      client_id: "c",
      name: "ana",
      display_name: "Ana Registro Civil",
      photo_key: "u/f.jpg",
      attributes: false,
    });
    expect(unknown).toMatchObject({ kind: "minimal", name: "ana", publishedName: null, photoKey: null, attributes: false });
    expect(() => parsePublicPage({ state: "page", kind: "someday", name: "ana" })).toThrow();
  });
});

test.describe("BR-B2B-067 item 3: opening attributes like /d/{slug}, only when the page may", () => {
  test("a creator's page captures the first touch for the creator", async ({ page }) => {
    const posts = capturesOn(page);
    await page.goto("/@e2e.criadora");
    await expect.poll(() => posts.length).toBe(1);
    expect(JSON.parse(posts[0]).partner_id).toBe(CREATOR_ID);
    await expect.poll(() => fingerprintOf(CREATOR_ID)).not.toBeNull();
  });

  test("BR-B2B-067 item 6: a client whose contract ended keeps its page and credits nobody", async ({ page }) => {
    const posts = capturesOn(page);
    const res = await openWithoutCredit(page, "/@e2e-encerrado");
    expect(res?.status()).toBe(200);
    await expect(page.locator("main[data-partner-page='client']")).toContainText("Pousada Encerrada");
    await expectNobodyCredited(page, posts);
    expect(await fingerprintOf(ENDED_CLIENT_ID)).toBeNull();
  });
});

test.describe("BR-B2B-067 item 7: each opening counts, and never a robot's", () => {
  test("every render is one visit, by the door it came through, outside any cache", async ({ request }) => {
    const before = (await visitsOf(EMPTY_CREATOR_ID)).length;
    await html(request, "/@e2e-criador-vazio");
    await html(request, "/@e2e-criador-vazio");
    await html(request, "/d/e2e-criador-vazio");
    const rows = (await visitsOf(EMPTY_CREATOR_ID)).slice(before);
    expect(rows.map((r) => r.via)).toEqual(["at_name", "at_name", "d_slug"]);
  });

  test("a client's page counts too, by either door", async ({ request }) => {
    const before = (await visitsOf(CLIENT_ID)).length;
    await html(request, "/@e2e-sem-logo");
    await html(request, "/d/e2e-sem-logo");
    expect((await visitsOf(CLIENT_ID)).slice(before).map((r) => r.via)).toEqual(["at_name", "d_slug"]);
  });

  test("BR-B2B-068 item 2.e: above the ceiling an address stops counting, and the page still opens", async ({ playwright }) => {
    // An address of its own per run: the double keeps its counter while it runs.
    const address = `2001:db8:1141::${Math.floor(Math.random() * 0xffff).toString(16)}`;
    const own = await playwright.request.newContext({
      baseURL: test.info().project.use.baseURL,
      extraHTTPHeaders: { ...visitorHeaders({ country: "BR", address }), "user-agent": PERSON_UA },
    });
    const before = (await visitsOf(EMPTY_CREATOR_ID)).length;
    for (let i = 0; i < PAGE_VISIT_LIMIT_PER_WINDOW + 3; i += 1) {
      const res = await own.get("/@e2e-criador-vazio");
      expect(res.status()).toBe(200);
    }
    expect((await visitsOf(EMPTY_CREATOR_ID)).length - before).toBe(PAGE_VISIT_LIMIT_PER_WINDOW);

    // The ceiling is per page: the same address still counts on another one.
    const clientBefore = (await visitsOf(CLIENT_ID)).length;
    expect((await own.get("/@e2e-sem-logo")).status()).toBe(200);
    expect((await visitsOf(CLIENT_ID)).length - clientBefore).toBe(1);
    await own.dispose();
  });

  test("a declared robot reads the page and is not counted", async ({ request }) => {
    const before = (await visitsOf(EMPTY_CREATOR_ID)).length;
    const { status } = await html(request, "/@e2e-criador-vazio", GOOGLEBOT_UA);
    expect(status).toBe(200);
    await html(request, "/@e2e-criador-vazio", "facebookexternalhit/1.1");
    expect((await visitsOf(EMPTY_CREATOR_ID)).length).toBe(before);
  });
});

test.describe("BR-B2B-068 item 2.e: each opening keeps the UTM of its URL", () => {
  test("the raw tags of the URL, by either door, and the partner's message as any other", async ({ request }) => {
    const before = (await visitsOf(EMPTY_CREATOR_ID)).length;
    await html(request, "/@e2e-criador-vazio?utm_source=Instagram&utm_medium=bio&utm_campaign=Verao%201292");
    await html(request, "/d/e2e-criador-vazio?utm_source=tuggi&utm_medium=partner_message");
    expect((await visitsOf(EMPTY_CREATOR_ID)).slice(before)).toEqual([
      { client_id: EMPTY_CREATOR_ID, via: "at_name", utm_source: "Instagram", utm_medium: "bio", utm_campaign: "Verao 1292" },
      { client_id: EMPTY_CREATOR_ID, via: "d_slug", utm_source: "tuggi", utm_medium: "partner_message", utm_campaign: null },
    ]);
  });

  test("without UTM the three go as null, on a client's page too", async ({ request }) => {
    const before = (await visitsOf(CLIENT_ID)).length;
    await html(request, "/@e2e-sem-logo");
    await html(request, "/d/e2e-sem-logo?utm_source=tuggi_app&utm_medium=share&utm_campaign=");
    expect((await visitsOf(CLIENT_ID)).slice(before)).toEqual([
      { client_id: CLIENT_ID, via: "at_name", utm_source: null, utm_medium: null, utm_campaign: null },
      { client_id: CLIENT_ID, via: "d_slug", utm_source: "tuggi_app", utm_medium: "share", utm_campaign: null },
    ]);
  });
});

test.describe("BR-B2B-068 item 2.f: a tap on the download button counts on the server, and the store opens as before", () => {
  /** Every host outside the site answers empty, and the cookie notice is answered so it covers no button. */
  async function prepare(page: Page) {
    await page.context().route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.fulfill({ status: 204, body: "" }));
    await page.addInitScript((key) => window.localStorage.setItem(key, "true"), CONSENT_KEY);
  }

  /** The URL the tap sent the visitor to: the first request that left the site after it. */
  async function storeRequestOf(page: Page, tap: () => Promise<void>): Promise<string> {
    const [request] = await Promise.all([
      page.context().waitForEvent("request", (req) => /^https:\/\/(play\.google|apps\.apple)\.com\//.test(req.url())),
      tap(),
    ]);
    return request.url();
  }

  async function tapAndFollow(page: Page, path: string, selector: string) {
    await prepare(page);
    await page.goto(path);
    const link = page.locator(selector).first();
    await expect(link).toBeVisible();
    return storeRequestOf(page, () => link.click());
  }

  test("the Play badge of the creator's @ counts by at_name with the UTM, and goes to the Play Store", async ({ page }) => {
    const before = (await tapsOf(EMPTY_CREATOR_ID)).length;
    const storeUrl = await tapAndFollow(
      page,
      "/@e2e-criador-vazio?utm_source=tuggi&utm_medium=partner_message&utm_campaign=teste-1292",
      '[data-testid="partner-page-play-store"]'
    );
    // The Play referrer carries the first touch (BR-B2B-002) and, outside a
    // gated territory, the visit's origin next to it (#1370, BR-USUARIO-033
    // items 5 and 8).
    expect(storeUrl).toMatch(/^https:\/\/play\.google\.com\/store\/apps\/details\?id=[^&]+&referrer=/);
    const referrer = new URL(storeUrl).searchParams.get("referrer") ?? "";
    expect(referrer.split("&").filter((segment) => segment.startsWith("tuggi_click_"))).toHaveLength(1);
    expect(referrer).toMatch(/(^|&)tuggi_click_[0-9a-f-]{36}($|&)/);
    expect(new URLSearchParams(referrer).get("utm_source")).toBe("tuggi");
    expect(new URLSearchParams(referrer).get("utm_content")).toBe("partner");
    await expect.poll(async () => (await tapsOf(EMPTY_CREATOR_ID)).length).toBe(before + 1);
    expect((await tapsOf(EMPTY_CREATOR_ID)).slice(before)).toEqual([
      { client_id: EMPTY_CREATOR_ID, via: "at_name", utm_source: "tuggi", utm_medium: "partner_message", utm_campaign: "teste-1292" },
    ]);
  });

  test("the App Store badge of a client's /d/ counts by d_slug without UTM, and goes to the App Store", async ({ page }) => {
    const before = (await tapsOf(CLIENT_ID)).length;
    const storeUrl = await tapAndFollow(page, "/d/e2e-sem-logo", '[data-testid="partner-page-app-store"]');
    expect(storeUrl).toMatch(/^https:\/\/apps\.apple\.com\//);
    await expect.poll(async () => (await tapsOf(CLIENT_ID)).length).toBe(before + 1);
    expect((await tapsOf(CLIENT_ID)).slice(before)).toEqual([
      { client_id: CLIENT_ID, via: "d_slug", utm_source: null, utm_medium: null, utm_campaign: null },
    ]);
  });

  test("a page that is not a partner's sends no tap", async ({ page }) => {
    const posts: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/api/download-tap")) posts.push(req.url());
    });
    await prepare(page);
    // The plain download page a dead slug gets: its one button opens the store.
    await page.goto("/d/e2e-slug-que-nao-existe");
    const cta = page.getByRole("button", { name: pt.Download.cta });
    await expect(cta).toBeVisible();
    expect(await storeRequestOf(page, () => cta.click())).toMatch(/^https:\/\/play\.google\.com\//);
    await page.waitForTimeout(500);
    expect(posts).toEqual([]);
  });
});

test.describe("BR-B2B-068 item 2.f: the tap route is the only barrier of a public write", () => {
  const tap = (body: unknown, ua = PERSON_UA, address = SPEC_ADDRESS) => ({
    data: typeof body === "string" ? body : JSON.stringify(body),
    headers: { ...visitorHeaders({ country: "BR", address }), "user-agent": ua, "content-type": "text/plain;charset=UTF-8" },
  });

  test("a declared robot is answered and not counted", async ({ request }) => {
    const before = (await tapsOf(EMPTY_CREATOR_ID)).length;
    const body = { clientId: EMPTY_CREATOR_ID, via: "at_name", utm: {} };
    expect((await request.post("/api/download-tap", tap(body, GOOGLEBOT_UA))).status()).toBe(204);
    expect((await request.post("/api/download-tap", tap(body, "facebookexternalhit/1.1"))).status()).toBe(204);
    expect((await request.post("/api/download-tap", tap(body, ""))).status()).toBe(204);
    expect((await tapsOf(EMPTY_CREATOR_ID)).length).toBe(before);
  });

  test("anything but a client uuid, at_name or d_slug and three UTM strings is a 400 that counts nothing", async ({ request }) => {
    const before = (await tapsOf(EMPTY_CREATOR_ID)).length;
    for (const body of [
      "not json",
      [],
      { clientId: "not-a-uuid", via: "at_name" },
      { clientId: EMPTY_CREATOR_ID, via: "home" },
      { clientId: EMPTY_CREATOR_ID, via: "at_name", utm: { utm_campaign: 42 } },
      { clientId: EMPTY_CREATOR_ID, via: "at_name", utm: { utm_campaign: "x".repeat(501) } },
      { clientId: EMPTY_CREATOR_ID, via: "at_name", utm: { utm_source: "x".repeat(2100) } },
    ]) {
      const res = await request.post("/api/download-tap", tap(body));
      expect(res.status(), JSON.stringify(body).slice(0, 80)).toBe(400);
    }
    expect((await tapsOf(EMPTY_CREATOR_ID)).length).toBe(before);
  });

  test("a client the database does not know is a 404", async ({ request }) => {
    const res = await request.post(
      "/api/download-tap",
      tap({ clientId: "00000000-0000-4000-8000-0000000000aa", via: "d_slug" })
    );
    expect(res.status()).toBe(404);
  });

  test("above the ceiling an address stops counting taps of that page, and the visit has its own budget", async ({ request }) => {
    const address = `2001:db8:1292::${Math.floor(Math.random() * 0xffff).toString(16)}`;
    const before = (await tapsOf(EMPTY_CREATOR_ID)).length;
    const body = { clientId: EMPTY_CREATOR_ID, via: "at_name", utm: { utm_campaign: "Teto" } };
    for (let i = 0; i < DOWNLOAD_TAP_LIMIT_PER_WINDOW + 3; i += 1) {
      expect((await request.post("/api/download-tap", tap(body, PERSON_UA, address))).status()).toBe(204);
    }
    expect((await tapsOf(EMPTY_CREATOR_ID)).length - before).toBe(DOWNLOAD_TAP_LIMIT_PER_WINDOW);

    const visitsBefore = (await visitsOf(EMPTY_CREATOR_ID)).length;
    const res = await request.get("/@e2e-criador-vazio", {
      headers: { ...visitorHeaders({ country: "BR", address }), "user-agent": PERSON_UA },
    });
    expect(res.status()).toBe(200);
    expect((await visitsOf(EMPTY_CREATOR_ID)).length - visitsBefore).toBe(1);
  });
});

const HOTEL_ID = "22222222-2222-4222-8222-222222222222";

test.describe("DS-COMPONENTE-110, mockup w02: a hotel or a restaurant in the frame of the one page", () => {
  test("logo, name, seal, description, contacts, welcome audio and the store action are in the server HTML", async ({ request }) => {
    const { status, body } = await html(request, "/@e2e-com-logo");
    expect(status).toBe(200);
    const main = mainOf(body);
    expect(main).toContain('data-partner-page="client"');
    // #1254: the approved logo (BR-B2B-070 item 2) and "by Tuggi" in place of the chip.
    expect(main).toContain('data-testid="partner-logo"');
    expect(main).toContain('data-testid="partner-by-tuggi"');
    expect(main).not.toContain('data-testid="partner-page-chip"');
    expect(main).toContain("Delícias do Vale do Café");
    expect(main).toContain('data-testid="partner-page-verified"');
    // The whole description, collapsed by CSS only: what the Google reads is the partner's whole text.
    expect(main).toContain("became the cuisine you are about to taste.");
    expect(main).toContain('data-testid="partner-contacts"');
    expect(main).toContain("https://delicias.example");
    expect(main).toContain('data-testid="partner-welcome-audio"');
    // A computer's store action is the two badges, with the QR (#1254).
    expect(main).toContain('data-testid="partner-page-app-store"');
    expect(main).toContain("tuggi.app/@e2e-com-logo");
  });

  test("a block without content does not appear: no logo leaves the name alone, no audio and no contacts leave no card", async ({ request }) => {
    const main = mainOf((await html(request, "/@e2e-sem-logo")).body);
    expect(main).not.toContain('data-testid="partner-initial"');
    expect(main).not.toContain('data-testid="partner-logo"');
    expect(main).not.toContain('data-testid="partner-welcome-audio"');
    expect(main).not.toContain('data-testid="partner-contacts"');
    expect(main).toContain('data-testid="partner-page-app-store"');
  });

  test("BR-B2B-002: the hotel's page captures the first touch for the hotel, from its store action", async ({ page }) => {
    const posts = capturesOn(page);
    await page.goto("/@e2e-com-logo");
    await expect.poll(() => posts.length).toBe(1);
    expect(JSON.parse(posts[0]).partner_id).toBe(HOTEL_ID);
  });

  test("the description opens with its control, and the welcome audio card has its final size before the audio loads", async ({ page }) => {
    await page.goto("/@e2e-com-logo");
    const description = page.getByTestId("partner-description");
    const collapsed = (await description.boundingBox())!.height;
    await page.getByRole("button", { name: /^(more|mais)$/i }).click();
    await expect.poll(async () => (await description.boundingBox())!.height).toBeGreaterThan(collapsed);
    await expect(page.getByTestId("partner-welcome-audio").locator("button")).toBeVisible();
  });

  test("DS-COMPONENTE-110 edge case: a coupon keeps today's page, with its redeem block", async ({ page }) => {
    await page.goto("/pt/d/E2EHORAS2");
    await expect(page.getByRole("button", { name: "Copiar código" })).toBeVisible();
    await expect(page.getByTestId("partner-page-chip")).toHaveCount(0);
  });
});

test.describe("DS-COMPONENTE-110, mockup w02, on a phone", () => {
  // The page reads the platform from the request (#1254): a phone is a phone's user agent.
  test.use({ userAgent: IPHONE_UA });

  test("criterion 16: at 390 px the sticky bar waits for the action to leave the screen, and there is no QR", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // The notice answered: while it is open the bar stays away (#1254 §6 item 7, partner-page-first-fold.spec.ts).
    await page.addInitScript(() => window.localStorage.setItem("tuggi_cookie_consent", "false"));
    await page.goto("/@e2e-com-logo");
    await expect(page.getByTestId("app-preview-qr")).toBeHidden();
    const sticky = page.locator("div[aria-hidden]", { has: page.locator("a[href]") }).filter({
      hasText: /Grátis no iPhone e no Android|Free on iPhone and Android/,
    });
    await expect(sticky).toHaveAttribute("aria-hidden", "true");
    await page.evaluate(() => {
      const cta = document.getElementById("partner-cta")!;
      window.scrollTo(0, cta.getBoundingClientRect().bottom + window.scrollY + 10);
    });
    await expect(sticky).toHaveAttribute("aria-hidden", "false");
  });
});

test.describe("DS-COMPONENTE-110, mockup w01: what the route snapshot adds to the creator's page", () => {
  test("an itinerary in the snapshot gets its facts and description; one outside it, only its name", async ({ request }) => {
    const main = mainOf((await html(request, "/@e2e.criadora")).body);
    const cards = main.split('data-testid="creator-route-card"').slice(1);
    expect(cards).toHaveLength(3);
    // The first itinerary of the fixture is a route of the site's snapshot (mock-supabase-server.mjs).
    expect(cards[0]).toContain('data-testid="creator-route-facts"');
    expect(cards[0]).toMatch(/\d+ paradas/);
    expect(cards[0]).toContain('data-testid="creator-route-description"');
    for (const card of cards.slice(1)) {
      expect(card).not.toContain("creator-route-facts");
      expect(card).not.toContain("creator-route-description");
    }
  });

  test("the preview stop carries its number in the itinerary, read from the snapshot's order", async ({ request }) => {
    const main = mainOf((await html(request, "/@e2e.criadora")).body);
    expect(main).toMatch(/data-testid="featured-route-preview"[\s\S]*?Parada 3 · Escadaria da Rua Torta/);
  });

  test("copy §7: the page says the discovered places sentence and credits each one", async ({ request }) => {
    const main = mainOf((await html(request, "/@e2e.criadora")).body);
    expect(main).toContain("Lugares que entraram no Tuggi por este perfil, com a história contada no app.");
    expect(main).toContain("Descoberto por Ana Serra");
  });
});
