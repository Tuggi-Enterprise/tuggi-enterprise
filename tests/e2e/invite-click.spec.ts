import { test, expect, type APIRequestContext, type Page, type Request } from "@playwright/test";
import { MOCK_SUPABASE_PORT } from "../../playwright.config";
import {
  ATTRIBUTION_COOKIE,
  ATTRIBUTION_IP_PATH,
  UUID_PATTERN,
  serializeAttribution,
} from "../../src/lib/attribution";
import { CAPTURE_LIMIT_PER_WINDOW } from "../../src/lib/attribution-limits";
import { CONSENT_GRANTED, CONSENT_KEY } from "../../src/lib/consent";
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
 *  - an invite that is nobody's, and a name that has a partner page, write
 *    nothing (BR-B2B-037 items 6.a and 6.c);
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

async function inviteOwnerLookups(request: APIRequestContext): Promise<string[]> {
  const res = await request.get(`${MOCK_BASE}/__invite-owner-lookups`);
  expect(res.ok()).toBe(true);
  return res.json();
}

const plantsAttributionCookie = (setCookie: string | undefined) =>
  (setCookie ?? "").split(/\n|,(?=\s*\w+=)/).some((c) => c.trim().startsWith(`${ATTRIBUTION_COOKIE}=`));

test.describe("POST /api/attribution with an invite — #1365", () => {
  test("BR-B2B-037 6.b: an invite by @ writes one row owned by the account that invited, resolved on the server", async ({
    request,
  }) => {
    const res = await postClick(request, { invite: AT, utm_source: "instagram" });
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
      utm_source: "instagram",
      ip_address_v4: null,
    });
    expect(row?.partner_id ?? null).toBeNull();
  });

  test("BR-MONETIZACAO-085 2.b: an invite by code is the inviter's too, typed in any case", async ({ request }) => {
    for (const invite of [CODE, CODE.toLowerCase()]) {
      const res = await postClick(request, { invite });
      expect(res.status(), invite).toBe(201);
      const { click_id } = await res.json();
      expect((await storedRow(request, click_id))?.inviter_profile_id).toBe(INVITER_ID);
    }
  });

  test("BR-B2B-037 6.d: an invite that is nobody's writes nothing, with the same answer for all", async ({ request }) => {
    const nobody = ["@nobody.at.all", "ZZZZZZ", "not an invite", "", 42, `@${"a".repeat(100)}`];
    for (const invite of nobody) {
      const res = await postClick(request, { invite });
      expect(res.status(), String(invite)).toBe(200);
      expect(await res.json(), String(invite)).toEqual({ click_id: null });
    }
    // What can never be a code or an @ is not even asked about.
    const asked = await inviteOwnerLookups(request);
    expect(asked).toContain("@nobody.at.all");
    expect(asked).toContain("ZZZZZZ");
    expect(asked.some((input) => input.includes("not an invite") || input.includes("aaaaa"))).toBe(false);
  });

  test("BR-B2B-037 6.c: a name with a partner page never writes an invite, and the account is not even asked for", async ({
    request,
  }) => {
    const res = await postClick(request, { invite: "@e2e.criadora" });
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ click_id: null });
    expect(await inviteOwnerLookups(request)).not.toContain("@e2e.criadora");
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

    const consented = await postClick(request, { invite }, { country: "PT", cookie: `${CONSENT_KEY}=${CONSENT_GRANTED}` });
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
      expect(res.status(), `attempt ${i + 1}`).toBe(200);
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

  test("BR-MONETIZACAO-085 2.e.i: after the click is recorded, the Play link still carries the invite and no click token", async ({
    page,
  }) => {
    const [capture] = await Promise.all([page.waitForRequest(isCapture), page.goto(`/${AT}`)]);
    expect((await capture.response())!.status()).toBe(201);

    const play = await page
      .getByTestId("referral-stores")
      .locator('a[href^="https://play.google.com/"]')
      .getAttribute("href");
    const referrer = new URL(play!).searchParams.get("referrer") ?? "";
    expect(new URLSearchParams(referrer).get("tuggi_invite")).toBe(AT);
    // The app in the field reads a click token before the invite (#1365).
    expect(referrer).not.toContain("tuggi_click_");
  });
});
