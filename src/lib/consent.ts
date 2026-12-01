/**
 * The visitor's answer to the cookie notice, by purpose and with a version,
 * and the gate the attribution capture owes to it — BR-USUARIO-033 items 8
 * and 9 (#1374).
 *
 * ONE ANSWER, ONE PARSER. `CookieBanner` writes it; the three trackers, the
 * partner page events, the banner itself and the attribution gate on the
 * server read it. Every reader goes through `parseConsent`, so the browser and
 * the server can never disagree about what a stored value means: a second
 * reading would be a visitor who declined once being tracked by whichever
 * surface asked the other question.
 *
 * THREE PURPOSES, EACH WITH ITS OWN SWITCH (item 8.a and the edge case of the
 * three trackers). `attribution` is the partner's, the route author's and the
 * inviter's capture; `origin` is the visit row, the three origin columns and
 * the origin label of the Play link; `audience` is Clarity, GA and Apollo.
 * None of them opens another. Outside a gated territory only `audience` is
 * shown, because there the capture does not depend on the answer (item 8.e).
 */

import { ATTRIBUTION_COOKIE, readCookie } from "@/lib/attribution";
import { countryOf, requiresPriorConsent } from "@/lib/territory";

/**
 * The one name of the answer. It is BOTH a `localStorage` key (what the
 * browser reads) and a cookie (the only way the server sees it at all), and
 * `writeConsent` writes the two together.
 */
export const CONSENT_KEY = "tuggi_cookie_consent";

/**
 * The version of the notice this code asks, BR-USUARIO-033 item 8.d. It moves
 * when the notice adds a purpose or changes what a switch covers; never for a
 * rewrite of the text, and never when a purpose leaves. Version 1 is the
 * single flag of before 2026-12-01 (`"true"` / `"false"`), which has no
 * number of its own in the stored value.
 */
export const CONSENT_VERSION = 2;

/** The yes of the single flag, version 1. Read, never written any more. */
export const LEGACY_CONSENT_GRANTED = "true";
/** The no of the single flag, version 1. Read, never written any more. */
export const LEGACY_CONSENT_DECLINED = "false";

/** A year, the lifetime of an answer in both stores (item 8.d: until it expires). */
export const CONSENT_MAX_AGE_SECONDS = 31536000;

/**
 * The one door where a browser asks the gate's verdict —
 * `src/app/api/attribution/gate/route.ts`. Named here rather than typed at
 * each end because the two ends never meet, and a path that drifts fails as a
 * 404, which the provider treats as "not allowed": every partner would lose
 * every commission and nothing would go red.
 */
export const ATTRIBUTION_GATE_ENDPOINT = "/api/attribution/gate";

/** In the order the notice shows them (spec of #1374, §2). */
export const CONSENT_PURPOSES = ["attribution", "origin", "audience"] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];

export type PurposeAnswer = "granted" | "denied" | "unanswered";

export interface StoredConsent {
  /** The version of the notice that was answered. */
  version: number;
  answers: Record<ConsentPurpose, PurposeAnswer>;
}

/**
 * The switches the notice shows in this territory, item 8.e. An undetermined
 * territory is gated for the notice too (item 2), so the caller passes `true`
 * when it does not know.
 */
export function purposesShown(gated: boolean): readonly ConsentPurpose[] {
  return gated ? CONSENT_PURPOSES : ["audience"];
}

/**
 * THE STORED FORMAT, version 2: `2.<a><o><m>.<answered at, unix seconds>`,
 * one character per purpose in `CONSENT_PURPOSES` order: `1` granted, `0`
 * denied, `-` unanswered. Dots and digits only, so the value is a valid
 * cookie octet string with no quoting (RFC 6265 §4.1.1). The time is there so
 * the `localStorage` copy expires with the cookie: `localStorage` has no
 * expiry of its own, and an answer that never expires is a refusal that never
 * gets asked again and a yes nobody renewed.
 */
