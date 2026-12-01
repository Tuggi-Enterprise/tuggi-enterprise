import { test, expect, type APIRequestContext, type Page, type Request } from "@playwright/test";
import { MOCK_SUPABASE_PORT } from "../../playwright.config";
import {
  ATTRIBUTION_COOKIE,
  ATTRIBUTION_IP_PATH,
  UUID_PATTERN,
  serializeAttribution,
} from "../../src/lib/attribution";
import { CAPTURE_LIMIT_PER_WINDOW } from "../../src/lib/attribution-limits";
import { LEGACY_CONSENT_GRANTED, CONSENT_KEY } from "../../src/lib/consent";
import { visitorHeaders } from "./visitor-headers";

/**
 * The click of the invite page, card #1365 (epic #1362).
 *
 * The invite page (`/@nome` without a page, `/c/<code>`) posts the invite as it
 * shows it to `/api/attribution`, and the route writes one row in
 * `drive.click_fingerprints` owned by the account that invited, resolved on the
 * server. The app uses that row to suggest the @ to a friend who installed
 * without pasting it. What this file proves:
 *
 *  - by @ and by code the row is the inviter's, and the answer carries neither
 *    the account nor a partner (BR-B2B-037 item 6.b, BR-USUARIO-042);
 *  - an invite that is nobody's, a name that has a partner page and a lookup
 *    without the function write nothing, and answer exactly like an invite
 *    that wrote (BR-B2B-037 items 6.a, 6.c and 6.d);
 *  - the invite's row carries no campaign (BR-MONETIZACAO-085 item 2.g.i);
 *  - the consent gate and the write budget are the partner capture's
 *    (BR-USUARIO-033, contract §10; `attribution-limits.ts`);
 *  - `tuggi_attr` is neither read nor written (BR-B2B-037 item 6.c);
 *  - the page posts the invite, completes its own row with the IPv4, and its
 *    Play link keeps the invite without a click token.
 *
 * The account behind an invite is the double's answer to
 * `drive.invite_click_owner_v1` (`mock-supabase-server.mjs`).
 */

const MOCK_BASE = `http://127.0.0.1:${MOCK_SUPABASE_PORT}`;
/** The inviter of the fixtures `7K3MQ2` and `@PioneerMystic510`, as the double answers it. */
const INVITER_ID = "1a2b3c4d-0000-4000-8000-00000000c0de";
const CODE = "7K3MQ2";
const AT = "@pioneer.mystic510";

