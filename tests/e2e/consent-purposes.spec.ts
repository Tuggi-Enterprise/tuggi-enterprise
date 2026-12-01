import { test, expect, type APIRequestContext } from "@playwright/test";
import { MOCK_SUPABASE_PORT } from "../../playwright.config";
import { ATTRIBUTION_COOKIE, UUID_PATTERN } from "../../src/lib/attribution";
import {
  CONSENT_KEY,
  CONSENT_MAX_AGE_SECONDS,
  CONSENT_VERSION,
  LEGACY_CONSENT_DECLINED,
  LEGACY_CONSENT_GRANTED,
  answerConsent,
  attributionGateOf,
  consentPromptNeeded,
  isGranted,
  parseConsent,
  serializeConsent,
  type PurposeAnswer,
  type StoredConsent,
} from "../../src/lib/consent";
import { storeClickParams } from "../../src/lib/store-click";
import { VERCEL_COUNTRY_HEADER } from "../../src/lib/territory";
import { visitorHeaders } from "./visitor-headers";

/**
 * The cookie notice by purpose and with a version — BR-USUARIO-033 items 5,
 * 8.a to 8.e and 9, and the edge cases of the three trackers and of an answer
 * given outside the gate (#1374, epic #1367).
 *
 * Half 1 is the decision with no server: what a stored value means, when the
 * notice asks, and the verdict of the gate in the four combinations. Half 2 is
 * what `POST /api/attribution` writes for each combination in a gated
 * territory (item 8.c), read back from the PostgREST double.
 */

const MOCK_BASE = `http://127.0.0.1:${MOCK_SUPABASE_PORT}`;
const NOW = Date.UTC(2026, 11, 1, 12);

function answers(attribution: PurposeAnswer, origin: PurposeAnswer, audience: PurposeAnswer): StoredConsent {
  return { version: CONSENT_VERSION, answers: { attribution, origin, audience } };
}

/** The stored value of a version 2 answer, granted or denied per purpose. */
function stored(attribution: boolean, origin: boolean, audience = false): string {
  const of = (value: boolean): PurposeAnswer => (value ? "granted" : "denied");
  return serializeConsent(answers(of(attribution), of(origin), of(audience)));
}

// ───────────────────────────────────────────────────────────────────────────
// Half 1 — the decision
// ───────────────────────────────────────────────────────────────────────────

test.describe("what a stored answer means", () => {
  test("BR-USUARIO-033 8.d: the legacy \"true\" counts for the attribution and the audience, not for the origin", () => {
    expect(parseConsent(LEGACY_CONSENT_GRANTED)).toEqual({
      version: 1,
      answers: { attribution: "granted", origin: "unanswered", audience: "granted" },
    });
  });

  test("BR-USUARIO-033 8.d: the legacy \"false\" is a refusal of the three", () => {
    expect(parseConsent(LEGACY_CONSENT_DECLINED)).toEqual({
      version: 1,
      answers: { attribution: "denied", origin: "denied", audience: "denied" },
    });
  });

  test("BR-USUARIO-033 8.d: the current version round-trips every combination", () => {
    const values: PurposeAnswer[] = ["granted", "denied", "unanswered"];
    for (const a of values) {
      for (const o of values) {
        for (const m of values) {
          const consent = answers(a, o, m);
          expect(parseConsent(serializeConsent(consent, NOW), NOW)).toEqual(consent);
        }
      }
    }
    // Dots, digits and dashes: a cookie octet string with no quoting.
    expect(serializeConsent(answers("granted", "unanswered", "denied"), NOW)).toBe(`2.1-0.${NOW / 1000}`);
  });

  test("BR-USUARIO-033 8.b: anything else is not answered, which is not consent", () => {
    for (const junk of [null, undefined, "", "1", "yes", "TRUE", "True", "2.111", "2.11x.1", "3.111.1764590400", "1.111.1764590400", "2.111.-5"]) {
      expect(parseConsent(junk, NOW), String(junk)).toBeNull();
    }
  });

  test("BR-USUARIO-033 8.d: an answer older than its lifetime is not answered, also in localStorage", () => {
    const old = NOW - (CONSENT_MAX_AGE_SECONDS + 60) * 1000;
    expect(parseConsent(serializeConsent(answers("granted", "granted", "granted"), old), NOW)).toBeNull();
    const recent = NOW - (CONSENT_MAX_AGE_SECONDS - 60) * 1000;
    expect(parseConsent(serializeConsent(answers("granted", "granted", "granted"), recent), NOW)).not.toBeNull();
  });
});