const CURRENT_FORMAT = /^(\d{1,3})\.([01-]{3})\.(\d{1,12})$/;
const ANSWER_OF: Record<string, PurposeAnswer> = { "1": "granted", "0": "denied", "-": "unanswered" };
const CHAR_OF: Record<PurposeAnswer, string> = { granted: "1", denied: "0", unanswered: "-" };

/**
 * What a stored value means, or null when it means nothing: absent, unknown,
 * expired, or a version this code does not know. Null is "not answered",
 * which is not consent (item 8.b: not answering is not consenting).
 *
 * The single flag of version 1, item 8.d: `"true"` named the partner
 * attribution and the audience measurement, so it still counts for those two
 * and the install origin is unanswered; `"false"` is a refusal of all three.
 */
export function parseConsent(raw: string | null | undefined, nowMs: number = Date.now()): StoredConsent | null {
  if (raw === LEGACY_CONSENT_GRANTED) {
    return { version: 1, answers: { attribution: "granted", origin: "unanswered", audience: "granted" } };
  }
  if (raw === LEGACY_CONSENT_DECLINED) {
    return { version: 1, answers: { attribution: "denied", origin: "denied", audience: "denied" } };
  }
  const match = raw ? CURRENT_FORMAT.exec(raw) : null;
  if (!match || Number(match[1]) !== CONSENT_VERSION) return null;
  const answeredAtMs = Number(match[3]) * 1000;
  if (nowMs - answeredAtMs > CONSENT_MAX_AGE_SECONDS * 1000) return null;
  const [a, o, m] = match[2];
  return { version: CONSENT_VERSION, answers: { attribution: ANSWER_OF[a], origin: ANSWER_OF[o], audience: ANSWER_OF[m] } };
}

/** The stored value of an answer, stamped with the time it was given. */
export function serializeConsent(consent: StoredConsent, nowMs: number = Date.now()): string {
  const answers = CONSENT_PURPOSES.map((purpose) => CHAR_OF[consent.answers[purpose]]).join("");
  return `${CONSENT_VERSION}.${answers}.${Math.floor(nowMs / 1000)}`;
}

/** Whether this purpose has a yes. Unanswered, denied and no answer at all are all no. */
export function isGranted(consent: StoredConsent | null, purpose: ConsentPurpose): boolean {
  return consent?.answers[purpose] === "granted";
}

/**
 * Whether the notice has to ask, here and now — item 8.d and the edge case of
 * an answer given outside the gate.
 *
 *  - No answer: ask.
 *  - An answer to an older notice asks once more, because the new purpose is
 *    unanswered, EXCEPT an old refusal: insisting with someone who refused is
 *    what the refusal exists to prevent, so it waits for the answer to expire.
 *  - An answer to this notice asks again only for a switch that was never
 *    answered and is shown here: a visitor who answered in Brazil saw only the
 *    audience switch, so in a gated territory the other two are unanswered and
 *    the notice comes back with the three.
 */
export function consentPromptNeeded(consent: StoredConsent | null, gated: boolean): boolean {
  if (!consent) return true;
  if (consent.version < CONSENT_VERSION) return CONSENT_PURPOSES.some((purpose) => isGranted(consent, purpose));
  return purposesShown(gated).some((purpose) => consent.answers[purpose] === "unanswered");
}

/**
 * The answer after the visitor chose on the switches shown in this territory.
 * A switch that was not shown keeps what it had: an answer given in Brazil
 * does not answer for the attribution and the origin, which did not appear,
 * and an older yes keeps counting for what it named (item 8.d).
 */
