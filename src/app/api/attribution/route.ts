import { NextResponse } from "next/server";
import { getSupabaseClient } from "@/lib/supabase-server";
import { isAttributablePartnerId } from "@/lib/app-meta";
import {
  ATTRIBUTION_COOKIE,
  ATTRIBUTION_COOKIE_MAX_AGE_SECONDS,
  normalizeLanguage,
  normalizeTimezone,
  parseAttribution,
  readCookie,
  serializeAttribution,
  UUID_PATTERN,
  withoutControlCharacters,
} from "@/lib/attribution";
import { clientAddressOf, requestCameThroughOurEdge } from "@/lib/rate-limit";
import { registerCaptureAttempt, registerEchoAttempt } from "@/lib/attribution-limits";
import { attributionGateOf } from "@/lib/consent";
import { inviterOfInvite } from "@/lib/referral";
import { queryUtmOf, VISIT_UTM_KEYS } from "@/lib/store-click";
import { INVITE_ORIGIN, originColumnsOf, originFieldsOf, type ArrivalOrigin } from "@/lib/arrival-origin";
import { isDeclaredRobot } from "@/lib/public-page";

/**
 * The capture of a partner click — BR-B2B-002, and the contract is
 * `docs/contracts/atribuicao-de-parceiro.md`.
 *
 * It does four things, and the order matters:
 *
 *   1. decides whether it may capture at all — BR-USUARIO-033 gates the whole
 *      thing on the visitor's territory, and this is the FIRST step because a
 *      refusal must not even count the caller (contract §10);
 *   2. counts the caller, against the budget of what he is actually asking for
 *      (this is a public door in front of a `service_role` write, and it had no
 *      barrier at all — see the two branches in the handler);
 *   3. writes ONE row in `drive.click_fingerprints` and answers with its id —
 *      the `click_id`, which is what travels through the store instead of the
 *      partner's UUID (contract §1);
 *   4. keeps that first touch in a cookie and NEVER overwrites it, which is
 *      what makes the rule first touch instead of last touch (contract §9).
 *
 * THE SAME DOOR TAKES THE CLICK OF AN INVITE PAGE (#1365, epic #1362), and it
 * does a different, smaller thing: a body with `invite` (the @ or the code as
 * the page shows it) writes a row whose owner is the account that invited
 * (`inviter_profile_id`, `partner_id` null, no campaign), resolved here and
 * never taken from the body. It passes the same consent gate and spends the
 * same write budget, it answers the same whether or not the invite has an
 * owner (BR-B2B-037 item 6.d), and it neither reads nor writes `tuggi_attr`: an
 * opening does one thing (item 6.c), so the invite never echoes nor plants a
 * partner's first touch. See `captureInvite`.
 *
 * AND THE VISIT OF ANY PAGE (#1370, epic #1367): a body with neither
 * `partner_id` nor `invite` is the load of a page that came from outside the
 * site, and it writes a row with no owner that only says where the visit came
 * from (`origin_source`, `origin_medium`, `landing_page` and the raw UTM), for
 * the install origin the app records. Same gate, same budget, same `201 {
 * click_id }`, and it neither reads nor writes `tuggi_attr`. See
 * `captureVisit`. Every row, of any owner, carries the origin since then.
 *
 * IN A GATED TERRITORY, EACH SWITCH OF THE COOKIE NOTICE CUTS ITS OWN PART
 * (BR-USUARIO-033 item 8.c, #1374), and this handler is where the four
 * combinations are applied:
 *   i.   neither: nothing at all (`refuseWithoutConsent`);
 *   ii.  attribution only: the owned row without the three origin columns,
 *        `tuggi_attr` as before; no visit row;
 *   iii. origin only: the page of a partner, of a creator's route or of an
 *        invite is written as a visit with no owner (`captureVisit`), with no
 *        partner, no inviter, no `tuggi_attr` and no `click_id` in the answer;
 *   iv.  both: as in Brazil.
 *
 * service_role, deliberately — not the publishable key `/api/leads` uses.
 *
 * `drive.click_fingerprints` grants nothing to `anon` or `authenticated`
 * (INSERT is `service_role` only, RLS on with zero policies, baseline
 * 20261006120000), so this handler is the ONLY way a row is born. That is
 * load-bearing beyond this file: the consent gate below is the gate of the
 * whole capture, and the `attribution-ip` Edge Function relies on it, because
 * it can only complete a row that already exists (contract §4a, #988). A
 * second writer of this table would have to carry the same gate.
 *
 * Built at module scope: a missing variable fails the build, not the request.
 */