test.describe("when the notice asks", () => {
  test("BR-USUARIO-033 8.d: the legacy yes asks once more, in both territories; the legacy no does not", () => {
    for (const gated of [true, false]) {
      expect(consentPromptNeeded(parseConsent(LEGACY_CONSENT_GRANTED), gated)).toBe(true);
      expect(consentPromptNeeded(parseConsent(LEGACY_CONSENT_DECLINED), gated)).toBe(false);
      expect(consentPromptNeeded(null, gated)).toBe(true);
    }
  });

  test("BR-USUARIO-033, edge case of an answer outside the gate: Brazil's answer does not answer for the switches it did not show", () => {
    const answeredInBrazil = answerConsent(null, false, { audience: true });
    expect(answeredInBrazil.answers).toEqual({ attribution: "unanswered", origin: "unanswered", audience: "granted" });
    expect(consentPromptNeeded(answeredInBrazil, false)).toBe(false);
    expect(consentPromptNeeded(answeredInBrazil, true)).toBe(true);

    const answeredInGate = answerConsent(answeredInBrazil, true, { attribution: false, origin: true, audience: true });
    expect(consentPromptNeeded(answeredInGate, true)).toBe(false);
    expect(consentPromptNeeded(answeredInGate, false)).toBe(false);
  });

  test("BR-USUARIO-033 8.d: the legacy yes lasts only until the new notice is answered, so a Brazil answer leaves the unshown switches unanswered", () => {
    const legacy = parseConsent(LEGACY_CONSENT_GRANTED);
    const answeredInBrazil = answerConsent(legacy, false, { audience: false });
    expect(answeredInBrazil.answers).toEqual({
      attribution: "unanswered",
      origin: "unanswered",
      audience: "denied",
    });
    // A switch not shown keeps what a current-version answer gave it.
    expect(answerConsent(answeredInBrazil, false, { audience: true }).answers).toEqual({
      attribution: "unanswered",
      origin: "unanswered",
      audience: "granted",
    });
    // In the gate the three are shown, so the three are answered.
    expect(answerConsent(legacy, true, { origin: true }).answers).toEqual({
      attribution: "denied",
      origin: "granted",
      audience: "denied",
    });
  });
});

test.describe("the verdict of the gate, by purpose", () => {
  const gate = (country: string | null, cookie?: string) =>
    attributionGateOf(
      new Headers({
        ...(country ? { [VERCEL_COUNTRY_HEADER]: country } : {}),
        ...(cookie ? { cookie: `${CONSENT_KEY}=${cookie}` } : {}),
      }),
      false
    );

  test("BR-USUARIO-033 8.c: in a gated territory each switch opens only its own part", () => {
    for (const country of ["PT", null]) {
      expect(gate(country, stored(false, false))).toMatchObject({ gated: true, allowed: false, originAllowed: false });
      expect(gate(country, stored(true, false))).toMatchObject({ gated: true, allowed: true, originAllowed: false });
      expect(gate(country, stored(false, true))).toMatchObject({ gated: true, allowed: false, originAllowed: true });
      expect(gate(country, stored(true, true))).toMatchObject({ gated: true, allowed: true, originAllowed: true });
      expect(gate(country)).toMatchObject({ allowed: false, originAllowed: false });
      expect(gate(country, LEGACY_CONSENT_GRANTED)).toMatchObject({ allowed: true, originAllowed: false });
      expect(gate(country, LEGACY_CONSENT_DECLINED)).toMatchObject({ allowed: false, originAllowed: false });
    }
  });

  test("BR-USUARIO-033 8.c and 8.e: outside the gate no answer changes the verdict", () => {
    for (const country of ["BR", "US"]) {
      for (const cookie of [undefined, stored(false, false), stored(true, false), stored(false, true), stored(true, true), LEGACY_CONSENT_DECLINED]) {
        expect(gate(country, cookie)).toMatchObject({ gated: false, allowed: true, originAllowed: true });
      }
    }
  });

  test("BR-USUARIO-033, edge case of the three trackers: the audience switch opens nothing of this rule", () => {
    expect(gate("PT", stored(false, false, true))).toMatchObject({ allowed: false, originAllowed: false });
    expect(isGranted(parseConsent(stored(true, true, false)), "audience")).toBe(false);
  });
});