const uniqueAddress = () =>
  `198.19.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;

const uniquePartnerId = () =>
  `13651365-1365-4365-8365-${Math.floor(Math.random() * 0xffffffffffff)
    .toString(16)
    .padStart(12, "0")}`;

type Visitor = { country?: string; address?: string; cookie?: string };

function postClick(request: APIRequestContext, data: Record<string, unknown>, visitor: Visitor = {}) {
  const headers = visitorHeaders({ country: visitor.country ?? "BR", address: visitor.address ?? uniqueAddress() });
  return request.post("/api/attribution", {
    headers: visitor.cookie ? { ...headers, cookie: visitor.cookie } : headers,
    data: { user_agent: "e2e-invite-click", language: "pt-BR", timezone: "America/Sao_Paulo", ...data },
  });
}

async function storedRow(request: APIRequestContext, clickId: string) {
  const res = await request.get(`${MOCK_BASE}/__fingerprints?id=${encodeURIComponent(clickId)}`);
  expect(res.ok()).toBe(true);
  return (await res.json()).row as Record<string, unknown> | null;
}

/** Every row written with this user agent: how a spec proves a request wrote nothing. */
async function rowsWrittenBy(request: APIRequestContext, userAgent: string) {
  const res = await request.get(`${MOCK_BASE}/__fingerprints?user_agent=${encodeURIComponent(userAgent)}`);
  expect(res.ok()).toBe(true);
  return (await res.json()).rows as Record<string, unknown>[];
}

const uniqueUserAgent = (label: string) => `e2e-invite-click-${label}-${Math.random().toString(36).slice(2)}`;

/** The function the double answers as missing (PGRST202), `mock-supabase-server.mjs`. */
const FUNCTION_MISSING_CODE = "XPGRST";

async function inviteOwnerLookups(request: APIRequestContext): Promise<string[]> {
  const res = await request.get(`${MOCK_BASE}/__invite-owner-lookups`);
  expect(res.ok()).toBe(true);
  return res.json();
}

const plantsAttributionCookie = (setCookie: string | undefined) =>
  (setCookie ?? "").split(/\n|,(?=\s*\w+=)/).some((c) => c.trim().startsWith(`${ATTRIBUTION_COOKIE}=`));

test.describe("POST /api/attribution with an invite — #1365", () => {
  test("BR-B2B-037 6.b, BR-MONETIZACAO-085 2.g.i: an invite by @ writes one row owned by the account that invited, with no partner and no campaign", async ({
    request,
  }) => {
    const res = await postClick(request, {
      invite: AT,
      utm_source: "instagram",
      utm_medium: "story",
      utm_campaign: "summer",
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    // The click id and nothing else: no account id, no partner (BR-USUARIO-042).
    expect(Object.keys(body)).toEqual(["click_id"]);
    expect(body.click_id).toMatch(UUID_PATTERN);
    expect(plantsAttributionCookie(res.headers()["set-cookie"])).toBe(false);

    const row = await storedRow(request, body.click_id);
    expect(row).toMatchObject({
      inviter_profile_id: INVITER_ID,
      language: "pt",
      timezone: "America/Sao_Paulo",
      ip_address_v4: null,
    });
    expect(row?.partner_id ?? null).toBeNull();
    // The body carried a campaign; the invite's row keeps none (2.g.i: without the UTM).
    for (const column of ["utm_source", "utm_medium", "utm_campaign"]) {
      expect(row?.[column] ?? null, column).toBeNull();
    }
  });

  test("BR-MONETIZACAO-085 2.b: an invite by code is the inviter's too, typed in any case", async ({ request }) => {
    for (const invite of [CODE, CODE.toLowerCase()]) {
      const res = await postClick(request, { invite });
      expect(res.status(), invite).toBe(201);
      const { click_id } = await res.json();
      expect((await storedRow(request, click_id))?.inviter_profile_id).toBe(INVITER_ID);
    }
  });

  test("BR-B2B-037 6.d, BR-MONETIZACAO-085 2.g.i: an invite that is nobody's writes nothing and answers exactly like one that wrote", async ({
    request,
  }) => {
    const owned = await postClick(request, { invite: CODE });
    const ownedBody = await owned.json();

    const nobody = ["@nobody.at.all", "ZZZZZZ", "not an invite", "", 42, `@${"a".repeat(100)}`];
    const ids = new Set<string>([ownedBody.click_id]);
    for (const invite of nobody) {
      const userAgent = uniqueUserAgent("nobody");
      const res = await postClick(request, { invite, user_agent: userAgent });
      // Same code, same shape, a valid id: nothing tells this answer from the owned one.
      expect(res.status(), String(invite)).toBe(owned.status());
      expect(res.headers()["content-type"], String(invite)).toBe(owned.headers()["content-type"]);
      const body = await res.json();
      expect(Object.keys(body), String(invite)).toEqual(Object.keys(ownedBody));
      expect(body.click_id, String(invite)).toMatch(UUID_PATTERN);
      // A fresh id each time, never one that names a row.
      expect(ids.has(body.click_id), String(invite)).toBe(false);
      ids.add(body.click_id);
      expect(await storedRow(request, body.click_id), String(invite)).toBeNull();
      expect(await rowsWrittenBy(request, userAgent), String(invite)).toEqual([]);
    }
    // What can never be a code or an @ is not even asked about.
    const asked = await inviteOwnerLookups(request);
    expect(asked).toContain("@nobody.at.all");
    expect(asked).toContain("ZZZZZZ");
    expect(asked.some((input) => input.includes("not an invite") || input.includes("aaaaa"))).toBe(false);
  });

  test("BR-B2B-037 6.c and 6.d: a name with a partner page never writes an invite, the account is not even asked for, and the answer is the same", async ({
    request,
  }) => {
    const userAgent = uniqueUserAgent("partner-page");
    const res = await postClick(request, { invite: "@e2e.criadora", user_agent: userAgent });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(Object.keys(body)).toEqual(["click_id"]);
    expect(body.click_id).toMatch(UUID_PATTERN);
    expect(await rowsWrittenBy(request, userAgent)).toEqual([]);
    expect(await inviteOwnerLookups(request)).not.toContain("@e2e.criadora");
  });

  test("BR-B2B-037 6.d: without the database function (PGRST202) nothing is written and the answer is still a click", async ({
    request,
  }) => {
    const userAgent = uniqueUserAgent("function-missing");
    const res = await postClick(request, { invite: FUNCTION_MISSING_CODE, user_agent: userAgent });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(Object.keys(body)).toEqual(["click_id"]);
    expect(body.click_id).toMatch(UUID_PATTERN);
    expect(await storedRow(request, body.click_id)).toBeNull();
    expect(await rowsWrittenBy(request, userAgent)).toEqual([]);
    expect(await inviteOwnerLookups(request)).toContain(FUNCTION_MISSING_CODE);
  });

  test("BR-B2B-037 6.d: control characters in the body are cleaned, and the answer is the same with and without an owner", async ({
    request,
  }) => {
    // Postgres refuses NUL in `text` (22P05): before the cleaning, the owned
    // invite answered 500 here and the unowned one 201.
    const label = uniqueUserAgent("nul");
    const owned = await postClick(request, {
      invite: AT,
      user_agent: `${label}\u0000\u0007`,
      timezone: "America/Sao_Paulo\u0000",
    });
    const nobody = await postClick(request, { invite: "@nobody.at.all", user_agent: `${label}\u0000` });
    expect(owned.status()).toBe(201);
    expect(nobody.status()).toBe(owned.status());
    const ownedBody = await owned.json();
    const nobodyBody = await nobody.json();
    expect(Object.keys(nobodyBody)).toEqual(Object.keys(ownedBody));
    expect(ownedBody.click_id).toMatch(UUID_PATTERN);
    expect(nobodyBody.click_id).toMatch(UUID_PATTERN);

    // The owned row is written, clean; the unowned one writes nothing.
    expect(await storedRow(request, ownedBody.click_id)).toMatchObject({
      inviter_profile_id: INVITER_ID,
      user_agent: label,
      timezone: "America/Sao_Paulo",
    });
    expect(await rowsWrittenBy(request, label)).toHaveLength(1);

    // The partner's capture is cleaned by the same reading, so it writes instead of a 500.
    const partner = await postClick(request, { partner_id: uniquePartnerId(), user_agent: `${label}-partner\u0000` });
    expect(partner.status()).toBe(201);
    expect((await storedRow(request, (await partner.json()).click_id))?.user_agent).toBe(`${label}-partner`);
  });

  test("BR-B2B-037 6.d: when the database refuses the invite's row, the answer is still the one of an invite that wrote", async ({
    request,
  }) => {
    // The double refuses this user agent as Postgres refuses a NUL (22P05),
    // after the owner is known (`mock-supabase-server.mjs`).
    const userAgent = `e2e-insert-refused-${Math.random().toString(36).slice(2)}`;
    const reference = await postClick(request, { invite: CODE });
    const referenceBody = await reference.json();

    for (const invite of [AT, CODE, "@nobody.at.all"]) {
      const res = await postClick(request, { invite, user_agent: userAgent });
      expect(res.status(), invite).toBe(reference.status());
      expect(res.headers()["content-type"], invite).toBe(reference.headers()["content-type"]);
      const body = await res.json();
      expect(Object.keys(body), invite).toEqual(Object.keys(referenceBody));
      expect(body.click_id, invite).toMatch(UUID_PATTERN);
      expect(await storedRow(request, body.click_id), invite).toBeNull();
    }
    expect(await rowsWrittenBy(request, userAgent)).toEqual([]);
  });

  test("BR-B2B-037 6.c: a body naming an invite and a partner is refused", async ({ request }) => {
    const res = await postClick(request, { invite: AT, partner_id: uniquePartnerId() });
    expect(res.status()).toBe(400);
  });

  test("BR-USUARIO-033: without consent in a gated territory nothing is resolved or written; with it, the click is", async ({
    request,
  }) => {
    // A spelling no other test sends, so the lookup log can prove nobody was asked.
    const invite = "@Pioneer_Mystic510";
    const refused = await postClick(request, { invite }, { country: "PT" });
    expect(refused.status()).toBe(200);
    expect(await refused.json()).toMatchObject({ click_id: null, consent_required: true });
    expect(await inviteOwnerLookups(request)).not.toContain(invite);

    const consented = await postClick(request, { invite }, { country: "PT", cookie: `${CONSENT_KEY}=${LEGACY_CONSENT_GRANTED}` });
    expect(consented.status()).toBe(201);
    const { click_id } = await consented.json();
    expect((await storedRow(request, click_id))?.inviter_profile_id).toBe(INVITER_ID);
  });

  test("BR-B2B-037 6.c: a partner's first touch in tuggi_attr is neither echoed nor rewritten by an invite", async ({
    request,
  }) => {
    const partnerClick = "0f0f0f0f-1365-4365-8365-0f0f0f0f0f0f";
    const partnerCookie = `${ATTRIBUTION_COOKIE}=${encodeURIComponent(
      serializeAttribution({ partner_id: uniquePartnerId(), click_id: partnerClick, ts: new Date().toISOString() })
    )}`;
    const res = await postClick(request, { invite: AT }, { cookie: partnerCookie });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(Object.keys(body)).toEqual(["click_id"]);
    expect(body.click_id).not.toBe(partnerClick);
    expect(plantsAttributionCookie(res.headers()["set-cookie"])).toBe(false);
    expect((await storedRow(request, body.click_id))?.inviter_profile_id).toBe(INVITER_ID);
  });

  test("the invite spends the partner capture's write budget, counted before the invite is trusted", async ({ request }) => {
    const address = uniqueAddress();
    for (let i = 0; i < CAPTURE_LIMIT_PER_WINDOW; i++) {
      const res = await postClick(request, { invite: "ZZZZZZ" }, { address });
      expect(res.status(), `attempt ${i + 1}`).toBe(201);
    }
    const refused = await postClick(request, { invite: AT }, { address });
    expect(refused.status()).toBe(429);
    expect(await refused.json()).toMatchObject({ error: "too_many_captures" });

    // One budget: the partner capture of the same address is refused as well.
    const partner = await postClick(request, { partner_id: uniquePartnerId() }, { address });
    expect(partner.status()).toBe(429);
  });
});

/** Every complement the page tried to send, answered the way the function does. */
async function recordComplements(page: Page): Promise<Request[]> {
  const sent: Request[] = [];
  await page.route(`**${ATTRIBUTION_IP_PATH}`, (route) => {
    sent.push(route.request());
    return route.fulfill({ status: 204 });
  });
  return sent;
}

const isCapture = (req: Request) => new URL(req.url()).pathname === "/api/attribution" && req.method() === "POST";

test.describe("the invite page records its click — #1365", () => {
  test.use({ extraHTTPHeaders: visitorHeaders({ address: "198.51.100.136", country: "BR" }) });

  test("BR-B2B-037 6.b: the @ page posts the invite as it shows it, with no partner, and completes its own row with the IPv4", async ({
    page,
  }) => {
    const complements = await recordComplements(page);
    const [capture] = await Promise.all([page.waitForRequest(isCapture), page.goto(`/${AT}`)]);
    const sent = capture.postDataJSON();
    expect(sent.invite).toBe(AT);
    expect(sent).not.toHaveProperty("partner_id");

    const answer = await (await capture.response())!.json();
    expect(answer.click_id).toMatch(UUID_PATTERN);
    await expect.poll(() => complements.length).toBe(1);
    expect(complements[0].postDataJSON()).toEqual({ click_id: answer.click_id });

    // Nothing of the partner's first touch was planted by the invite.
    const cookies = await page.context().cookies();
    expect(cookies.some((c) => c.name === ATTRIBUTION_COOKIE)).toBe(false);
  });

  test("BR-MONETIZACAO-085 2.b: /c/<code> posts the code, and the inactive page posts nothing", async ({ page }) => {
    const [capture] = await Promise.all([page.waitForRequest(isCapture), page.goto(`/c/${CODE}`)]);
    expect(capture.postDataJSON().invite).toBe(CODE);

    const posted: Request[] = [];
    page.on("request", (req) => {
      if (isCapture(req)) posted.push(req);
    });
    await page.goto("/c/ZZZZZZ");
    await page.waitForLoadState("networkidle");
    expect(posted).toEqual([]);
  });

  test("BR-MONETIZACAO-085 2.e.i and 2.g.i: after the click is recorded, the Play link carries only the invite, never a click token", async ({
    page,
    baseURL,
  }) => {
    // The hardest case: this browser also holds a partner's first touch, so a
    // click id is at hand. The app in the field up to 3.2.0 reads a
    // `tuggi_click_` before `tuggi_invite` and would fill the @ with the token,
    // and it has no OTA (#1365).
    await page.context().addCookies([
      {
        name: ATTRIBUTION_COOKIE,
        value: encodeURIComponent(
          serializeAttribution({
            partner_id: uniquePartnerId(),
            click_id: "0f0f0f0f-1365-4365-8365-0f0f0f0f0f0e",
            ts: new Date().toISOString(),
          })
        ),
        url: baseURL!,
      },
    ]);

    for (const [path, shown] of [
      [`/${AT}`, AT],
      [`/c/${CODE}`, CODE],
      ["/@nobody.at.all", "@nobody.at.all"],
    ]) {
      const [capture] = await Promise.all([page.waitForRequest(isCapture), page.goto(path)]);
      const answer = await capture.response();
      expect(answer!.status(), path).toBe(201);
      const { click_id } = await answer!.json();

      const play = await page
        .getByTestId("referral-stores")
        .locator('a[href^="https://play.google.com/"]')
        .getAttribute("href");
      const referrer = new URL(play!).searchParams.get("referrer") ?? "";
      expect(new URLSearchParams(referrer).get("tuggi_invite"), path).toBe(shown);
      expect(referrer, path).not.toContain("tuggi_click_");
      expect(referrer, path).not.toContain(click_id);
    }
  });
});