const supabase = getSupabaseClient("serviceRole");

/**
 * Free-text fields are stored as written, minus control characters (a NUL is a
 * 22P05 in Postgres); cap them so a row stays a row.
 */
const MAX_FIELD_LENGTH = 512;

function readText(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = withoutControlCharacters(value).trim();
  return trimmed ? trimmed.slice(0, MAX_FIELD_LENGTH) : fallback;
}

type ClickUtm = Record<(typeof VISIT_UTM_KEYS)[number], string | null>;

/**
 * The UTM of the arrival URL, as the page read it — BR-USUARIO-032 item 1,
 * contract `metricas-do-parceiro.md` §3. Raw on purpose: the database
 * normalises it (`click_fingerprints_normalize_utm`), so this only keeps the
 * shape of a string and the length of a row. Absent, it is NULL, never "".
 * The cookie never carries it: only the row does.
 */
function utmColumnsOf(body: unknown): ClickUtm {
  const fields = (body ?? {}) as Record<string, unknown>;
  const raw: Record<string, string> = {};
  for (const key of VISIT_UTM_KEYS) {
    if (typeof fields[key] === "string") raw[key] = fields[key];
  }
  const utm = queryUtmOf(raw);
  return {
    utm_source: utm.utm_source?.slice(0, MAX_FIELD_LENGTH) ?? null,
    utm_medium: utm.utm_medium?.slice(0, MAX_FIELD_LENGTH) ?? null,
    utm_campaign: utm.utm_campaign?.slice(0, MAX_FIELD_LENGTH) ?? null,
  };
}

/** Whether the visitor reached us over TLS — the edge says so in a header. */
function isHttps(req: Request): boolean {
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (proto) return proto === "https";
  return new URL(req.url).protocol === "https:";
}

/**
 * The refusal of a caller over its budget, in the shape `postCapture`
 * already understands: a 429 is never retried by it, which is exactly what a
 * limit is for. The `error` names WHICH budget ran out — the two are counted
 * apart, so an answer that could not say which one would make the log unable to
 * tell "someone is farming rows" from "a lobby full of tourists is reloading".
 */
function tooManyRequests(error: string, retryAfterSeconds: number): NextResponse {
  return NextResponse.json(
    { error, retryAfterSeconds },
    { status: 429, headers: { "retry-after": String(retryAfterSeconds) } }
  );
}

/**
 * The consent gate — BR-USUARIO-033 — and it runs before anything else.
 *
 * Refused, nothing happens: no row, no cookie, and therefore no `click_id` for
 * the caller to put in the Play referrer or in the clipboard. The answer is a
 * typed 200 and not an error, because refusing is the correct outcome and the
 * page has nothing to retry (a 4xx would earn a second attempt from
 * `postCapture`, which retries once on a non-OK status).
 *
 * The visit in a gated territory gets this same answer when only the
 * attribution switch is on (BR-USUARIO-033 item 8.c.ii): the switch it needs
 * is the origin's, so `consent_required` is still the truth.
 *
 * Not even the rate-limit counter is written on a refusal: the visitor who is
 * not being captured also does not need a hashed record of their address, and
 * this branch touches no database at all.
 */
function refuseWithoutConsent(): NextResponse {
  return NextResponse.json(
    { click_id: null, partner_id: null, first_touch: false, consent_required: true },
    { status: 200 }
  );
}

/**
 * Who a click row belongs to: a partner, the account behind an invite, or
 * nobody (a visit, #1370). Never two (CHECK `click_fingerprints_one_owner_ck`,
 * at most one since epic #1367).
 */
type ClickOwner = { partner_id: string } | { inviter_profile_id: string } | Record<string, never>;

type OriginColumns = Pick<ArrivalOrigin, "origin_source" | "origin_medium" | "landing_page">;