export function answerConsent(
  previous: StoredConsent | null,
  gated: boolean,
  choice: Partial<Record<ConsentPurpose, boolean>>
): StoredConsent {
  // An answer from an older notice only lasts until the new one is answered
  // (BR-USUARIO-033 8.d). Carrying it into keys this notice did not show would
  // let a Brazil answer stand for the gated territory (edge case "Resposta dada
  // fora do território de gate").
  const carried = previous?.version === CONSENT_VERSION ? previous.answers : null;
  const answers = { ...(carried ?? { attribution: "unanswered", origin: "unanswered", audience: "unanswered" }) };
  for (const purpose of purposesShown(gated)) answers[purpose] = choice[purpose] ? "granted" : "denied";
  return { version: CONSENT_VERSION, answers };
}

/** The answer this browser carries, from `localStorage`. Null on the server. */
export function storedConsent(): StoredConsent | null {
  if (typeof localStorage === "undefined") return null;
  return parseConsent(localStorage.getItem(CONSENT_KEY));
}

/** The answer as the SERVER sees it, from the request's cookie jar. */
export function consentFromHeaders(headers: Pick<Headers, "get">): StoredConsent | null {
  return parseConsent(readCookie(headers.get("cookie"), CONSENT_KEY));
}

/**
 * Both stores, always together. The browser reads `localStorage`; the gate of
 * BR-USUARIO-033 is decided on the server, which only sees the cookie. Writing
 * one without the other makes half the site believe something else.
 *
 * Host-only (`path=/`, no `domain`), which is also what the single flag was:
 * a cookie is only overwritten by one with the same name, path and domain, so
 * this replaces the old value instead of sitting next to it.
 */
export function writeConsent(consent: StoredConsent): void {
  const value = serializeConsent(consent);
  localStorage.setItem(CONSENT_KEY, value);
  document.cookie = `${CONSENT_KEY}=${value}; path=/; max-age=${CONSENT_MAX_AGE_SECONDS}; samesite=lax`;
}

/**
 * The partner attribution was withdrawn, item 9: `tuggi_attr` goes. The route
 * plants it host-only on `path=/` (`src/app/api/attribution/route.ts`) and not
 * HttpOnly, so this expires the very same cookie. Nothing else is erased: the
 * row already written lives out its clocks (BR-USUARIO-032 item 3), and the
 * origin has nothing in the browser to erase.
 */
export function forgetAttribution(): void {
  document.cookie = `${ATTRIBUTION_COOKIE}=; path=/; max-age=0; samesite=lax`;
}

/** Everything the capture route has to know before it writes anything. */
export interface AttributionGate {
  /** The resolved territory, or null when it could not be determined. */
  country: string | null;
  /** Whether BR-USUARIO-033 requires consent before capturing here. */
  gated: boolean;
  /**
   * May the partner's, the route author's and the invite's capture happen,
   * and the first touch in `tuggi_attr` be read? The `attribution` switch,
   * item 8.a.
   */
  allowed: boolean;
  /**
   * May the visit row, the three origin columns and the origin label of the
   * Play link happen? The `origin` switch, item 8.a. Only an answer to the
   * notice of version 2 can grant it: the single flag never named it.
   */
  originAllowed: boolean;
}

/**
 * May this request be captured, and how? — BR-USUARIO-033 items 1, 2, 5 and 8.
 *
 * Each purpose cuts only what is its own (item 5): without `allowed` there is
 * no owned row, no `tuggi_attr`, no token in the Play link and nothing in the
 * clipboard; without `originAllowed` there is no visit row, no origin column
 * in any row and no origin label in the Play link. The four combinations are
 * item 8.c, and the capture route applies them.
 *
 * The audience switch is not read here: it opens nothing of this rule, and
 * this rule's switches open nothing of the trackers (edge case of the three
 * trackers).
 */
export function attributionGateOf(headers: Pick<Headers, "get">, edgeProven: boolean): AttributionGate {
  const country = countryOf(headers, edgeProven);
  const gated = requiresPriorConsent(country);
  const consent = consentFromHeaders(headers);
  return {
    country,
    gated,
    allowed: !gated || isGranted(consent, "attribution"),
    originAllowed: !gated || isGranted(consent, "origin"),
  };
}