test.describe("click_store, the GA4 event", () => {
  test("BR-USUARIO-032 edge case: a UTM shaped like an e-mail or a phone does not reach Google", () => {
    expect(
      storeClickParams({
        store: "play_store",
        placement: "footer",
        utm: { utm_source: "ana@example.com", utm_medium: "social", utm_campaign: "5521987654321" },
      })
    ).toEqual({ utm_medium: "social", store: "play_store", placement: "footer" });
    expect(storeClickParams({ store: "app_store", placement: "home_hero", utm: { utm_source: "instagram" } })).toEqual({
      utm_source: "instagram",
      store: "app_store",
      placement: "home_hero",
    });
  });
});

// ───────────────────────────────────────────────────────────────────────────
// Half 2 — what the capture writes, in a gated territory
// ───────────────────────────────────────────────────────────────────────────

const uniqueAddress = () => `198.19.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const uniqueUserAgent = (label: string) => `e2e-consent-${label}-${Math.random().toString(36).slice(2)}`;
const uniquePartnerId = () =>
  `13741374-1374-4374-8374-${Math.floor(Math.random() * 0xffffffffffff).toString(16).padStart(12, "0")}`;
const AT = "@pioneer.mystic510";
const INVITER_ID = "1a2b3c4d-0000-4000-8000-00000000c0de";

function post(request: APIRequestContext, data: Record<string, unknown>, country: string, consent?: string) {
  const headers: Record<string, string> = visitorHeaders({ country, address: uniqueAddress() });
  if (consent) headers.cookie = `${CONSENT_KEY}=${consent}`;
  return request.post("/api/attribution", {
    headers,
    data: {
      language: "pt-PT",
      timezone: "Europe/Lisbon",
      origin_source: "instagram",
      origin_medium: "social",
      utm_source: "instagram",
      utm_medium: "social",
      utm_campaign: "bio",
      ...data,
    },
  });
}

async function rowById(request: APIRequestContext, id: string) {
  const res = await request.get(`${MOCK_BASE}/__fingerprints?id=${encodeURIComponent(id)}`);
  return (await res.json()).row as Record<string, unknown> | null;
}

async function rowsBy(request: APIRequestContext, userAgent: string) {
  const res = await request.get(`${MOCK_BASE}/__fingerprints?user_agent=${encodeURIComponent(userAgent)}`);
  return (await res.json()).rows as Record<string, unknown>[];
}

const plantsAttribution = (setCookie: string | undefined) =>
  (setCookie ?? "").split(/\n|,(?=\s*\w+=)/).some((c) => c.trim().startsWith(`${ATTRIBUTION_COOKIE}=`));

const ORIGIN_COLUMNS = ["origin_source", "origin_medium", "landing_page"];

test.describe("POST /api/attribution in a gated territory, by combination", () => {
  test("BR-USUARIO-033 8.c.i: no switch on, nothing is written for any page", async ({ request }) => {
    const userAgent = uniqueUserAgent("none");
    for (const consent of [undefined, stored(false, false), LEGACY_CONSENT_DECLINED]) {
      for (const owner of [{}, { partner_id: uniquePartnerId(), landing_page: "partner" }, { invite: AT }]) {
        const res = await post(request, { user_agent: userAgent, landing_page: "home", ...owner }, "PT", consent);
        expect(res.status()).toBe(200);
        expect(await res.json()).toMatchObject({ click_id: null, consent_required: true });
        expect(plantsAttribution(res.headers()["set-cookie"])).toBe(false);
      }
    }
    expect(await rowsBy(request, userAgent)).toEqual([]);
  });

  test("BR-USUARIO-033 8.c.ii: only the attribution, the owned rows go without origin and the visit is refused", async ({ request }) => {
    const consent = stored(true, false);
    const partnerId = uniquePartnerId();
    const partner = await post(request, { user_agent: uniqueUserAgent("ii"), partner_id: partnerId, landing_page: "partner" }, "PT", consent);
    expect(partner.status()).toBe(201);
    const { click_id } = await partner.json();
    expect(click_id).toMatch(UUID_PATTERN);
    expect(plantsAttribution(partner.headers()["set-cookie"])).toBe(true);
    const partnerRow = await rowById(request, click_id);
    expect(partnerRow).toMatchObject({ partner_id: partnerId, utm_source: "instagram", utm_campaign: "bio" });
    for (const column of ORIGIN_COLUMNS) expect(partnerRow?.[column] ?? null, column).toBeNull();

    const invite = await post(request, { user_agent: uniqueUserAgent("ii-invite"), invite: AT }, "PT", consent);
    expect(invite.status()).toBe(201);
    const inviteRow = await rowById(request, (await invite.json()).click_id);
    expect(inviteRow?.inviter_profile_id).toBe(INVITER_ID);
    for (const column of ORIGIN_COLUMNS) expect(inviteRow?.[column] ?? null, column).toBeNull();

    const visitAgent = uniqueUserAgent("ii-visit");
    const visit = await post(request, { user_agent: visitAgent, landing_page: "home" }, "PT", consent);
    expect(visit.status()).toBe(200);
    expect(await visit.json()).toMatchObject({ click_id: null, consent_required: true });
    expect(await rowsBy(request, visitAgent)).toEqual([]);
  });

  test("BR-USUARIO-033 8.c.iii: only the origin, every page writes a visit with no owner, no click id and no tuggi_attr", async ({ request }) => {
    const consent = stored(false, true);

    const visit = await post(request, { user_agent: uniqueUserAgent("iii-visit"), landing_page: "home" }, "PT", consent);
    expect(visit.status()).toBe(201);
    expect((await rowById(request, (await visit.json()).click_id))?.landing_page).toBe("home");

    for (const landing of ["partner", "route"]) {
      const partnerId = uniquePartnerId();
      const res = await post(request, { user_agent: uniqueUserAgent(`iii-${landing}`), partner_id: partnerId, landing_page: landing }, "PT", consent);
      expect(res.status()).toBe(201);
      const body = await res.json();
      expect(body.click_id).toBeNull();
      expect(body.visit_id).toMatch(UUID_PATTERN);
      expect(plantsAttribution(res.headers()["set-cookie"])).toBe(false);
      const row = await rowById(request, body.visit_id);
      // The UTM names the partner and still nobody is attributed (item 8.c.iii).
      expect(row).toMatchObject({ origin_source: "instagram", origin_medium: "social", landing_page: landing, utm_campaign: "bio" });
      expect(row?.partner_id ?? null).toBeNull();
      expect(row?.inviter_profile_id ?? null).toBeNull();
    }

    const invite = await post(request, { user_agent: uniqueUserAgent("iii-invite"), invite: AT }, "PT", consent);
    expect(invite.status()).toBe(201);
    const inviteBody = await invite.json();
    expect(inviteBody.click_id).toBeNull();
    const inviteRow = await rowById(request, inviteBody.visit_id);
    expect(inviteRow).toMatchObject({ origin_source: "tuggi_invite", origin_medium: "referral", landing_page: "invite" });
    expect(inviteRow?.inviter_profile_id ?? null).toBeNull();
    expect(inviteRow?.partner_id ?? null).toBeNull();
    // The invite carries no UTM (BR-MONETIZACAO-085 item 2.g.i).
    expect(inviteRow?.utm_source ?? null).toBeNull();
  });

  test("BR-USUARIO-033 8.c.iv: both switches, as in Brazil", async ({ request }) => {
    const partnerId = uniquePartnerId();
    const res = await post(request, { user_agent: uniqueUserAgent("iv"), partner_id: partnerId, landing_page: "partner" }, "PT", stored(true, true));
    expect(res.status()).toBe(201);
    expect(plantsAttribution(res.headers()["set-cookie"])).toBe(true);
    expect(await rowById(request, (await res.json()).click_id)).toMatchObject({
      partner_id: partnerId,
      origin_source: "instagram",
      landing_page: "partner",
    });
  });

  test("BR-USUARIO-033 8.e: in Brazil a refusal changes nothing in the capture", async ({ request }) => {
    const partnerId = uniquePartnerId();
    const res = await post(request, { user_agent: uniqueUserAgent("br"), partner_id: partnerId, landing_page: "partner" }, "BR", stored(false, false));
    expect(res.status()).toBe(201);
    expect(await rowById(request, (await res.json()).click_id)).toMatchObject({ partner_id: partnerId, landing_page: "partner" });
  });
});