/** The descriptive columns of a row: they say where the visit came from, and they are not the click. */
type ClickDescription = Partial<ClickUtm & OriginColumns>;

/**
 * Writes one row in `drive.click_fingerprints` and answers its id, the
 * `click_id` (contract §1). Throws when no id came back: the caller answers
 * 500 and the page retries once.
 *
 * `description` is what the caller decided the row says about the visit: the
 * partner's and the visit's carry the UTM and the origin; the invite's only
 * its own origin, no UTM (BR-MONETIZACAO-085 item 2.g.i: the categories and
 * the gate of BR-USUARIO-032, without the UTM).
 */
async function writeClick(owner: ClickOwner, data: Record<string, unknown>, description: ClickDescription): Promise<string> {
  const row = {
    ...owner,
    // NO ADDRESS COLUMN AT ALL — see the reading in POST. `ip_address` was
    // written here until 2026-09-03 and is left untouched from now on;
    // it stays in the database only until the Edge Function has moved
    // onto `ip_address_v4`, and it is `data`'s to drop after that.
    user_agent: readText(data.user_agent, "Unknown"),
    // Normalised on the way in, both fields, because the match compares
    // stored values: `pt-BR` here against `pt` from the app never fired,
    // and a literal "Unknown" timezone matched every other unknown.
    language: normalizeLanguage(data.language),
    timezone: normalizeTimezone(data.timezone),
  };
  // The id IS the deliverable: without it the site has nothing to put in
  // the store link, and the download goes out unattributed.
  const insertClick = (values: typeof row | (typeof row & ClickDescription)) =>
    supabase.schema("drive").from("click_fingerprints").insert([values]).select("id").single();

  let { data: inserted, error } = await insertClick({ ...row, ...description });

  // THE DESCRIPTION NEVER COSTS THE CLICK. A partner's click is the
  // commission (BR-B2B-002) and an invite's is the suggestion; the campaign
  // and the origin only describe them (BR-USUARIO-032 item 2). A statement
  // the database refused carries a code and wrote nothing, so writing it again
  // bare is safe, and it is what keeps a rollback of `20261125160000` or of
  // the origin columns (PGRST204, an unknown column) or a value a column
  // cannot take from silently ending every partner's attribution (contract
  // `metricas-do-parceiro.md` §8). A failure without a code may have reached
  // the database, and it is not repeated: that would be a second row for one
  // visit. A visit is not retried bare: without its origin it says nothing.
  const owned = Object.keys(owner).length > 0;
  if (owned && error?.code) {
    console.warn("[attribution] click refused with its description, written without it", {
      code: error.code,
    });
    ({ data: inserted, error } = await insertClick(row));
  }

  if (error || !inserted?.id || !UUID_PATTERN.test(inserted.id)) {
    // No IP, no user agent: this log is read on an ordinary support
    // question, and the row it describes is personal data.
    console.error("Attribution Database Error:", error?.message ?? "insert returned no id");
    throw error ?? new Error("insert returned no id");
  }
  return inserted.id as string;
}

/**
 * The click of an invite page, BR-B2B-037 item 6.b and BR-MONETIZACAO-085
 * item 2.g.i (#1365). The row is what lets the app suggest the @ to a friend
 * who installed without pasting it (epic #1362): the person confirms, the row
 * only suggests.
 *
 * Reached only after the consent gate, like the partner capture, and it counts
 * against the same write budget before anything in the body is trusted.
 *
 * THE OWNER IS RESOLVED HERE, from the text the page showed, never from an id
 * in the body, and WHO GETS A ROW IS THE DATABASE'S DECISION, not this file's:
 * `inviterOfInvite` asks the page resolver first (a name with a partner page is
 * never an invite, item 6.c) and then `drive.invite_click_owner_v1`, which
 * answers every account whose invite the redeem accepts, ten stamps, unlimited
 * and the one out of the programme by item 15 included. Nothing here filters
 * the owner further.
 *
 * ONE ANSWER FOR EVERY INVITE (BR-B2B-037 item 6.d): the same 201 and the same
 * `{ click_id }` whether a row was written or the invite is nobody's (a name of
 * nobody, a partner's name or code, the function missing, the lookup failing,
 * the write failing).
 * Without an owner the id is a fresh uuid that names no row: the page sends it
 * to `attribution-ip`, which answers an unknown id with the same silent 204.
 * Otherwise this door would tell anyone who has an account, which is exactly
 * the question the page refuses to answer. 201 and not 200 because, to the
 * caller, a click was recorded in both cases, and it keeps this answer apart
 * from the 200 of the consent refusal, which depends on the territory, not on
 * the name.
 *
 * `tuggi_attr` is neither read nor written, and the answer carries no partner
 * and no account id (BR-B2B-037 item 6.c, BR-USUARIO-042).
 */
