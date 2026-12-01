import { test, expect, type APIRequestContext, type Page, type Request } from "@playwright/test";
import { MOCK_SUPABASE_PORT } from "../../playwright.config";
import {
  APP_STORE_PROVIDER_TOKEN,
  APP_STORE_URL,
  PLAY_STORE_URL,
  TUGGI_PARTNER_ID,
  buildAppStoreUrl,
  buildPlayStoreUrl,
  campaignToken,
  originCampaignToken,
  routePlayStoreUrl,
} from "../../src/lib/app-meta";
import {
  INVITE_ORIGIN,
  LANDING_PAGES,
  landingPageOf,
  originColumnsOf,
  originOf,
  pageOwnsItsCapture,
  type ArrivalOrigin,
} from "../../src/lib/arrival-origin";
import { ATTRIBUTION_COOKIE, ATTRIBUTION_IP_PATH, UUID_PATTERN, serializeAttribution } from "../../src/lib/attribution";
import { CAPTURE_LIMIT_PER_WINDOW } from "../../src/lib/attribution-limits";
import { ATTRIBUTION_GATE_ENDPOINT, LEGACY_CONSENT_GRANTED, CONSENT_KEY } from "../../src/lib/consent";
import { invitePlayStoreUrl } from "../../src/lib/referral";
import { appCookieDomain, visitorHeaders } from "./visitor-headers";

/**
 * Where each visit came from, card #1370 (epic #1367).
 *
 *  - `arrivalOrigin()` decides the origin in one place: UTM wins, then the
 *    referrer's host (search engine, social network, any host), then direct;
 *    the invite page is always `tuggi_invite/referral`; the landing page comes
 *    from a closed list.
 *  - Every load from outside the site writes one row with no owner through
 *    `POST /api/attribution` (`captureVisit`), only outside a gated
 *    territory, with or without consent there (BR-USUARIO-033 items 5 and
 *    8), and the same write budget, completed with its IPv4, and
 *    never touching `tuggi_attr`. A soft navigation writes nothing, and the
 *    partner's and the invite's pages keep their own row, never two.
 *  - The store links carry the origin: Play in `referrer` next to the token,
 *    only outside a gated territory (the invite's fixed label always), and
 *    App Store in `pt`/`ct`/`mt` everywhere.
 */

const MOCK_BASE = `http://127.0.0.1:${MOCK_SUPABASE_PORT}`;
const INVITER_ID = "1a2b3c4d-0000-4000-8000-00000000c0de";
const AT = "@pioneer.mystic510";
const PARTNER_PATH = "/d/e2e-com-logo?lang=en";
const PARTNER_ID = "22222222-2222-4222-8222-222222222222";
const CLICK_ID = "3f2c6a1e-9b7d-4c2a-8e51-0d6b9f4a7c13";