async function captureInvite(data: Record<string, unknown>, address: string, originAllowed: boolean): Promise<NextResponse> {
  const limit = await registerCaptureAttempt(address);
  if (!limit.allowed) return tooManyRequests("too_many_captures", limit.retryAfterSeconds);

  // One opening, one thing (BR-B2B-037 item 6.c): a body naming both owners is malformed.
  if (data.partner_id !== undefined) {
    return NextResponse.json({ error: "invite and partner_id together" }, { status: 400 });
  }

  const inviter = typeof data.invite === "string" ? await inviterOfInvite(data.invite) : null;
  let clickId = crypto.randomUUID();
  if (inviter) {
    // A FAILED WRITE ANSWERS LIKE NO OWNER (item 6.d). Letting it reach the
    // 500 of POST would answer differently only for a name that has an
    // account. The cost is one lost suggestion; the friend still pastes the
    // @. Not the partner's rule: there a lost write is a lost commission and
    // has to surface. The code only: no address, no @, no account.
    try {
      // The invite's fixed origin is an origin column like any other: without
      // the origin switch, in a gated territory, the row goes without it
      // (BR-USUARIO-033 item 8.c.ii). The fixed label of the Play link is a
      // different thing and stays outside the gate (item 5).
      clickId = await writeClick(
        { inviter_profile_id: inviter },
        data,
        originAllowed ? originFieldsOf(INVITE_ORIGIN) : {}
      );
    } catch (error: unknown) {
      const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
      console.warn("[attribution] invite click not written", { code: typeof code === "string" ? code : "none" });
    }
  }
  return NextResponse.json({ click_id: clickId }, { status: 201 });
}

/**
 * The visit of a page from outside the site (#1370, epic #1367): one row with
 * no owner, its origin and its UTM. It is what lets the app record where an
 * install came from when no partner and no invite brought it, matched by the
 * IPv4 the page completes afterwards (contract §4a).
 *
 * Reached only when the origin's own verdict allows it (`originAllowed`), and
 * it spends the same write budget before anything in the body is trusted. A
 * declared robot is answered without a row and without spending it: a crawler
 * that runs the page's script is not a visit anyone installs from. A body
 * without a usable origin is a 400: the row would say nothing.
 *
 * `tuggi_attr` is neither read nor written: a visit is nobody's first touch.
 *
 * THE OWNED PAGES COME HERE TOO, in a gated territory with only the origin
 * switch on (BR-USUARIO-033 item 8.c.iii, #1374). A body naming a partner or
 * an invite is then written as a visit with no owner: the origin, the UTM and
 * the landing page the body carries (`partner` or `route`), or for an invite
 * its fixed origin and no UTM (BR-MONETIZACAO-085 item 2.g.i). The partner id
 * and the invite are ignored, never resolved, so no row is ever anybody's and
 * no @ is ever suggested from it, even when the UTM names the partner. The id
 * goes back as `visit_id` and `click_id` stays null: the page completes the
 * row's IPv4 with it, and has no token to put in the Play link nor in the
 * clipboard.
 */
async function captureVisit(req: Request, data: Record<string, unknown>, address: string): Promise<NextResponse> {
  if (isDeclaredRobot(req.headers.get("user-agent"))) {
    return NextResponse.json({ click_id: null }, { status: 200 });
  }
  const limit = await registerCaptureAttempt(address);
  if (!limit.allowed) return tooManyRequests("too_many_captures", limit.retryAfterSeconds);

  const invite = data.invite !== undefined;
  const owned = invite || data.partner_id !== undefined;
  const origin = invite ? originColumnsOf(originFieldsOf(INVITE_ORIGIN)) : originColumnsOf(data);
  if (!origin) return NextResponse.json({ error: "Invalid origin" }, { status: 400 });

  const clickId = await writeClick({}, data, invite ? origin : { ...utmColumnsOf(data), ...origin });
  return owned
    ? NextResponse.json({ click_id: null, visit_id: clickId }, { status: 201 })
    : NextResponse.json({ click_id: clickId }, { status: 201 });
}

export async function POST(req: Request) {
  try {
    const edgeProven = requestCameThroughOurEdge(req.headers);
    const gate = attributionGateOf(req.headers, edgeProven);

    // THE SIGNAL BR-USUARIO-033 ASKS FOR. An undetermined territory is gated,
    // and a gate that closes silently is a capture that stops paying partners
    // with nobody noticing. Logged on EVERY occurrence and not once per
    // process: here the frequency IS the finding — a handful of lines is a
    // proxy or a bot, a flood is a broken edge configuration. No IP, no user
    // agent, no partner: the counting BR-USUARIO-033 item 7 permits is
    // aggregate, and nothing here can re-find the person.
    if (!gate.country) {
      console.warn(
        "[attribution] territory not determined — capture gated (BR-USUARIO-033)",
        { edgeProven }
      );
    }
    // Item 8.c.i: neither switch, nothing at all.
    if (!gate.allowed && !gate.originAllowed) return refuseWithoutConsent();

    // THE ADDRESS IS STILL READ, AND IT NO LONGER REACHES THE ROW — 2026-09-03,
    // card #682. It is the key of the rate limiter, which is the only barrier
    // in front of this `service_role` write, so removing the reading would
    // remove the barrier; what was removed is the COLUMN. This route observes
    // IPv6 and nothing else in practice (measured: 100% of real clicks arrive
    // in `2804:…`, because every hostname Cloudflare proxies publishes AAAA),
    // and IPv6 is no longer kept: the operator chose on 2026-09-03 to store the
    // less identifying family only, and an IPv4 under CGNAT points at a crowd
    // where a /64 prefix identifies a household. The one address that enters the
    // database now comes from the `attribution-ip` Edge Function of the app
    // (contract §4a, #988), which reaches Supabase over IPv4 and can only
    // complete a row this handler wrote, so this gate is also its gate.
    //
    // `clientAddressOf` stays the single owner of the reading, shared with the
    // limiter — and `unknown` is a perfectly good counter key, so there is no
    // loopback fallback any more: it existed only because the column was NOT
    // NULL, and there is no column.
    const address = clientAddressOf(req.headers);

    // THE BODY DECIDES WHICH OF THE TWO CAPTURES THIS IS, so it is read before
    // the cookie, and nothing in it is trusted yet: each branch counts the
    // attempt against its budget before it validates a field, so a flood of
    // junk is still counted like any other attempt. A body that is not JSON is
    // an empty one, and fails the partner check below as a 400.
    const parsed: unknown = await req.json().catch(() => null);
    const data: Record<string, unknown> =
      typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};

    // Item 8.c.iii: only the origin switch. Whatever the page, at most a visit
    // with no owner, decided before the cookie is read: the read of
    // `tuggi_attr` is the attribution's, and it is off.
    if (!gate.allowed) return await captureVisit(req, data, address);

    // An invite page's click (#1365): its own branch, before the cookie is
    // read, because the invite never touches `tuggi_attr` (BR-B2B-037 item 6.c).
    if (data.invite !== undefined) return await captureInvite(data, address, gate.originAllowed);

    // A visit (#1370): no owner named at all. Its own branch, before the
    // cookie is read, for the same reason as the invite. With only the
    // attribution switch on it is refused with the same typed 200 as a
    // refusal without any (BR-USUARIO-033 item 8.c.ii): the page has nothing
    // to retry, and nothing is counted nor written.
    if (data.partner_id === undefined) {
      return gate.originAllowed ? await captureVisit(req, data, address) : refuseWithoutConsent();
    }

    // FIRST TOUCH, ENFORCED ON THE SERVER (BR-B2B-002). The browser also skips
    // the call when it already holds a cookie, but that check is a page away
    // from the write and this one is not: a visitor who scanned a second QR
    // gets the id of the FIRST click back, no second row is written, and the
    // second partner earns nothing from a visit it did not cause.
    //
    // AND IT IS DECIDED BEFORE THE WRITE BUDGET IS TOUCHED. Do not "simplify"
    // this by counting once, above both branches — that is what it used to do,
    // and it is a defect: a request that writes NOTHING was spending a slot of
    // the 30/h that belongs to first touches. Since the consent gate
    // (BR-USUARIO-033) put the reading of `tuggi_attr` behind a same-origin
    // verdict, `PartnerHero` posts on every load of an already-attributed
    // visitor, so on the shared Wi-Fi of a rental desk a reload was quietly
    // spending a stranger's first touch — and a first touch lost is a
    // commission lost, with nothing in the log to say so.
    //
    // The read is counted too, just against its own budget (`ECHO_BUCKET`), and
    // that is deliberate: the cookie is the client's, anyone can forge two
    // well-formed UUIDs and land here, so this branch may not be the one path
    // through a public door with no ceiling at all. What the forger gets is his
    // own value echoed back and no row; what he does not get is the write
    // budget of the address he shares. The reasoning for both numbers is in
    // `@/lib/attribution-limits`.
    const existing = parseAttribution(readCookie(req.headers.get("cookie"), ATTRIBUTION_COOKIE));
    if (existing) {
      const echo = await registerEchoAttempt(address);
      if (!echo.allowed) return tooManyRequests("too_many_reads", echo.retryAfterSeconds);

      return NextResponse.json(
        { click_id: existing.click_id, partner_id: existing.partner_id, first_touch: false },
        { status: 200 }
      );
    }

    const limit = await registerCaptureAttempt(address);
    if (!limit.allowed) return tooManyRequests("too_many_captures", limit.retryAfterSeconds);

    const partnerId = typeof data.partner_id === "string" ? data.partner_id.trim() : "";

    // Rejected before the write, not after: a malformed id can never match an
    // install, so the row would only ever be noise in the match window. The
    // internal Tuggi client is refused by the same call — it is a row in
    // partner.clients, it refers nobody, and a fingerprint for it is a row that
    // can only ever credit us to ourselves.
    if (!isAttributablePartnerId(partnerId)) {
      return NextResponse.json({ error: "Invalid partner_id" }, { status: 400 });
    }

    // The origin of the partner's row is the page's, when it is usable; a
    // malformed one is dropped, never the click. Without the origin switch,
    // in a gated territory, it is dropped too (BR-USUARIO-033 item 8.c.ii),
    // and the row stays what it was before #1370, partner and campaign.
    const origin = gate.originAllowed ? originColumnsOf(data) : null;
    const clickId = await writeClick({ partner_id: partnerId }, data, {
      ...utmColumnsOf(data),
      ...(origin ?? {}),
    });

    const response = NextResponse.json(
      { click_id: clickId, partner_id: partnerId, first_touch: true },
      { status: 201 }
    );
    // Set here and not in the browser so the write is atomic with the row that
    // it names. Not HttpOnly on purpose: every store CTA of the site is a
    // client component and reads this to build its link.
    response.cookies.set({
      name: ATTRIBUTION_COOKIE,
      value: serializeAttribution({
        partner_id: partnerId,
        click_id: clickId,
        ts: new Date().toISOString(),
      }),
      maxAge: ATTRIBUTION_COOKIE_MAX_AGE_SECONDS,
      path: "/",
      sameSite: "lax",
      httpOnly: false,
      // Secure follows the SCHEME OF THE REQUEST and not NODE_ENV: production
      // is always https behind Cloudflare, so it is always set there, while a
      // local `next start` (and the e2e suite) speaks plain http, where a
      // Secure cookie is simply dropped and the whole flow becomes untestable
      // outside production.
      secure: isHttps(req),
    });
    return response;
  } catch (error: unknown) {
    console.error(
      "Attribution API Error:",
      error instanceof Error ? error.message : "unknown error"
    );
    return NextResponse.json({ error: "Internal Server Error" }, {
      status: 500,
    });
  }
}