const uniqueAddress = () => `198.18.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const uniqueUserAgent = (label: string) => `e2e-visit-${label}-${Math.random().toString(36).slice(2)}`;

const origin = (over: Partial<ArrivalOrigin> = {}): ArrivalOrigin => ({
  origin_source: "google",
  origin_medium: "organic",
  utm_campaign: null,
  landing_page: "home",
  ...over,
});

test.describe("arrivalOrigin, pure — #1370", () => {
  const at = (referrer: string, search = "", pathname = "/pt") =>
    originOf({ search, referrer, pathname, ownHost: "127.0.0.1" });

  test("UTM in the arrival URL wins over the referrer, and keeps the campaign", () => {
    expect(at("https://www.google.com/", "?utm_source=Instagram&utm_medium=story&utm_campaign=Verao")).toEqual({
      origin_source: "Instagram",
      origin_medium: "story",
      utm_campaign: "Verao",
      landing_page: "home",
    });
    // A source without a medium is still the UTM's; a campaign alone is not.
    expect(at("", "?utm_source=newsletter")).toMatchObject({ origin_source: "newsletter", origin_medium: "(not set)" });
    expect(at("https://www.bing.com/", "?utm_campaign=bio")).toMatchObject({
      origin_source: "bing",
      origin_medium: "organic",
      utm_campaign: "bio",
    });
  });

  test("a search engine's host is <engine>/organic", () => {
    for (const [referrer, engine] of [
      ["https://www.google.com.br/", "google"],
      ["https://www.google.com/search?q=buzios", "google"],
      ["https://google.it/", "google"],
      ["android-app://com.google.android.googlequicksearchbox/", "google"],
      ["https://www.bing.com/", "bing"],
      ["https://duckduckgo.com/", "duckduckgo"],
      ["https://search.yahoo.com/", "yahoo"],
      ["https://www.ecosia.org/", "ecosia"],
    ]) {
      expect(at(referrer), referrer).toMatchObject({ origin_source: engine, origin_medium: "organic" });
    }
    // Google's mail is not its search.
    expect(at("https://mail.google.com/")).toMatchObject({ origin_source: "mail.google.com", origin_medium: "referral" });
  });

  test("a social network's host is <network>/social, t.co and x.com both x", () => {
    for (const [referrer, network] of [
      ["https://l.instagram.com/", "instagram"],
      ["android-app://com.instagram.android", "instagram"],
      ["https://m.facebook.com/", "facebook"],
      ["https://lm.facebook.com/l.php", "facebook"],
      ["https://t.co/abc", "x"],
      ["https://x.com/tuggi", "x"],
      ["https://www.linkedin.com/feed/", "linkedin"],
      ["https://www.tiktok.com/", "tiktok"],
      ["https://www.youtube.com/watch", "youtube"],
      ["https://youtu.be/xyz", "youtube"],
      ["https://web.whatsapp.com/", "whatsapp"],
      ["https://br.pinterest.com/", "pinterest"],
    ]) {
      expect(at(referrer), referrer).toMatchObject({ origin_source: network, origin_medium: "social" });
    }
  });

  test("any other host is <host>/referral; no referrer, and our own site, are (direct)/(none)", () => {
    expect(at("https://www.blog.example.org/post?id=1")).toMatchObject({
      origin_source: "blog.example.org",
      origin_medium: "referral",
    });
    for (const referrer of ["", "not a url", "https://www.tuggi.app/pt", "https://tuggi.app/", "http://127.0.0.1:3100/en"]) {
      expect(at(referrer), referrer).toMatchObject({ origin_source: "(direct)", origin_medium: "(none)" });
    }
  });

  test("BR-MONETIZACAO-085 2.g.i: the invite page is tuggi_invite/referral, without UTM and without host", () => {
    expect(at("https://www.google.com/", "?utm_source=instagram&utm_campaign=x", "/c/7K3MQ2")).toEqual(INVITE_ORIGIN);
    expect(INVITE_ORIGIN).toEqual({
      origin_source: "tuggi_invite",
      origin_medium: "referral",
      utm_campaign: null,
      landing_page: "invite",
    });
  });

  test("landing_page comes from the closed list, translated slugs included", () => {
    const cases: Array<[string, string, string?]> = [
      ["/", "home"],
      ["/pt", "home"],
      ["/en/", "home"],
      ["/pt/coverage", "coverage"],
      ["/pt/destinos", "coverage"],
      ["/it/destinazioni", "coverage"],
      ["/en/tours/brazil/buzios", "coverage"],
      ["/d/e2e-com-logo", "partner"],
      ["/@e2e.criadora", "partner"],
      ["/%40e2e.criadora", "partner"],
      ["/download", "other"],
      ["/download", "partner", "?ID=22222222-2222-4222-8222-222222222222"],
      ["/c/7K3MQ2", "invite"],
      ["/r/serra-da-estrela", "route"],
      ["/route/0f0f0f0f-0000-4000-8000-000000000000", "route"],
      ["/pt/novidades", "blog"],
      ["/es/novedades/passes", "blog"],
      ["/en/updates", "blog"],
      ["/pt/trust-center/privacy-policy", "legal"],
      ["/pt/drive", "other"],
      ["/en/technology", "other"],
    ];
    for (const [pathname, landing, search] of cases) {
      expect(landingPageOf(pathname, search), `${pathname}${search ?? ""}`).toBe(landing);
      expect(LANDING_PAGES).toContain(landingPageOf(pathname, search));
    }
  });

  test("the shared links own their capture, every other page leaves it to the layout", () => {
    for (const path of ["/d/x", "/@x", "/download", "/c/x", "/r/x", "/route/x", "/pt/d/x"]) {
      expect(pageOwnsItsCapture(path), path).toBe(true);
    }
    for (const path of ["/", "/pt", "/pt/drive", "/en/coverage", "/pt/novidades/x"]) {
      expect(pageOwnsItsCapture(path), path).toBe(false);
    }
  });

  test("the route accepts an origin only whole, cut to the columns, from the closed list", () => {
    expect(originColumnsOf({ origin_source: " Google ", origin_medium: "organic", landing_page: "home" })).toEqual({
      origin_source: "Google",
      origin_medium: "organic",
      landing_page: "home",
    });
    const long = originColumnsOf({ origin_source: "s".repeat(300), origin_medium: "m".repeat(300), landing_page: "blog" });
    expect(long?.origin_source).toHaveLength(100);
    expect(long?.origin_medium).toHaveLength(32);
    expect(originColumnsOf({ origin_source: "a\u0000b", origin_medium: "c", landing_page: "home" })?.origin_source).toBe("ab");
    for (const bad of [
      {},
      { origin_source: "google", origin_medium: "organic" },
      { origin_source: "google", origin_medium: "organic", landing_page: "admin" },
      { origin_source: "", origin_medium: "organic", landing_page: "home" },
      { origin_source: 42, origin_medium: "organic", landing_page: "home" },
    ]) {
      expect(originColumnsOf(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

test.describe("store links with the origin — #1370", () => {
  test("Play: the referrer carries utm_source, utm_medium, utm_campaign when there is one, and utm_content=<landing>, next to the token", () => {
    const url = new URL(buildPlayStoreUrl(CLICK_ID, origin({ utm_campaign: "Verão 2026", origin_medium: "a&b=c" })));
    const referrer = url.searchParams.get("referrer")!;
    const pairs = new URLSearchParams(referrer);
    expect(pairs.get("utm_source")).toBe("google");
    // A value with & or = stays inside its own pair.
    expect(pairs.get("utm_medium")).toBe("a&b=c");
    expect(pairs.get("utm_campaign")).toBe("Verão 2026");
    expect(pairs.get("utm_content")).toBe("home");
    expect(referrer.split("&")).toContain(`tuggi_click_${CLICK_ID}`);

    // No campaign, no utm_campaign pair.
    expect(new URLSearchParams(new URL(buildPlayStoreUrl(null, origin())).searchParams.get("referrer")!).has("utm_campaign")).toBe(
      false
    );
    // Without origin, today's links exactly.
    expect(buildPlayStoreUrl(null)).toBe(PLAY_STORE_URL);
    expect(buildPlayStoreUrl(CLICK_ID)).toBe(`${PLAY_STORE_URL}&referrer=tuggi_click_${CLICK_ID}`);
  });

  test("the route's Play link keeps tuggi_route and the token, with the origin instead of fixed tags", () => {
    const referrer = new URL(routePlayStoreUrl("serra", CLICK_ID, origin({ landing_page: "route" }))).searchParams.get("referrer")!;
    expect(referrer.split("&")).toEqual([`tuggi_click_${CLICK_ID}`, "utm_source=google", "utm_medium=organic", "utm_content=route", "tuggi_route=serra"]);
    expect(new URL(routePlayStoreUrl("serra")).searchParams.get("referrer")).toBe("tuggi_route=serra");
  });

  test("BR-MONETIZACAO-085 2.e.i: the invite's Play link carries utm_source=tuggi_invite and the invite, never a click token", () => {
    const referrer = new URL(invitePlayStoreUrl(AT)).searchParams.get("referrer")!;
    const pairs = new URLSearchParams(referrer);
    expect(pairs.get("utm_source")).toBe("tuggi_invite");
    expect(pairs.get("utm_medium")).toBe("referral");
    expect(pairs.get("utm_campaign")).toBe("stamps");
    expect(pairs.get("utm_content")).toBe("invite");
    expect(referrer).toContain(`tuggi_invite=${AT}`);
    expect(referrer).not.toContain("tuggi_click_");
  });

  test("security review of #1370, finding 2: the click token is the FIRST segment of the Play referrer", () => {
    const play = new URL(buildPlayStoreUrl(CLICK_ID, origin({ utm_campaign: "verao" }))).searchParams.get("referrer")!;
    expect(play.split("&")[0]).toBe(`tuggi_click_${CLICK_ID}`);
    const route = new URL(routePlayStoreUrl("serra", CLICK_ID, origin())).searchParams.get("referrer")!;
    expect(route.split("&")[0]).toBe(`tuggi_click_${CLICK_ID}`);
  });

  test("security review of #1370, finding 2: a UTM shaped like a token never reaches the Play referrer", () => {
    const forged = "3a3a3a3a-0000-4000-8000-00000000aaaa";
    for (const value of [`tuggi_click_${forged}`, `TUGGI_CLICK_${forged}`, `x-partner_id_${forged}`]) {
      const forgedOrigin = origin({ origin_source: value, origin_medium: value, utm_campaign: value });
      for (const url of [buildPlayStoreUrl(CLICK_ID, forgedOrigin), routePlayStoreUrl("serra", CLICK_ID, forgedOrigin)]) {
        const referrer = new URL(url).searchParams.get("referrer")!;
        expect(referrer.toLowerCase(), value).not.toContain(forged);
        expect(referrer.match(/tuggi_click_[0-9a-f-]{36}/gi), value).toEqual([`tuggi_click_${CLICK_ID}`]);
        expect(new URLSearchParams(referrer).has("utm_source"), value).toBe(false);
        // The landing, which is not the visitor's text, still rides.
        expect(new URLSearchParams(referrer).get("utm_content"), value).toBe("home");
      }
      // Without a click of its own, the link carries no token at all.
      expect(new URL(buildPlayStoreUrl(null, forgedOrigin)).searchParams.get("referrer"), value).toBe("utm_content=home");
    }
  });

  test("BR-USUARIO-032, finding 3: a UTM with @ or 10 digits in a row leaves the Play referrer and the App Store ct", () => {
    for (const value of ["maria@example.com", "21987654321", "tel 5521987654321", "\u0007219876\t54321"]) {
      const personal = origin({ origin_source: value, origin_medium: value, utm_campaign: value });
      const referrer = new URL(buildPlayStoreUrl(CLICK_ID, personal)).searchParams.get("referrer")!;
      expect(referrer.split("&"), value).toEqual([`tuggi_click_${CLICK_ID}`, "utm_content=home"]);
      expect(new URL(buildAppStoreUrl(personal)).searchParams.get("ct"), value).toBe("home");
      expect(campaignToken(value), value).toBeNull();
    }
    // Dropping the dots would join a phone into the ct: the token is tested too.
    expect(campaignToken("2199999.9999")).toBeNull();
    // Nine digits and a plain campaign still ride.
    const ordinary = origin({ origin_source: "bio", origin_medium: "ig", utm_campaign: "verao-219876543" });
    const pairs = new URLSearchParams(new URL(buildPlayStoreUrl(CLICK_ID, ordinary)).searchParams.get("referrer")!);
    expect(pairs.get("utm_campaign")).toBe("verao-219876543");
    expect(new URL(buildAppStoreUrl(ordinary)).searchParams.get("ct")).toBe("bio_home");
  });

  test("App Store: pt, ct=<origin_source>_<landing_page> cut to 40 with the landing kept, and mt=8; without origin, the bare link", () => {
    expect(buildAppStoreUrl(origin())).toBe(`${APP_STORE_URL}?pt=${APP_STORE_PROVIDER_TOKEN}&ct=google_home&mt=8`);
    expect(originCampaignToken(origin({ origin_source: "(direct)", origin_medium: "(none)", landing_page: "partner" }))).toBe(
      "direct_partner"
    );
    expect(originCampaignToken(INVITE_ORIGIN)).toBe("tuggi_invite_invite");
    const long = originCampaignToken(origin({ origin_source: "a-very-long-referring-host.example.org", landing_page: "coverage" }));
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long.endsWith("_coverage")).toBe(true);
    expect(originCampaignToken(origin({ origin_source: "@@@" }))).toBe("home");
    expect(buildAppStoreUrl()).toBe(APP_STORE_URL);
    expect(buildAppStoreUrl(null)).toBe(APP_STORE_URL);
  });
});

type Visitor = { country?: string; address?: string; cookie?: string; userAgent?: string };

function postVisit(request: APIRequestContext, data: Record<string, unknown>, visitor: Visitor = {}) {
  const headers: Record<string, string> = visitorHeaders({
    country: visitor.country ?? "BR",
    address: visitor.address ?? uniqueAddress(),
  });
  if (visitor.cookie) headers.cookie = visitor.cookie;
  if (visitor.userAgent) headers["user-agent"] = visitor.userAgent;
  return request.post("/api/attribution", {
    headers,
    data: {
      user_agent: "e2e-visit",
      language: "pt-BR",
      timezone: "America/Sao_Paulo",
      origin_source: "google",
      origin_medium: "organic",
      landing_page: "home",
      ...data,
    },
  });
}

async function storedRow(request: APIRequestContext, clickId: string) {
  const res = await request.get(`${MOCK_BASE}/__fingerprints?id=${encodeURIComponent(clickId)}`);
  return (await res.json()).row as Record<string, unknown> | null;
}

async function rowsWrittenBy(request: APIRequestContext, userAgent: string) {
  const res = await request.get(`${MOCK_BASE}/__fingerprints?user_agent=${encodeURIComponent(userAgent)}`);
  return (await res.json()).rows as Record<string, unknown>[];
}

const plantsAttributionCookie = (setCookie: string | undefined) =>
  (setCookie ?? "").split(/\n|,(?=\s*\w+=)/).some((c) => c.trim().startsWith(`${ATTRIBUTION_COOKIE}=`));

test.describe("POST /api/attribution, the visit — #1370", () => {
  test("a body with no owner writes one row with no owner, its origin and its raw UTM, and answers 201 { click_id }", async ({
    request,
  }) => {
    const res = await postVisit(request, {
      origin_source: "instagram",
      origin_medium: "story",
      landing_page: "coverage",
      utm_source: "instagram",
      utm_medium: "story",
      utm_campaign: "verao",
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(Object.keys(body)).toEqual(["click_id"]);
    expect(body.click_id).toMatch(UUID_PATTERN);
    expect(plantsAttributionCookie(res.headers()["set-cookie"])).toBe(false);

    const row = await storedRow(request, body.click_id);
    expect(row).toMatchObject({
      origin_source: "instagram",
      origin_medium: "story",
      landing_page: "coverage",
      utm_source: "instagram",
      utm_medium: "story",
      utm_campaign: "verao",
      language: "pt",
      timezone: "America/Sao_Paulo",
      ip_address_v4: null,
    });
    expect(row?.partner_id ?? null).toBeNull();
    expect(row?.inviter_profile_id ?? null).toBeNull();
  });

  test("a partner's first touch in tuggi_attr is neither echoed nor rewritten by a visit", async ({ request }) => {
    const cookie = `${ATTRIBUTION_COOKIE}=${encodeURIComponent(
      serializeAttribution({ partner_id: PARTNER_ID, click_id: CLICK_ID, ts: new Date().toISOString() })
    )}`;
    const res = await postVisit(request, {}, { cookie });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.click_id).not.toBe(CLICK_ID);
    expect(plantsAttributionCookie(res.headers()["set-cookie"])).toBe(false);
    expect((await storedRow(request, body.click_id))?.partner_id ?? null).toBeNull();
  });

  test("BR-USUARIO-033 items 5 and 8: in a gated territory the visit writes nothing, with or without consent; outside it, it does", async ({
    request,
  }) => {
    const userAgent = uniqueUserAgent("gate");
    const refused = await postVisit(request, { user_agent: userAgent }, { country: "PT" });
    expect(refused.status()).toBe(200);
    expect(await refused.json()).toMatchObject({ click_id: null, consent_required: true });
    expect(await rowsWrittenBy(request, userAgent)).toEqual([]);

    const undetermined = await postVisit(request, { user_agent: userAgent }, { country: "" });
    expect(await undetermined.json()).toMatchObject({ click_id: null, consent_required: true });
    expect(await rowsWrittenBy(request, userAgent)).toEqual([]);

    // The single flag of before #1374 named the partner attribution, not the
    // install origin: it does not open the visit (BR-USUARIO-033 item 8.d).
    for (const country of ["PT", ""]) {
      const consented = await postVisit(
        request,
        { user_agent: userAgent },
        { country, cookie: `${CONSENT_KEY}=${LEGACY_CONSENT_GRANTED}` }
      );
      expect(consented.status(), country || "undetermined").toBe(200);
      expect(await consented.json()).toMatchObject({ click_id: null, consent_required: true });
    }
    expect(await rowsWrittenBy(request, userAgent)).toEqual([]);

    // The control: the same body outside the gate is written, with no consent asked.
    const open = await postVisit(request, { user_agent: userAgent }, { country: "BR" });
    expect(open.status()).toBe(201);
    expect(await rowsWrittenBy(request, userAgent)).toHaveLength(1);
  });

  test("BR-USUARIO-033 item 8: a consented partner's row in a gated territory is written without the origin, and keeps its campaign", async ({
    request,
  }) => {
    const partnerId = `13701370-1370-4370-8370-${Math.floor(Math.random() * 0xffffffffffff).toString(16).padStart(12, "0")}`;
    const res = await postVisit(
      request,
      { partner_id: partnerId, landing_page: "partner", utm_source: "instagram", utm_campaign: "bio" },
      { country: "PT", cookie: `${CONSENT_KEY}=${LEGACY_CONSENT_GRANTED}` }
    );
    expect(res.status()).toBe(201);
    const row = await storedRow(request, (await res.json()).click_id);
    expect(row).toMatchObject({ partner_id: partnerId, utm_source: "instagram", utm_campaign: "bio" });
    expect(row?.origin_source ?? null).toBeNull();
    expect(row?.origin_medium ?? null).toBeNull();
    expect(row?.landing_page ?? null).toBeNull();
  });

  test("a visit without a usable origin is a 400 and writes nothing; a declared robot writes nothing either", async ({ request }) => {
    const userAgent = uniqueUserAgent("bad");
    for (const bad of [{ landing_page: "admin" }, { origin_source: "" }, { origin_medium: 7 }]) {
      const res = await postVisit(request, { user_agent: userAgent, ...bad });
      expect(res.status(), JSON.stringify(bad)).toBe(400);
    }
    const robot = await postVisit(request, { user_agent: userAgent }, { userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)" });
    expect(robot.status()).toBe(200);
    expect(await robot.json()).toEqual({ click_id: null });
    expect(await rowsWrittenBy(request, userAgent)).toEqual([]);
  });

  test("the visit spends the partner capture's write budget", async ({ request }) => {
    const address = uniqueAddress();
    for (let i = 0; i < CAPTURE_LIMIT_PER_WINDOW; i++) {
      expect((await postVisit(request, {}, { address })).status(), `attempt ${i + 1}`).toBe(201);
    }
    const refused = await postVisit(request, {}, { address });
    expect(refused.status()).toBe(429);
    expect(await refused.json()).toMatchObject({ error: "too_many_captures" });
  });

  test("the partner's row carries the page's origin", async ({ request }) => {
    const partnerId = `13701370-1370-4370-8370-${Math.floor(Math.random() * 0xffffffffffff).toString(16).padStart(12, "0")}`;
    const res = await postVisit(request, { partner_id: partnerId, landing_page: "partner", utm_campaign: "bio" });
    expect(res.status()).toBe(201);
    const row = await storedRow(request, (await res.json()).click_id);
    expect(row).toMatchObject({
      partner_id: partnerId,
      origin_source: "google",
      origin_medium: "organic",
      landing_page: "partner",
      utm_campaign: "bio",
    });

  });

  test("a partner's row with a malformed origin is written without it, never refused", async ({ request }) => {
    const other = `13701370-1370-4370-8370-${Math.floor(Math.random() * 0xffffffffffff).toString(16).padStart(12, "0")}`;
    const malformed = await postVisit(request, { partner_id: other, landing_page: "nowhere" });
    expect(malformed.status()).toBe(201);
    const bare = await storedRow(request, (await malformed.json()).click_id);
    expect(bare?.partner_id).toBe(other);
    expect(bare?.origin_source ?? null).toBeNull();
  });

  test("a database without the origin columns (PGRST204) still writes the partner's click, bare", async ({ request }) => {
    const partnerId = `13701370-1370-4370-8370-${Math.floor(Math.random() * 0xffffffffffff).toString(16).padStart(12, "0")}`;
    const res = await postVisit(request, { partner_id: partnerId, origin_source: "e2e-origin-column-missing", landing_page: "partner" });
    expect(res.status()).toBe(201);
    const row = await storedRow(request, (await res.json()).click_id);
    expect(row?.partner_id).toBe(partnerId);
    expect(row?.origin_source ?? null).toBeNull();
  });

  test("BR-MONETIZACAO-085 2.g.i: the invite's row is tuggi_invite/referral/invite whatever the body says, and without UTM", async ({
    request,
  }) => {
    const res = await postVisit(request, {
      invite: AT,
      origin_source: "facebook",
      origin_medium: "social",
      landing_page: "home",
      utm_source: "facebook",
    });
    expect(res.status()).toBe(201);
    const row = await storedRow(request, (await res.json()).click_id);
    expect(row).toMatchObject({
      inviter_profile_id: INVITER_ID,
      origin_source: "tuggi_invite",
      origin_medium: "referral",
      landing_page: "invite",
    });
    expect(row?.utm_source ?? null).toBeNull();
  });
});

const isCapture = (req: Request) => new URL(req.url()).pathname === "/api/attribution" && req.method() === "POST";

/** Every capture the page sends, and every IPv4 complement, answered as the function does. */
async function watch(page: Page, country = "BR") {
  await page.setExtraHTTPHeaders(visitorHeaders({ country, address: uniqueAddress() }));
  const captures: Request[] = [];
  const complements: Request[] = [];
  page.on("request", (req) => {
    if (isCapture(req)) captures.push(req);
  });
  await page.route(`**${ATTRIBUTION_IP_PATH}`, (route) => {
    complements.push(route.request());
    return route.fulfill({ status: 204 });
  });
  return { captures, complements };
}

/** The load is settled: hydrated, the capture (if any) answered, and a beat for a second one that must not come. */
async function settle(page: Page) {
  await page.waitForLoadState("load");
  await page.waitForTimeout(2500);
}

async function playReferrer(page: Page, scope: string) {
  const href = await page.locator(`${scope} a[href^="https://play.google.com/"]`).first().getAttribute("href");
  return new URLSearchParams(new URL(href!).searchParams.get("referrer") ?? "");
}

test.describe("the page captures its visit — #1370", () => {
  for (const { label, path, referer, source, medium } of [
    { label: "UTM", path: "/pt?utm_source=instagram&utm_medium=story&utm_campaign=verao", referer: "https://www.google.com/", source: "instagram", medium: "story" },
    { label: "search engine", path: "/pt", referer: "https://www.google.com.br/", source: "google", medium: "organic" },
    { label: "social network", path: "/pt", referer: "https://l.instagram.com/", source: "instagram", medium: "social" },
    { label: "any host", path: "/pt", referer: "https://blog.example.org/post", source: "blog.example.org", medium: "referral" },
    { label: "direct", path: "/pt", referer: undefined, source: "(direct)", medium: "(none)" },
  ]) {
    test(`origin by ${label}: one visit row with it, the IPv4 complement, and the store links carry it`, async ({ page, request }) => {
      const { captures, complements } = await watch(page);
      await page.goto(path, referer ? { referer } : undefined);
      await expect.poll(() => captures.length).toBe(1);
      await settle(page);
      expect(captures).toHaveLength(1);

      const sent = captures[0].postDataJSON();
      expect(sent).not.toHaveProperty("partner_id");
      expect(sent).not.toHaveProperty("invite");
      expect(sent).toMatchObject({ origin_source: source, origin_medium: medium, landing_page: "home" });

      const answer = await (await captures[0].response())!.json();
      expect(answer.click_id).toMatch(UUID_PATTERN);
      expect(await storedRow(request, answer.click_id)).toMatchObject({ origin_source: source, origin_medium: medium, landing_page: "home" });
      await expect.poll(() => complements.length).toBe(1);
      expect(complements[0].postDataJSON()).toEqual({ click_id: answer.click_id });

      const play = await playReferrer(page, "footer");
      expect(play.get("utm_source")).toBe(source);
      expect(play.get("utm_medium")).toBe(medium);
      expect(play.get("utm_content")).toBe("home");
      expect(play.get("utm_campaign")).toBe(label === "UTM" ? "verao" : null);
      const appStore = await page.locator('footer a[href^="https://apps.apple.com/"]').first().getAttribute("href");
      expect(new URL(appStore!).searchParams.get("ct")).toBe(originCampaignToken({ origin_source: source, origin_medium: medium, utm_campaign: null, landing_page: "home" }));
      expect(new URL(appStore!).searchParams.get("pt")).toBe(APP_STORE_PROVIDER_TOKEN);

      // Nothing on the device: no cookie of ours, nothing in storage.
      expect((await page.context().cookies()).some((c) => c.name === ATTRIBUTION_COOKIE)).toBe(false);
      const storage = await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]);
      expect(storage.filter((key) => /origin|arrival|utm|referr/i.test(key))).toEqual([]);
    });
  }

  test("a soft navigation inside the site writes nothing, and a reload from our own page writes nothing", async ({ page, baseURL }) => {
    const { captures } = await watch(page);
    await page.goto("/pt", { referer: "https://www.google.com/" });
    await expect.poll(() => captures.length).toBe(1);
    await settle(page);

    const link = page.locator('header a[href^="/pt/"]').first();
    const before = page.url();
    await link.click();
    await expect.poll(() => page.url()).not.toBe(before);
    await settle(page);
    expect(captures).toHaveLength(1);
    // The origin survived the soft navigation, in memory.
    expect((await playReferrer(page, "footer")).get("utm_source")).toBe("google");

    await page.goto("/pt", { referer: `${baseURL}/pt/drive` });
    await settle(page);
    expect(captures).toHaveLength(1);
  });

  test("the partner page keeps its own row, with the origin, and never a second one", async ({ page, request }) => {
    const { captures } = await watch(page);
    await page.goto(PARTNER_PATH, { referer: "https://www.google.com/" });
    await expect.poll(() => captures.length).toBe(1);
    await settle(page);
    expect(captures).toHaveLength(1);
    const sent = captures[0].postDataJSON();
    expect(sent).toMatchObject({ partner_id: PARTNER_ID, origin_source: "google", origin_medium: "organic", landing_page: "partner" });
    const answer = await (await captures[0].response())!.json();
    expect(await storedRow(request, answer.click_id)).toMatchObject({ partner_id: PARTNER_ID, landing_page: "partner" });
  });

  test("the internal Tuggi client's page writes the visit instead, once", async ({ page }) => {
    const { captures } = await watch(page);
    await page.goto("/d/tuggi?lang=en", { referer: "https://www.bing.com/" });
    await expect.poll(() => captures.length).toBe(1);
    await settle(page);
    expect(captures).toHaveLength(1);
    const sent = captures[0].postDataJSON();
    expect(sent.partner_id).toBeUndefined();
    expect(sent).toMatchObject({ origin_source: "bing", landing_page: "partner" });
    expect(sent.partner_id).not.toBe(TUGGI_PARTNER_ID);
  });

  test("the invite page keeps its own row, tuggi_invite/referral, and every store link of the page says so", async ({ page, request }) => {
    const { captures } = await watch(page);
    await page.goto(`/${AT}`, { referer: "https://www.google.com/" });
    await expect.poll(() => captures.length).toBe(1);
    await settle(page);
    expect(captures).toHaveLength(1);
    const sent = captures[0].postDataJSON();
    expect(sent.invite).toBe(AT);
    expect(sent).not.toHaveProperty("origin_source");
    expect(sent).not.toHaveProperty("utm_source");
    const answer = await (await captures[0].response())!.json();
    expect(await storedRow(request, answer.click_id)).toMatchObject({ inviter_profile_id: INVITER_ID, origin_source: "tuggi_invite" });

    for (const scope of ['[data-testid="referral-stores"]', "footer"]) {
      const play = await playReferrer(page, scope);
      expect(play.get("utm_source"), scope).toBe("tuggi_invite");
      expect(play.get("utm_content"), scope).toBe("invite");
    }
    const appStore = await page.getByTestId("referral-stores").locator('a[href^="https://apps.apple.com/"]').first().getAttribute("href");
    expect(new URL(appStore!).searchParams.get("ct")).toBe("tuggi_invite_invite");
  });

  for (const consented of [false, true]) {
    test(`BR-USUARIO-033 items 5 and 8: in a gated territory ${consented ? "with" : "without"} consent the page sends no visit, the Play link goes without origin and the ct stays`, async ({
      page,
    }) => {
      if (consented) {
        await page.context().addCookies([{ name: CONSENT_KEY, value: LEGACY_CONSENT_GRANTED, domain: appCookieDomain(), path: "/" }]);
      }
      const { captures, complements } = await watch(page, "PT");
      const verdict = page.waitForResponse((res) => new URL(res.url()).pathname === ATTRIBUTION_GATE_ENDPOINT);
      await page.goto("/pt", { referer: "https://www.google.com/" });
      expect(await (await verdict).json()).toEqual({ allowed: consented, originAllowed: false, gated: true });
      await settle(page);
      expect(captures).toHaveLength(0);
      expect(complements).toHaveLength(0);

      const play = await playReferrer(page, "footer");
      for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content"]) expect(play.get(key), key).toBeNull();
      const appStore = await page.locator('footer a[href^="https://apps.apple.com/"]').first().getAttribute("href");
      expect(new URL(appStore!).searchParams.get("ct")).toBe("google_home");
    });
  }

  test("BR-USUARIO-033 item 5: in a gated territory with consent the invite page keeps its fixed label in every Play link, and its ct", async ({
    page,
  }) => {
    await page.context().addCookies([{ name: CONSENT_KEY, value: LEGACY_CONSENT_GRANTED, domain: appCookieDomain(), path: "/" }]);
    const { captures } = await watch(page, "PT");
    const verdict = page.waitForResponse((res) => new URL(res.url()).pathname === ATTRIBUTION_GATE_ENDPOINT);
    await page.goto(`/${AT}`, { referer: "https://www.google.com/" });
    expect(await (await verdict).json()).toEqual({ allowed: true, originAllowed: false, gated: true });
    await settle(page);
    // The invite's own click, the one capture of the page: never a visit.
    expect(captures).toHaveLength(1);
    expect(captures[0].postDataJSON().invite).toBe(AT);

    for (const scope of ['[data-testid="referral-stores"]', "footer"]) {
      const play = await playReferrer(page, scope);
      expect(play.get("utm_source"), scope).toBe("tuggi_invite");
      expect(play.get("utm_medium"), scope).toBe("referral");
      expect(play.get("utm_content"), scope).toBe("invite");
    }
    expect((await playReferrer(page, '[data-testid="referral-stores"]')).get("tuggi_invite")).toBe(AT);
    const appStore = await page.getByTestId("referral-stores").locator('a[href^="https://apps.apple.com/"]').first().getAttribute("href");
    expect(new URL(appStore!).searchParams.get("ct")).toBe("tuggi_invite_invite");
  });
});
