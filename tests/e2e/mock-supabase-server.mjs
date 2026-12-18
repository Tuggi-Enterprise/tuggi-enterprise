// Standalone PostgREST double for the /d/<slug> partner flow and for the two
// tables the site writes to: drive.click_fingerprints (attribution) and
// campaign.inbound_leads (the lead forms of /contact and /partners).
//
// Why a mock server instead of hitting the real project: the festival's
// core.clients.avatar_url is NULL in production today (the CMS backend used to
// drop the field on write; already fixed elsewhere, but the row was never
// rewritten). Testing the "with logo" branch of PartnerHero therefore has no
// real fixture to point at, and the task explicitly rules out writing to the
// DB to manufacture one. This server answers the exact two REST calls
// src/lib/partner.ts makes for a /d/<slug> request that resolves to a plain
// partner (no coupon, no welcome POI), so the two PartnerHero variants
// (with/without a partner logo) are both reachable from a local build with no
// production dependency and no writes.
//
// Started by Playwright's `webServer` (see playwright.config.ts) before
// `next start` boots, and torn down with it. Run it by hand for debugging:
//   MOCK_SUPABASE_PORT=4010 node tests/e2e/mock-supabase-server.mjs
import http from "node:http";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const PORT = Number(process.env.MOCK_SUPABASE_PORT || 4010);
// The welcome audio is served by the app under test itself (public/audio), so
// the fixture needs to know where that is. A real row points at Supabase
// Storage; what matters to the page is that the URL decodes as audio.
const APP_PORT = Number(process.env.APP_PORT || 3100);
const HOST = "127.0.0.1";

/** Long enough to exercise the description's collapse control (maxDescLength = 220). */
const WELCOME_DESCRIPTION =
  "Welcome to the Delícias do Vale do Café festival, here in Conservatória. What reaches your plate started two centuries ago, on the farms coffee built. In the 19th century the coffee barons raised the manor houses that still line these roads, and the kitchens that fed them became the cuisine you are about to taste.";

// The avatar_url below is deliberately "https://" even though this server only
// speaks plain HTTP: src/lib/storage.ts#isPublicStorageUrl only string-matches
// protocol + host + path, it never dials the URL. Next's own image optimizer
// *does* dial it server-side to fetch pixels, and that dial is refused before
// it even gets to the protocol mismatch — Next's SSRF guard rejects any
// upstream that resolves to a private IP ("upstream image ... resolved to
// private ip [\"127.0.0.1\"]"), which 127.0.0.1 always is. That block is
// specific to this local fixture (the real Supabase project is a public
// host, so production never hits it) — the "with logo" screenshot baseline
// therefore shows a broken-image glyph in place of the seal. Known, disclosed
// gap in the fixture, not a product bug: the layout assertions in
// partner-hero.spec.ts (divider present, width constrained, no overflow)
// check the box model, not the decoded pixels.
const CLIENTS_BY_SLUG = {
  // Person partners without a place (#1333, BR-B2B-067 item 2.d): the slug is
  // the @, and the client name is the civil name of the term's party, which
  // the page must never show (BR-USUARIO-050 item 2).
  "e2e.influencer": {
    id: "8a8a8a8a-8a8a-4a8a-8a8a-8a8a8a8a8a8a",
    slug: "e2e.influencer",
    status: "approved",
    updated_at: "2026-11-29T00:00:00Z",
    name: "Marina Civil Teixeira",
    company_name: "Marina Civil Teixeira",
    welcome_poi_id: null,
    metadata: null,
    client_type: "influencer",
    website: null,
    social_handle: null,
    avatar_url: null,
  },
  "e2e-motorista": {
    id: "8b8b8b8b-8b8b-4b8b-8b8b-8b8b8b8b8b8b",
    slug: "e2e-motorista",
    status: "approved",
    updated_at: "2026-11-29T00:00:00Z",
    name: "Roberto Civil Andrade",
    company_name: "Roberto Civil Andrade",
    welcome_poi_id: null,
    metadata: null,
    client_type: "driver",
    website: null,
    social_handle: null,
    avatar_url: null,
  },
  "e2e-guia": {
    id: "8c8c8c8c-8c8c-4c8c-8c8c-8c8c8c8c8c8c",
    slug: "e2e-guia",
    status: "approved",
    updated_at: "2026-11-29T00:00:00Z",
    name: "Joana Civil Prado",
    company_name: "Joana Civil Prado",
    welcome_poi_id: null,
    metadata: null,
    client_type: "tour_guide",
    website: null,
    social_handle: null,
    avatar_url: null,
  },
  "e2e-influencer-encerrado": {
    id: "8d8d8d8d-8d8d-4d8d-8d8d-8d8d8d8d8d8d",
    slug: "e2e-influencer-encerrado",
    status: "approved",
    updated_at: "2026-11-29T00:00:00Z",
    name: "Paula Civil Encerrada",
    company_name: "Paula Civil Encerrada",
    welcome_poi_id: null,
    metadata: null,
    client_type: "influencer",
    website: null,
    social_handle: null,
    avatar_url: null,
  },
  // A driver whose resolver call fails, so `/d/` falls back to this record,
  // and an influencer the resolver already answers as `kind: minimal` (#1333).
  "e2e-motorista-sem-resolvedor": {
    id: "8e8e8e8e-8e8e-4e8e-8e8e-8e8e8e8e8e8e",
    slug: "e2e-motorista-sem-resolvedor",
    status: "approved",
    updated_at: "2026-11-29T00:00:00Z",
    name: "Lucas Civil Fallback",
    company_name: "Lucas Civil Fallback",
    welcome_poi_id: null,
    metadata: null,
    client_type: "driver",
    website: null,
    social_handle: null,
    avatar_url: null,
  },
  "e2e-influencer-minima": {
    id: "8f8f8f8f-8f8f-4f8f-8f8f-8f8f8f8f8f8f",
    slug: "e2e-influencer-minima",
    status: "approved",
    updated_at: "2026-11-29T00:00:00Z",
    name: "Clara Civil Minima",
    company_name: "Clara Civil Minima",
    welcome_poi_id: null,
    metadata: null,
    client_type: "influencer",
    website: null,
    social_handle: null,
    avatar_url: null,
  },
  "e2e-sem-logo": {
    id: "11111111-1111-4111-8111-111111111111",
    slug: "e2e-sem-logo",
    status: "approved",
    updated_at: "2026-08-01T00:00:00Z",
    name: null,
    company_name: "Delícias do Vale do Café",
    welcome_poi_id: null,
    metadata: null,
    client_type: "restaurant",
    website: null,
    social_handle: null,
    avatar_url: null,
  },
  // The campaign fixture: a seal switches the whole layout, and the welcome POI
  // gives it the two pieces the mobile fold budget is measured against — the
  // audio player (the product, which has to sit inside the first fold) and the
  // partner's own welcome text with its collapse control.
  "e2e-com-logo": {
    id: "22222222-2222-4222-8222-222222222222",
    slug: "e2e-com-logo",
    status: "approved",
    updated_at: "2026-08-02T00:00:00Z",
    name: null,
    company_name: "Delícias do Vale do Café",
    welcome_poi_id: "33333333-3333-4333-8333-333333333333",
    metadata: null,
    client_type: "restaurant",
    website: "https://delicias.example",
    social_handle: "@deliciasdovale",
    avatar_url: `https://${HOST}:${PORT}/storage/v1/object/public/partners/e2e-logo.png`,
  },
  // A short name with the whole brand (#1254): the approved logo, the colour
  // pair and the photo of its welcome POI.
  "e2e-hotel-foto": {
    id: "88888888-8888-4888-8888-888888888888",
    slug: "e2e-hotel-foto",
    status: "approved",
    updated_at: "2026-11-24T00:00:00Z",
    name: "Hotel Mar Azul",
    company_name: null,
    welcome_poi_id: "89898989-8989-4989-8989-898989898989",
    metadata: null,
    client_type: "hotel",
    website: null,
    social_handle: null,
    avatar_url: null,
  },
  // The two names disagree on purpose: `name` is the trade name on the sign,
  // `company_name` is the legal name on the contract. `/d/{slug}` must show the
  // trade name — the real `Cozi +` row is what exposed the inverted order.
  "e2e-nome-fantasia": {
    id: "44444444-4444-4444-8444-444444444444",
    slug: "e2e-nome-fantasia",
    status: "approved",
    updated_at: "2026-08-03T00:00:00Z",
    name: "Cozi +",
    company_name: "Cozimais Restaurante e Café",
    welcome_poi_id: null,
    metadata: null,
    client_type: "restaurant",
    website: null,
    social_handle: null,
    avatar_url: null,
  },
  // A hotel whose networks come from the resolver (BR-B2B-061 item 6): its
  // free-text `social_handle` must give way to them on the page.
  "e2e-hotel-redes": {
    id: "66666666-6666-4666-8666-666666666666",
    slug: "e2e-hotel-redes",
    status: "approved",
    updated_at: "2026-11-09T00:00:00Z",
    name: "Hotel das Redes",
    company_name: null,
    welcome_poi_id: null,
    metadata: null,
    client_type: "hotel",
    website: "https://hotelredes.example",
    social_handle: "@hotelredes",
    avatar_url: null,
  },
  // Tuggi's own row (`TUGGI_PARTNER_ID`, src/lib/app-meta.ts): `/@tuggi`, the
  // download page every "Download" of the site lands on, keeps the download
  // layout and its floating CTA (#1254). The build-time list leaves it out by
  // its id, as in production, so it adds no sitemap entry.
  tuggi: {
    id: "8be94d35-282d-46bf-bc12-6fcd2f83a432",
    slug: "tuggi",
    status: "approved",
    updated_at: "2026-08-01T00:00:00Z",
    name: "Tuggi",
    company_name: null,
    welcome_poi_id: "33333333-3333-4333-8333-333333333333",
    metadata: null,
    client_type: null,
    website: null,
    social_handle: null,
    avatar_url: null,
  },
  // A client whose contract ended (BR-B2B-067 item 6): the page stays, the
  // capture does not. Not `approved`, so the build-time lists leave it out.
  "e2e-encerrado": {
    id: "55555555-5555-4555-8555-555555555555",
    slug: "e2e-encerrado",
    status: "inactive",
    updated_at: "2026-08-04T00:00:00Z",
    name: "Pousada Encerrada",
    company_name: null,
    welcome_poi_id: null,
    metadata: null,
    client_type: "hotel",
    website: null,
    social_handle: null,
    avatar_url: null,
  },
  // Approved is a filter, not a formality: this row exists so the build-time
  // enumeration below can be caught listing a partner that has no public page
  // yet. Its /d/<slug> still resolves — `resolvePartner` matches on the slug
  // alone — so what it proves is exactly the filter, and nothing else.
  "e2e-nao-aprovado": {
    id: "55555555-5555-4555-8555-555555555555",
    slug: "e2e-nao-aprovado",
    status: "pending",
    updated_at: "2026-08-04T00:00:00Z",
    name: "Ainda em análise",
    company_name: "Ainda em análise Ltda.",
    welcome_poi_id: null,
    metadata: null,
    client_type: "restaurant",
    website: null,
    social_handle: null,
    avatar_url: null,
  },
};

/**
 * Rows the app inserted into drive.click_fingerprints, keyed by partner_id and
 * readable back over `GET /__fingerprints?partner_id=...`. This is how the
 * attribution route's server-side decisions become observable from a test: what
 * matters about a fingerprint is the value that got *stored* (above all the IP,
 * which the route must take from the edge header and never from the caller's
 * body), and there is no other way to see it from the browser side.
 */
const fingerprintsByPartner = new Map();
/** The same rows by id (the click_id), for a page test whose partner is a shared fixture. */
const fingerprintsById = new Map();

/**
 * The campaign that makes the double answer like a database without the UTM
 * columns of 20261125160000 (PGRST204, an unknown column): how a test proves
 * that the route still writes the click when its campaign is refused.
 */
const UTM_COLUMN_MISSING_CAMPAIGN = "e2e-utm-column-missing";

/**
 * The same for the origin columns of epic #1367 (#1370): a source that makes
 * the double answer like a database without `origin_source` (PGRST204).
 */
const ORIGIN_COLUMN_MISSING_SOURCE = "e2e-origin-column-missing";

/**
 * Rows the app inserted into campaign.inbound_leads, readable back over
 * `GET /__leads`. The partnership form of #294 is only verifiable from what
 * *arrived*: whether the WhatsApp-only path stores a row at all, and whether
 * the phone was normalized to E.164 before the POST rather than after it.
 */
const inboundLeads = [];

/**
 * Every row the site upserted into `marketing.email_unsubscribes`, in order,
 * readable at `GET /__unsubscribes` and clearable at `DELETE /__unsubscribes`.
 *
 * This one exists to prove a NEGATIVE. The unsubscribe page used to record the
 * opt-out while rendering, and rendering is a GET — so a link scanner, a
 * corporate prefetch or a chat unfurl unsubscribed the reader without a click.
 * A test can only show that is fixed by opening the page and finding this list
 * still empty, which needs the list.
 */
const emailUnsubscribes = [];

/**
 * The three CHECK constraints of the real table, as migration `20260812150000`
 * (card #302) leaves them — it widened the business-type domain that migration
 * `20260812130000` (card #295) had created.
 *
 * The domain below is transcribed from `pg_get_constraintdef` on purpose and is
 * **not** derived from `src/lib/business-types.ts`: deriving it would make the
 * double agree with whatever the app produces, which is the one thing it exists
 * to disagree with.
 *
 * The double enforces them **on purpose**: production refuses a malformed row
 * with SQLSTATE 23514, PostgREST turns that into a 400, and `/api/leads` turns
 * *that* into a 500 — a lead lost. A mock that accepts everything would let the
 * one defect this form exists to avoid pass the suite green.
 */
function checkViolation(row) {
  const filled = (value) => typeof value === "string" && value.trim() !== "";
  if (row.phone_e164 != null && !/^\+[1-9]\d{1,14}$/.test(row.phone_e164)) {
    return "inbound_leads_phone_e164_formato";
  }
  const domain = [
    "restaurant_bar",
    "hotel_inn",
    "tours_activities",
    "transfer",
    "car_rental",
    "motorhome",
    "other",
  ];
  if (row.business_type != null && !domain.includes(row.business_type)) {
    return "inbound_leads_business_type_dominio";
  }
  if (!filled(row.email) && !filled(row.phone_e164)) {
    return "inbound_leads_contato_minimo";
  }
  return null;
}

/**
 * Which API key the app presented, per `METHOD /path`, last call wins.
 *
 * The double does not *check* the key — it records it. The two keys are given
 * different values by playwright.config.ts, so the value observed here names
 * the environment variable the code path read, which is the only way to prove
 * from outside that `/api/leads` connects with the publishable key while the
 * other three still connect with service_role. Asserting that against a source
 * comment would prove nothing.
 */
const apiKeyByRoute = new Map();

/**
 * `core.record_partner_form_attempt`, as a counter of timestamps per client
 * hash. It is the barrier the public route stands behind, so the double
 * implements the count instead of always answering `allowed: true`: a mock that
 * never says no would leave the one refusal this route exists for untested.
 */
const attemptsByHash = new Map();

function recordAttempt(clientHash, windowSeconds, maxAttempts) {
  const now = Date.now();
  const floor = now - windowSeconds * 1000;
  const kept = (attemptsByHash.get(clientHash) ?? []).filter((at) => at > floor);

  if (kept.length >= maxAttempts) {
    attemptsByHash.set(clientHash, kept);
    const oldest = Math.min(...kept);
    return {
      allowed: false,
      retry_after_seconds: Math.max(1, Math.ceil((oldest + windowSeconds * 1000 - now) / 1000)),
    };
  }

  kept.push(now);
  attemptsByHash.set(clientHash, kept);
  return { allowed: true, retry_after_seconds: 0 };
}

/** `tax_id=in.("a","b")` → ["a", "b"]. */
function readInFilter(url, column) {
  const raw = url.searchParams.get(column);
  if (!raw?.startsWith("in.")) return null;
  return raw
    .slice(3)
    .replace(/^\(|\)$/g, "")
    .split(",")
    .map((value) => value.trim().replace(/^"|"$/g, ""));
}

/**
 * The same, keyed by the lead's email — because `campaign.inbound_leads` is
 * written by two different routes (`/api/leads` and the fallback of
 * `/api/data-deletion`) with two different keys, and the path alone cannot
 * tell them apart.
 */
const apiKeyByLeadEmail = new Map();

/** supabase-js sends the key twice: as `apikey` and as a bearer token. */
function readApiKey(req) {
  const header = req.headers["apikey"];
  if (typeof header === "string" && header) return header;
  const auth = req.headers["authorization"];
  return typeof auth === "string" ? auth.replace(/^Bearer\s+/i, "") : null;
}

/**
 * `drive.get_coupon_preview` envelopes, shaped as migration
 * 20260928120000 returns them (BR-MONETIZACAO-047): `grant_kind` names the
 * concession, `days` is null on a `minutes` coupon and `minutes` is null on an
 * `until` one. Owned by Tuggi (no owner client), so the hero is the plain one.
 */
const COUPON_FIXTURES = {
  E2EHORAS2: { grant_kind: "minutes", minutes: 120, days: null, owner_client_id: null },
  E2EHORA1: { grant_kind: "minutes", minutes: 60, days: null, owner_client_id: null },
  E2EDIAS7: { grant_kind: "until", minutes: null, days: 7, owner_client_id: null },
  // Owned by a partner: the coupon keeps the download layout, with the
  // partner's referral line above it (DS-COMPONENTE-110, edge case).
  E2EPARCEIRO: {
    grant_kind: "minutes",
    minutes: 60,
    days: null,
    owner_client_id: "22222222-2222-4222-8222-222222222222",
    owner_slug: "e2e-com-logo",
    owner_name: "Delícias do Vale do Café",
    owner_poi_id: null,
    owner_avatar_url: null,
  },
};

/** Invite codes of /c/<code> (card #840): code → inviter's nickname. */
const REFERRAL_FIXTURES = {
  "7K3MQ2": "PioneerMystic510",
};
/**
 * Names of /c/@nome (card #1135), by comparison key (BR-USUARIO-050 item 5:
 * case and separators do not count) → the inviter's CURRENT nickname. The
 * second entry is an old @ still held by its account (item 8.b).
 */
const REFERRAL_NAME_FIXTURES = {
  pioneermystic510: "PioneerMystic510",
  oldpioneer: "PioneerMystic510",
};
const referralNameKey = (name) => name.toLowerCase().replace(/[._-]/g, "");
/** Every `p_code` the invite page asked about, in order. */
const referralLookups = [];
/**
 * `drive.invite_click_owner_v1` (#1365, contract atribuicao-de-parceiro.md
 * §1.1): the account behind an invite, for the click route only. The inviter
 * of the fixtures above, by code and by @ (comparison key). `e2e.criadora` has
 * a partner page, and the double still answers an account for it, so a spec
 * can prove the route refuses by the page resolver before it asks.
 */
const INVITE_OWNER_ID = "1a2b3c4d-0000-4000-8000-00000000c0de";
const INVITE_OWNER_CREATOR_ID = "1a2b3c4d-0000-4000-8000-0000000c4ea7";
const inviteOwnerOf = (input) => {
  if (input.startsWith("@")) {
    const key = referralNameKey(input.slice(1));
    if (REFERRAL_NAME_FIXTURES[key]) return INVITE_OWNER_ID;
    return key === "e2ecriadora" ? INVITE_OWNER_CREATOR_ID : null;
  }
  return REFERRAL_FIXTURES[input] ? INVITE_OWNER_ID : null;
};
/** Every `p_invite` the click route asked about, in order. */
const inviteOwnerLookups = [];
/** A user agent whose click the double refuses as Postgres refuses a NUL (22P05): the write fails after the owner is known. */
const INSERT_REFUSED_USER_AGENT = "e2e-insert-refused";

/** A code the double answers as if the function were not deployed (PGRST202), for the route's "same answer" proof. */
const INVITE_OWNER_FUNCTION_MISSING = "XPGRST";
/** Every `p_name` `partner.resolve_public_page` was asked about, in order. */
const publicPageLookups = [];

/**
 * Routes of `/r/<slug>` (card #946), shaped as `core.get_custom_route_by_slug`
 * of #943 answers them: the row always comes when the route exists, with
 * `availability`; for a stranger the name is null in review and after
 * moderation. `slug` is the CURRENT one, so an old slug answers the new one.
 * A slug not listed answers no row; `e2e-sem-funcao` answers PGRST202, the
 * migration not applied yet.
 */
/**
 * `core.record_route_link_opening_v1` (#1351, contract link-da-rota.md §5b):
 * every call is kept, `{ route_id }`, readable at `GET /__route-openings?route_id=`,
 * the failing ones included. `broken` answers 503 and `slow` answers after
 * ROUTE_OPENING_SLOW_MS, so a spec can tell the page never waits on it.
 */
const ROUTE_OPENING_IDS = {
  counted: "13510001-5b6c-4d7e-8f90-a1b2c3d4e5f6",
  broken: "13510002-5b6c-4d7e-8f90-a1b2c3d4e5f6",
  slow: "13510003-5b6c-4d7e-8f90-a1b2c3d4e5f6",
  review: "13510004-5b6c-4d7e-8f90-a1b2c3d4e5f6",
};
const ROUTE_OPENING_SLOW_MS = 6000;
const routeOpenings = [];

const ROUTE_ROW = {
  id: "6a1f3c2e-9b7d-4e21-8f00-1c2d3e4f5a6b",
  name: "Litoral Norte",
  translated_name: null,
  region: "Ubatuba",
  country: "Brasil",
  stops_count: 4,
  partner_name: null,
  slug: "litoral-norte",
  availability: "ok",
  is_mine: false,
};
/**
 * A route with event stops (#1623, contract banco-para-app.md Part 52), as the
 * overload with `p_with_events: true` answers: a paid event with the author's
 * ticket offer, a free one with no ticket, a priced one with the organizer's
 * `ticket_url` and no offer. Dates are far ahead: the database drops the ended
 * ones, the page filters nothing.
 */
const EVENT_STOP_BASE = { kind: "event", lat: -23.43, lng: -45.08, photo_keys: [], description: "" };
const ROUTE_WITH_EVENTS = {
  ...ROUTE_ROW,
  id: "9d4a6f51-2eaf-4154-b233-4f5a6b7c8d9e",
  name: "Fim de semana de festival",
  slug: "roteiro-com-evento",
  stops: [
    { kind: "poi", ref: "a1111111-1111-4111-8111-111111111111", title: "Praia Grande", lat: -23.4, lng: -45.1 },
    {
      ...EVENT_STOP_BASE,
      ref: "e1111111-1111-4111-8111-111111111111",
      title: "Festival do Mar",
      event: {
        name: "Festival do Mar",
        starts_at: "2030-07-12T22:00:00Z",
        ends_at: "2030-07-13T02:00:00Z",
        timezone: "America/Sao_Paulo",
        is_free: false,
        price_min: 80,
        currency: "BRL",
        ticket_url: null,
        event_id: "ee111111-1111-4111-8111-111111111111",
      },
      offer: {
        offer_id: "0f111111-1111-4111-8111-111111111111",
        owner_kind: "creator",
        name: "Ingresso do Festival do Mar",
        benefit: "Compre o ingresso pelo link do autor",
        seal: "affiliate",
        redeem_methods: ["link"],
        link_url: "https://ingressos.example.com/festival-do-mar?ref=autor",
      },
      author_tie: true,
    },
    {
      ...EVENT_STOP_BASE,
      ref: "e2222222-2222-4222-8222-222222222222",
      title: "Roda de samba na praça",
      event: {
        name: "Roda de samba na praça",
        starts_at: "2030-07-14T19:00:00Z",
        ends_at: "2030-07-14T22:00:00Z",
        timezone: "America/Sao_Paulo",
        is_free: true,
        ticket_url: null,
        event_id: "ee222222-2222-4222-8222-222222222222",
      },
    },
    {
      ...EVENT_STOP_BASE,
      ref: "e3333333-3333-4333-8333-333333333333",
      title: "Show na orla",
      event: {
        name: "Show na orla",
        starts_at: "2030-07-15T23:00:00Z",
        ends_at: "2030-07-16T01:00:00Z",
        timezone: "America/Sao_Paulo",
        is_free: false,
        price_min: 50,
        currency: "BRL",
        ticket_url: "https://bilheteria.example.com/show-na-orla",
        event_id: "ee333333-3333-4333-8333-333333333333",
      },
    },
  ],
};
const ROUTE_FIXTURES = {
  "litoral-norte": ROUTE_ROW,
  "roteiro-com-evento": ROUTE_WITH_EVENTS,
  "litoral-antigo": ROUTE_ROW,
  "roteiro-vencido": { ...ROUTE_ROW, id: "7b2e4d3f-0c8e-4f32-9011-2d3e4f5a6b7c", slug: "roteiro-vencido", availability: "expired" },
  "roteiro-do-hotel-3f9a1c": {
    ...ROUTE_ROW,
    id: "8c3f5e40-1d9f-4043-a122-3e4f5a6b7c8d",
    name: "Roteiro do Hotel",
    slug: "roteiro-do-hotel-3f9a1c",
    stops_count: 0,
    region: null,
    country: null,
    partner_name: "Pousada Mar Azul",
  },
  // Creators' routes (#1222): the share meta below names their author.
  "roteiro-da-criadora-k3v9q2mz7c0d": {
    ...ROUTE_ROW,
    id: "1222a001-5b6c-4d7e-8f90-a1b2c3d4e5f6",
    name: "Praias de Arraial",
    slug: "roteiro-da-criadora-k3v9q2mz7c0d",
    region: "Arraial do Cabo",
  },
  "roteiro-de-lisboa-m4x8w2r6t0yq": {
    ...ROUTE_ROW,
    id: "1222a002-5b6c-4d7e-8f90-a1b2c3d4e5f6",
    name: "Lisboa a pé",
    slug: "roteiro-de-lisboa-m4x8w2r6t0yq",
    region: "Lisboa",
    country: "Portugal",
  },
  "roteiro-sem-capa-p3n7v1c5x9za": {
    ...ROUTE_ROW,
    id: "1222a003-5b6c-4d7e-8f90-a1b2c3d4e5f6",
    name: "Sem capa",
    slug: "roteiro-sem-capa-p3n7v1c5x9za",
  },
  "capa-recusada-h2j6k0m4q8st": {
    ...ROUTE_ROW,
    id: "1222a004-5b6c-4d7e-8f90-a1b2c3d4e5f6",
    name: "Capa recusada",
    slug: "capa-recusada-h2j6k0m4q8st",
  },
  // The author of the route (#1597, BR-ROTA-013 item 5): the @ and the photo.
  "roteiro-com-autor": {
    ...ROUTE_ROW,
    id: "1597a001-5b6c-4d7e-8f90-a1b2c3d4e5f6",
    name: "Noronha Guide",
    slug: "roteiro-com-autor",
    author_handle: "noronha.guide",
    author_photo_url: "https://tuggi.app/@noronha.guide/photo?v=abc123_-XYZ09",
  },
  "roteiro-com-autor-sem-foto": {
    ...ROUTE_ROW,
    id: "1597a002-5b6c-4d7e-8f90-a1b2c3d4e5f6",
    name: "Autor sem foto",
    slug: "roteiro-com-autor-sem-foto",
    author_handle: "sem.foto",
    author_photo_url: null,
  },
  "roteiro-com-foto-de-fora": {
    ...ROUTE_ROW,
    id: "1597a003-5b6c-4d7e-8f90-a1b2c3d4e5f6",
    name: "Foto de fora",
    slug: "roteiro-com-foto-de-fora",
    author_handle: "foto.de.fora",
    author_photo_url: "https://evil.example/@foto.de.fora/photo",
  },
  // The post of origin and the cover together (#1597).
  "roteiro-com-autor-e-capa": {
    ...ROUTE_ROW,
    id: "1597a004-5b6c-4d7e-8f90-a1b2c3d4e5f6",
    name: "Noronha com capa",
    slug: "roteiro-com-autor-e-capa",
    author_handle: "noronha.guide",
    author_photo_url: null,
  },
  // The opening count of #1351 (ROUTE_OPENING_*): one route per behaviour of
  // the call, so no other spec opening `litoral-norte` moves these counts.
  "contador-de-aberturas": { ...ROUTE_ROW, id: ROUTE_OPENING_IDS.counted, slug: "contador-de-aberturas" },
  "contador-antigo": { ...ROUTE_ROW, id: ROUTE_OPENING_IDS.counted, slug: "contador-de-aberturas" },
  "contador-quebrado": { ...ROUTE_ROW, id: ROUTE_OPENING_IDS.broken, slug: "contador-quebrado" },
  "contador-lento": { ...ROUTE_ROW, id: ROUTE_OPENING_IDS.slow, slug: "contador-lento" },
  "contador-em-revisao": { ...ROUTE_ROW, id: ROUTE_OPENING_IDS.review, name: null, slug: "contador-em-revisao", availability: "pending_review" },
  "em-revisao": { ...ROUTE_ROW, name: null, slug: "em-revisao", availability: "pending_review" },
  "tirado-do-ar": { ...ROUTE_ROW, slug: "tirado-do-ar", availability: "removed_by_author" },
  "removido": { ...ROUTE_ROW, name: null, slug: "removido", availability: "removed_by_moderation" },
};
/**
 * `core.get_route_share_meta` (#1221, contract link-da-rota.md §5a): the author's
 * creator record and the cover of a route whose page is whole. A route in
 * review or removed answers no row. Every slug NOT listed answers 404 PGRST202,
 * which is production before migration 20261120130000, so every older /r/ spec
 * goes through the page without the meta, as production does today.
 *
 * The cover key has the production shape, `<account id>/<diary>/<photo>.jpg`,
 * so a spec can prove the account id never reaches the visitor.
 */
const ROUTE_COVER_OWNER_UID = "4b1c9d2e-7a3f-4e5d-8c6b-1222c0ffee00";
const ROUTE_COVER_KEY = `${ROUTE_COVER_OWNER_UID}/2f4e6a8c-1b3d-4f5a-9c7e-0d2b4f6a8c1e/5a7c9e1b-3d5f-4a6c-8e0b-2d4f6a8c0e2a.jpg`;
/** A key the storage double refuses: the object is gone or the policy says no. */
const ROUTE_COVER_REFUSED_KEY = `${ROUTE_COVER_OWNER_UID}/2f4e6a8c-1b3d-4f5a-9c7e-0d2b4f6a8c1e/0000dead-3d5f-4a6c-8e0b-2d4f6a8c0e2a.jpg`;
/** A real photo-sized JPEG of the site, so the card has something to draw. */
const ROUTE_COVER_JPEG = readFileSync(new URL("../../public/images/app/trail-detail.jpg", import.meta.url));
const shareMetaOf = (slug, author_partner_id, cover_photo_key) => [
  { route_id: ROUTE_FIXTURES[slug]?.id ?? null, slug, author_partner_id, cover_photo_key },
];
const ROUTE_SHARE_META = {
  "roteiro-da-criadora-k3v9q2mz7c0d": shareMetaOf(
    "roteiro-da-criadora-k3v9q2mz7c0d",
    "1222b001-6c7d-4e8f-9a01-b2c3d4e5f6a7",
    ROUTE_COVER_KEY
  ),
  // Visited only from a gated territory: its partner may never get a row.
  "roteiro-de-lisboa-m4x8w2r6t0yq": shareMetaOf(
    "roteiro-de-lisboa-m4x8w2r6t0yq",
    "1222b002-6c7d-4e8f-9a01-b2c3d4e5f6a7",
    ROUTE_COVER_KEY
  ),
  "roteiro-com-autor-e-capa": shareMetaOf("roteiro-com-autor-e-capa", null, ROUTE_COVER_KEY),
  "roteiro-sem-capa-p3n7v1c5x9za": shareMetaOf(
    "roteiro-sem-capa-p3n7v1c5x9za",
    "1222b003-6c7d-4e8f-9a01-b2c3d4e5f6a7",
    null
  ),
  "capa-recusada-h2j6k0m4q8st": shareMetaOf("capa-recusada-h2j6k0m4q8st", null, ROUTE_COVER_REFUSED_KEY),
  // A CMS route: a row, and nobody to credit.
  "roteiro-do-hotel-3f9a1c": shareMetaOf("roteiro-do-hotel-3f9a1c", null, null),
  "em-revisao": [],
  "tirado-do-ar": [],
  "removido": [],
};
/**
 * `core.get_route_source_post_v1` (#1597): the post a creator's route came
 * from, a bare text. A slug NOT listed answers 404 PGRST202, which is
 * production before the migration, so every older /r/ spec keeps the @ as text.
 */
const ROUTE_SOURCE_POSTS = {
  "roteiro-com-autor": "https://www.instagram.com/p/DEMO123abc/",
  "roteiro-com-autor-e-capa": "https://www.tiktok.com/@noronha.guide/video/1597",
  "roteiro-com-autor-sem-foto": "https://evil.example/p/steal",
  "roteiro-com-foto-de-fora": null,
};
/** `get_custom_route_by_id` for the legacy `/route/<uuid>` link. */
const ROUTE_BY_ID = { [ROUTE_ROW.id]: ROUTE_ROW };

/**
 * `partner.resolve_partner_slug` (#815, BR-B2B-037): slug → the row it answers.
 * `[]` is "no row" (unknown slug). Every slug NOT listed answers 404 PGRST202,
 * which is production before migration 20261006230000: the site has to fall
 * back to today's lookup — and every older /d/ spec keeps passing through it.
 */
const RESOLVER_FIXTURES = {
  "e2e-em-breve": [{ state: "soon", client_id: null, client_slug: null }],
  "e2e-recusado": [{ state: "retired", client_id: null, client_slug: null }],
  "e2e-slug-impresso": [{ state: "client", client_id: "e2e", client_slug: "e2e-sem-logo" }],
  "e2e-desconhecido": [],
};
/** Every `partner.record_activation_scan` call that reached the database, in order. */
/** Names whose `partner.resolve_public_page` call fails, as a database hiccup does (#1333). */
const PUBLIC_PAGE_FAILS = new Set(["e2e-motorista-sem-resolvedor"]);
/**
 * `partner.resolve_public_page` (#1141, contract identidade-publica.md, "Site"):
 * one answer per name. Every other name is `{"state":"not_found"}`, the one
 * answer the function gives for an @ that does not exist, a regular user, a
 * deleted account, a removed name and a creator whose flag is off.
 */
const CREATOR_ID = "7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a";
const EMPTY_CREATOR_ID = "7b7b7b7b-7b7b-4b7b-8b7b-7b7b7b7b7b7b";
const PHOTO_CREATOR_ID = "7c7c7c7c-7c7c-4c7c-8c7c-7c7c7c7c7c7c";
/**
 * The photo key has the production shape, `<account id>/<file>.jpg`, so a spec
 * can prove the account id never reaches the page (BR-B2B-067 item 2.b).
 */
const PHOTO_OWNER_UID = "5f0d3e2a-9b1c-4c7e-a6d2-114100c0ffee";
const PHOTO_KEY = `${PHOTO_OWNER_UID}/0b8e4f6a-2d3c-4e5f-9a1b-7c6d5e4f3a2b.jpg`;
/** A one-pixel JPEG: the moderated copy the storage double holds under PHOTO_KEY. */
const PHOTO_JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64"
);

/**
 * A route of the site's own snapshot, read at start so a refresh of the
 * snapshot never leaves the creator fixture pointing at a route that left it:
 * the first itinerary of the creator, and her featured one, are this route, so
 * the page has distance, stops, duration, description and the order of the
 * preview stop to show. The other two are not in the snapshot, on purpose.
 */
const SNAPSHOT_ROUTES = JSON.parse(
  readFileSync(new URL("../../src/data/routes-snapshot.json", import.meta.url), "utf8")
).routes;
const SNAPSHOT_ROUTE = SNAPSHOT_ROUTES.find(
  (r) => r.stops.length >= 3 && r.i18n.pt?.description && r.stops[2].attractionId && !r.authorHandle
);

const PUBLIC_PAGE_FIXTURES = {
  // Everything the page can draw, with the two fields of the second migration.
  // The dot is on purpose: an @ admits one (BR-USUARIO-050 item 1.b).
  "e2e.criadora": {
    state: "page",
    kind: "creator",
    client_id: CREATOR_ID,
    name: "e2e.criadora",
    display_name: "Ana Serra",
    photo_key: null,
    verified: true,
    bio: "Guia credenciada na Serra Gaúcha há 12 anos. Roteiros a pé pelo centro de Gramado e de carro até os cânions, contados por quem mora aqui.",
    routes: [
      { id: SNAPSHOT_ROUTE.id, slug: "centro-de-gramado-a-pe", name: "Centro de Gramado a pé" },
      { id: "8a000000-0000-4000-8000-000000000002", slug: "rota-dos-canions", name: "Rota dos Cânions" },
      { id: "8a000000-0000-4000-8000-000000000003", slug: "lago-negro-ao-entardecer", name: "Lago Negro ao entardecer" },
    ],
    discovered_pois: [
      { id: "8b000000-0000-4000-8000-000000000001", name: "Mirante do Vale do Quilombo" },
      { id: "8b000000-0000-4000-8000-000000000002", name: "Casa do Colono, Linha Bonita" },
    ],
    listeners_total: 1284,
    // BR-B2B-061 item 6: two of the four, the order the database does not keep.
    social: { youtube: "anaserra", instagram: "ana.serra" },
    featured_route: {
      id: SNAPSHOT_ROUTE.id,
      slug: "centro-de-gramado-a-pe",
      names: { "pt-br": "Centro de Gramado a pé", "en-us": "Downtown Gramado on foot" },
      distance_km: 2.4,
      stops_count: 9,
      duration_min: 70,
      path: {
        type: "LineString",
        coordinates: [
          [-50.8768, -29.3789], [-50.8752, -29.3771], [-50.8735, -29.3760],
          [-50.8719, -29.3752], [-50.8701, -29.3755], [-50.8688, -29.3742], [-50.8676, -29.3728],
        ],
      },
      preview: {
        poi_id: SNAPSHOT_ROUTE.stops[2].attractionId,
        names: { "pt-br": "Escadaria da Rua Torta", "en-us": "Rua Torta stairway" },
        audio: {
          "pt-br": `http://${HOST}:${APP_PORT}/audio/call_pt-br-male.mp3`,
          "en-us": `http://${HOST}:${APP_PORT}/audio/call_en-us-male.mp3`,
        },
      },
    },
  },
  // The answer before the second migration: no `listeners_total`, no
  // `featured_route`, and nothing published yet.
  "e2e-criador-vazio": {
    state: "page",
    kind: "creator",
    client_id: EMPTY_CREATOR_ID,
    name: "e2e-criador-vazio",
    display_name: "Bruno Lima",
    photo_key: null,
    verified: true,
    bio: null,
    routes: [],
    discovered_pois: [],
  },
  // BR-B2B-070 item 2 (#1303): a creator with the approved logo and the colour
  // pair (PARTNER_BRANDS), and a photo the logo takes the place of.
  "e2e-criador-marca": {
    state: "page",
    kind: "creator",
    client_id: "13031303-1303-4303-8303-130313031303",
    name: "e2e-criador-marca",
    display_name: "Duda Falcão",
    photo_key: PHOTO_KEY,
    verified: true,
    bio: null,
    routes: [],
    discovered_pois: [],
    listeners_total: null,
    featured_route: null,
  },
  // A photo: only the moderated copy, by its key in the private bucket.
  "e2e-criador-foto": {
    state: "page",
    kind: "creator",
    client_id: PHOTO_CREATOR_ID,
    name: "e2e-criador-foto",
    display_name: "Carla Dias",
    photo_key: PHOTO_KEY,
    verified: true,
    bio: null,
    routes: [],
    discovered_pois: [],
    listeners_total: null,
    featured_route: null,
    // A link where a name goes and a network outside the list: only TikTok is drawn.
    social: { instagram: "https://www.instagram.com/carla", tiktok: "carla.dias", twitter: "carla" },
  },
  // BR-B2B-067 item 2.b (#1185): no authorization, so the resolver sends the @ as `display_name`.
  "e2e-criador-sem-nome": {
    state: "page",
    kind: "creator",
    client_id: "7e7e7e7e-7e7e-4e7e-8e7e-7e7e7e7e7e7e",
    name: "e2e-criador-sem-nome",
    display_name: "e2e-criador-sem-nome",
    photo_key: null,
    verified: true,
    bio: null,
    routes: [],
    discovered_pois: [],
  },
  "e2e-sem-logo": {
    state: "page",
    kind: "client",
    client_id: "11111111-1111-4111-8111-111111111111",
    name: "e2e-sem-logo",
    verified: true,
    attributes: true,
  },
  // A hotel with all four networks, in reverse, plus one outside the list.
  "e2e-hotel-redes": {
    state: "page",
    kind: "client",
    client_id: "66666666-6666-4666-8666-666666666666",
    name: "e2e-hotel-redes",
    verified: true,
    attributes: true,
    social: {
      linkedin: "hotelredes",
      facebook: "100012345678",
      youtube: "hotelredes",
      tiktok: "hotel.redes",
      instagram: "hotelredes",
    },
  },
  // A driver with the networks the resolver may send, and an influencer whose contract ended (#1333).
  "e2e-motorista": {
    state: "page",
    kind: "client",
    client_id: "8b8b8b8b-8b8b-4b8b-8b8b-8b8b8b8b8b8b",
    name: "e2e-motorista",
    verified: true,
    attributes: true,
    social: { instagram: "motorista.rio" },
  },
  // The answer of item 2 of the contract's pending list, before the site was built for it.
  "e2e-influencer-minima": {
    state: "page",
    kind: "minimal",
    client_id: "8f8f8f8f-8f8f-4f8f-8f8f-8f8f8f8f8f8f",
    name: "e2e-influencer-minima",
    display_name: "Clara Viaja",
    photo_key: null,
    attributes: true,
    social: { instagram: "clara.viaja" },
  },
  "e2e-influencer-encerrado": {
    state: "page",
    kind: "client",
    client_id: "8d8d8d8d-8d8d-4d8d-8d8d-8d8d8d8d8d8d",
    name: "e2e-influencer-encerrado",
    verified: true,
    attributes: false,
  },
  "e2e-encerrado": {
    state: "page",
    kind: "client",
    client_id: "55555555-5555-4555-8555-555555555555",
    name: "e2e-encerrado",
    verified: true,
    attributes: false,
  },
  // Another spelling, and the @ before a change: one permanent hop each.
  "E2E.Criadora": { state: "redirect", to: "e2e.criadora", reason: "spelling", permanent: true },
  "e2e-antiga": { state: "redirect", to: "e2e.criadora", reason: "previous_name", permanent: true },
  // A place's printed slug that is not its client's: the kit QR goes here (#1147).
  "e2e-local-impresso": { state: "redirect", to: "e2e-sem-logo", reason: "place_slug", permanent: true },
  // A creator whose report the database fails to take: REPORT_FAILS below.
  "e2e-criador-instavel": {
    state: "page",
    kind: "creator",
    client_id: "7d7d7d7d-7d7d-4d7d-8d7d-7d7d7d7d7d7d",
    name: "e2e-criador-instavel",
    display_name: "Davi Rocha",
    photo_key: null,
    verified: false,
    bio: null,
    routes: [],
    discovered_pois: [],
  },
};

/**
 * The creators of the snapshot's routes (#1485, `authorHandle`): the route page
 * asks the resolver by that @ and credits the route only while the answer
 * lists it. Read from the snapshot, so a refresh never leaves a route without
 * its creator here. The data is the double's, never the real account's: the
 * first @ in sort order has the authorization of BR-USUARIO-050 item 2.d (a
 * name of its own, a bio, a network); every other one has not, so the
 * resolver sends the @ as `display_name`. `route-author.spec.ts` reads the
 * same rule.
 *
 * The authorized name is hostile on purpose: the creator types it (1 to 30
 * characters, `<` and `/` included), and the route page writes it into its
 * JSON-LD script, where a raw `</script>` would close the tag and run the
 * markup after it. Only an authorized name is free text, so it is this one.
 */
const ROUTE_AUTHOR_AUTHORIZED_NAME = "</script><svg/onload=alert()>";
const SNAPSHOT_AUTHORS = [...new Set(SNAPSHOT_ROUTES.map((r) => r.authorHandle).filter(Boolean))].sort();
SNAPSHOT_AUTHORS.forEach((handle, i) => {
  const authorized = i === 0;
  PUBLIC_PAGE_FIXTURES[handle] = {
    state: "page",
    kind: "creator",
    client_id: `85000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    name: handle,
    display_name: authorized ? ROUTE_AUTHOR_AUTHORIZED_NAME : handle,
    photo_key: null,
    verified: true,
    bio: authorized ? "Bio de teste da autora autorizada (e2e)." : "Bio de teste do criador sem autorização (e2e).",
    routes: SNAPSHOT_ROUTES.filter((r) => r.authorHandle === handle).map((r) => ({ id: r.id, slug: r.slug, name: r.slug })),
    discovered_pois: [],
    social: authorized ? { instagram: "autora.e2e" } : {},
  };
});

/**
 * `partner.public_photo_key` (#1185, contract parceiro-sem-local.md 8.7): the
 * key of the exact @ whose photo is public, a creator with a page or a guide
 * shown in "Parceiros"; `null` for every other name. The guide has no page in
 * the resolver on purpose: the photo route must not ask it. PUBLIC_PHOTO_FAILS
 * answers an error, the database that did not answer.
 */
const PUBLIC_PHOTO_KEYS = { "e2e-criador-foto": PHOTO_KEY, "e2e-guia-listado": PHOTO_KEY };
const PUBLIC_PHOTO_FAILS = new Set(["e2e-foto-instavel"]);

/**
 * `partner.public_logo_key(p_handle)` (#1574): the `approved_logo_path` in the
 * private bucket `partner-logos` of the exact @ whose logo is public, `null`
 * for every other name. The key has the production shape, `<client id>/<file>`,
 * so a spec can prove the id never reaches the visitor. The double answers
 * PGRST202 to a body without `p_handle`, as PostgREST does to a wrong argument
 * name; PUBLIC_LOGO_FAILS is the database that did not answer and
 * PUBLIC_LOGO_UNDEPLOYED the function before its migration.
 */
const LOGO_OWNER_ID = "15741574-1574-4574-8574-157415741574";
const LOGO_KEY = `${LOGO_OWNER_ID}/3c1d9e7b-5a4f-4b2e-8d6c-0a9f8e7d6c5b.png`;
const LOGO_SVG_KEY = `${LOGO_OWNER_ID}/svg-logo.png`;
/** A one-pixel PNG: the approved logo the storage double holds under LOGO_KEY. */
const LOGO_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);
const PUBLIC_LOGO_KEYS = {
  "e2e-logo-aprovado": LOGO_KEY,
  // The object is gone, and an object that is not a raster image: both the 404.
  "e2e-logo-sumido": `${LOGO_OWNER_ID}/gone.png`,
  "e2e-logo-svg": LOGO_SVG_KEY,
};
const PUBLIC_LOGO_FAILS = new Set(["e2e-logo-instavel"]);
const PUBLIC_LOGO_UNDEPLOYED = new Set(["e2e-logo-sem-funcao"]);

/**
 * `partner.report_public_page_as` (#1141, contract identidade-publica.md,
 * "Denúncia"): only a creator's page, by its recorded name, is reported; every
 * other name is `{"state":"not_found"}` and a redirect is not followed. A field
 * outside the list, or the bio of a page without one, is 22023. Every call is
 * kept, readable at `GET /__page-reports?name=`.
 */
const REPORT_FIELDS = new Set(["display_name", "nickname", "bio"]);
const REPORT_FAILS = new Set(["e2e-criador-instavel"]);
const pageReports = [];
const reportCounts = new Map();

/**
 * Every `partner.record_page_visit_v2` call, in order:
 * `{ client_id, via, utm_source, utm_medium, utm_campaign }`, the UTM as sent.
 */
const pageVisits = [];

/** Every `partner.record_download_tap_v1` call, in order, in the shape of `pageVisits`. */
const downloadTaps = [];

/** The client the functions answer `false` for, as the database does for an id without a client. */
const UNKNOWN_CLIENT_ID = "00000000-0000-4000-8000-0000000000aa";

const activationScans = [];

/**
 * Partners approved AFTER the build (tuggi-app#987): `POST /__late-partner`
 * adds one, so its `/d/<slug>` and share card exist only at runtime, the way a
 * partner approved between two deploys does. The slug starts with `e2e-late-`
 * and is unique per test run, because the Worker preview keeps its R2 between
 * runs. Its welcome POI is a fresh UUID mapped back to the slug
 * (`LATE_WELCOME_POIS`), and the welcome text names the language asked for, so
 * a spec can tell a pt-pt visit from a pt-br one.
 */
const LATE_PREFIX = "e2e-late-";
const LATE_WELCOME_POIS = new Map();

/**
 * `core.attractions` as the welcome pick reads it (src/lib/partner-welcome.ts):
 * id -> owner, approved, active. Only what is listed here is a POI at all. The
 * welcome POI of `e2e-com-logo` is owned by nobody on purpose, so the coupon
 * owned by that partner (`E2EPARCEIRO`, no welcome POI) still has no POI of its
 * own to fall back on and keeps its plain layout.
 */
const ATTRACTIONS = {
  "33333333-3333-4333-8333-333333333333": {
    partner_client_id: null,
    approved: true,
    is_active: true,
    approved_at: "2026-08-02T00:00:00Z",
  },
  "89898989-8989-4989-8989-898989898989": {
    partner_client_id: null,
    approved: true,
    is_active: true,
    approved_at: "2026-11-24T00:00:00Z",
  },
};

/**
 * `core.attraction_image` of the welcome POIs (#1254), oldest first as the page
 * asks. The first row of the festival is a Google reference the page must skip;
 * the public object after it is the photo. "https://" for the reason of the
 * avatar fixture above: the page only string-matches it.
 */
const ATTRACTION_IMAGES = {
  "33333333-3333-4333-8333-333333333333": [
    { image_url: "https://maps.googleapis.com/maps/api/place/photo?photo_reference=e2e", created_at: "2026-08-01T00:00:00Z" },
    { image_url: `https://${HOST}:${PORT}/storage/v1/object/public/attraction-images/e2e-festival.jpg`, created_at: "2026-08-02T00:00:00Z" },
  ],
  "89898989-8989-4989-8989-898989898989": [
    { image_url: `https://${HOST}:${PORT}/storage/v1/object/public/attraction-images/e2e-hotel.jpg`, created_at: "2026-11-24T00:00:00Z" },
  ],
};

/**
 * `drive.resolve_partner_brand_public_v1` (#1253, contract tuggi-do-parceiro.md
 * §2): one row for a partner with the approved logo, zero rows for every other
 * input. `e2e-sem-logo` and `e2e-hotel-redes` have no brand, as most partners.
 */
const PARTNER_BRANDS = {
  "e2e-com-logo": { name: "Delícias do Vale do Café", handle: "e2e-com-logo", logo_path: "22222222-2222-4222-8222-222222222222/e2e-logo.png", brand_color: null, brand_ink: null },
  "e2e-hotel-foto": { name: "Hotel Mar Azul", handle: "e2e-hotel-foto", logo_path: "88888888-8888-4888-8888-888888888888/e2e-logo.png", brand_color: "#0F5A6B", brand_ink: "#FFFFFF" },
  "e2e-criador-marca": { name: "Duda Falcão", handle: "e2e-criador-marca", logo_path: "13031303-1303-4303-8303-130313031303/e2e-logo.png", brand_color: "#5B2A86", brand_ink: "#FFFFFF" },
};

/** `or=(col.eq.value,...)` as supabase-js sends it, into `[column, value]` pairs. */
function readOrEqTerms(url) {
  const raw = url.searchParams.get("or");
  if (!raw?.startsWith("(") || !raw.endsWith(")")) return [];
  return raw
    .slice(1, -1)
    .split(",")
    .map((term) => term.match(/^([a-z_]+)\.eq\.(.+)$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]);
}

/** Database reads made for a `/d/<slug>`, per slug: `GET /__partner-lookups?slug=`. */
const partnerLookups = new Map();
function countLookup(slug, kind) {
  if (!slug) return;
  const counts = partnerLookups.get(slug) ?? { clients: 0, resolver: 0, coupon: 0, welcome: 0 };
  counts[kind] += 1;
  partnerLookups.set(slug, counts);
}

function sendJson(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(json);
}

/** Value comes from PostgREST's `column=eq.value` filter syntax. */
function readEqFilter(url, column) {
  const raw = url.searchParams.get(column);
  return raw?.startsWith("eq.") ? raw.slice(3) : null;
}

/** The same, for `column=neq.value` — the sitemap excludes the Tuggi row by id. */
function readNeqFilter(url, column) {
  const raw = url.searchParams.get(column);
  return raw?.startsWith("neq.") ? raw.slice(4) : null;
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => resolve(raw));
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://${HOST}:${PORT}`);

  // Recorded for every request, including the ones that fall through to 404
  // (`functions/v1/simple-deletion-request` is one of them, on purpose — see
  // the data-deletion case in supabase-key-boundary.spec.ts).
  if (!url.pathname.startsWith("/__")) {
    const key = readApiKey(req);
    if (key) apiKeyByRoute.set(`${req.method} ${url.pathname}`, key);
  }

  if (url.pathname === "/rest/v1/click_fingerprints" && req.method === "POST") {
    // PartnerHero fires this once per first touch (src/app/api/attribution).
    // The body is kept so the attribution tests can read back what was stored;
    // see fingerprintsByPartner.
    //
    // IT ANSWERS WITH THE STORED ROW, and that is not cosmetic: the route asks
    // for `.select("id").single()` because the id IS the deliverable — the
    // click_id that travels through the store. A double that answered
    // `{ success: true }` would make the route look broken in exactly the way
    // the old design was, so it mirrors PostgREST: a single object when the
    // caller accepts `vnd.pgrst.object`, an array otherwise.
    readBody(req).then((raw) => {
      const stored = [];
      try {
        const rows = JSON.parse(raw);
        const list = Array.isArray(rows) ? rows : [rows];
        // Postgres refuses NUL in `text` (22P05) and writes nothing; the route
        // must never let one through. The second trigger forces the same
        // refusal past the route's cleaning, for the invite's "same answer".
        if (
          list.some(
            (row) =>
              String(row?.user_agent ?? "").startsWith(INSERT_REFUSED_USER_AGENT) ||
              Object.values(row ?? {}).some((value) => typeof value === "string" && value.includes("\u0000"))
          )
        ) {
          sendJson(res, 400, { code: "22P05", message: "unsupported Unicode escape sequence" });
          return;
        }
        // CHECK `click_fingerprints_one_owner_ck`, as epic #1367 relaxed it:
        // at most one owner, so a visit (no owner) passes and two owners fail.
        if (list.some((row) => row?.partner_id && row?.inviter_profile_id)) {
          sendJson(res, 400, {
            code: "23514",
            message: 'new row for relation "click_fingerprints" violates check constraint "click_fingerprints_one_owner_ck"',
          });
          return;
        }
        if (list.some((row) => row?.origin_source === ORIGIN_COLUMN_MISSING_SOURCE)) {
          sendJson(res, 400, {
            code: "PGRST204",
            message: "Could not find the 'origin_source' column of 'click_fingerprints' in the schema cache",
          });
          return;
        }
        if (list.some((row) => row?.utm_campaign === UTM_COLUMN_MISSING_CAMPAIGN)) {
          sendJson(res, 400, {
            code: "PGRST204",
            message: "Could not find the 'utm_campaign' column of 'click_fingerprints' in the schema cache",
          });
          return;
        }
        for (const row of list) {
          // `ip_address_v4` is spelled out rather than left undefined, as the
          // nullable column in production is: the capture must leave it empty,
          // and only the `attribution-ip` Edge Function fills it (contract §4a).
          const withId = {
            id: randomUUID(),
            created_at: new Date().toISOString(),
            ip_address_v4: null,
            ...row,
          };
          if (row?.partner_id) fingerprintsByPartner.set(row.partner_id, withId);
          fingerprintsById.set(withId.id, withId);
          stored.push(withId);
        }
      } catch {
        // Malformed body is the app's problem, not the double's — still answer.
      }
      const single = (req.headers.accept ?? "").includes("vnd.pgrst.object");
      sendJson(res, 201, single ? (stored[0] ?? null) : stored);
    });
    return;
  }

  if (url.pathname === "/rest/v1/inbound_leads" && req.method === "POST") {
    readBody(req).then((raw) => {
      let rows = [];
      try {
        const parsed = JSON.parse(raw);
        rows = Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        sendJson(res, 400, { code: "PGRST102", message: "malformed body" });
        return;
      }
      for (const row of rows) {
        const violated = checkViolation(row);
        if (violated) {
          // The shape PostgREST returns for a CHECK violation.
          sendJson(res, 400, {
            code: "23514",
            message: `new row for relation "inbound_leads" violates check constraint "${violated}"`,
          });
          return;
        }
      }
      const key = readApiKey(req);
      for (const row of rows) {
        if (key && row?.email) apiKeyByLeadEmail.set(row.email, key);
      }
      inboundLeads.push(...rows);
      sendJson(res, 201, { success: true });
    });
    return;
  }

  if (url.pathname === "/rest/v1/email_unsubscribes" && req.method === "POST") {
    readBody(req).then((raw) => {
      let rows = [];
      try {
        const parsed = JSON.parse(raw);
        rows = Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        sendJson(res, 400, { code: "PGRST102", message: "malformed body" });
        return;
      }
      // `ignoreDuplicates: true` on the caller side, so a repeat is a no-op and
      // never overwrites the `source` of a row that is already there — the
      // first reason someone left is the true one.
      for (const row of rows) {
        if (!row?.email) continue;
        if (emailUnsubscribes.some((existing) => existing.email === row.email)) continue;
        emailUnsubscribes.push(row);
      }
      sendJson(res, 201, { success: true });
    });
    return;
  }

  if (url.pathname === "/rest/v1/rpc/record_partner_form_attempt" && req.method === "POST") {
    readBody(req).then((raw) => {
      let args;
      try {
        args = JSON.parse(raw);
      } catch {
        sendJson(res, 400, { code: "PGRST102", message: "malformed body" });
        return;
      }
      sendJson(
        res,
        200,
        recordAttempt(args.p_client_hash, args.p_window_seconds, args.p_max_attempts)
      );
    });
    return;
  }

  // Drain the request body so clients that stream a POST payload (the rpc
  // call below) don't hang waiting on us to read it.
  req.resume();

  if (url.pathname === "/__unsubscribes" && req.method === "GET") {
    sendJson(res, 200, { rows: emailUnsubscribes });
    return;
  }

  if (url.pathname === "/__unsubscribes" && req.method === "DELETE") {
    emailUnsubscribes.length = 0;
    sendJson(res, 200, { ok: true });
    return;
  }

  if (url.pathname === "/__leads" && req.method === "GET") {
    const fullName = url.searchParams.get("full_name");
    sendJson(res, 200, {
      rows: fullName ? inboundLeads.filter((row) => row.full_name === fullName) : inboundLeads,
    });
    return;
  }

  if (url.pathname === "/__fingerprints" && req.method === "GET") {
    // Every row a given user agent wrote, so a spec can prove a request wrote
    // NOTHING without racing the other workers that share this double.
    const userAgent = url.searchParams.get("user_agent");
    if (userAgent) {
      sendJson(res, 200, { rows: [...fingerprintsById.values()].filter((row) => row.user_agent === userAgent) });
      return;
    }
    const partnerId = url.searchParams.get("partner_id");
    const id = url.searchParams.get("id");
    sendJson(res, 200, {
      row: (id ? fingerprintsById.get(id) : partnerId && fingerprintsByPartner.get(partnerId)) || null,
    });
    return;
  }

  // The attempt counter is process-wide and outlives a test run when the mock
  // is reused (playwright.config.ts, reuseExistingServer). A spec that asserts
  // the refusal has to start from a known count, so it can clear its own key.
  if (url.pathname === "/__attempts" && req.method === "DELETE") {
    attemptsByHash.clear();
    sendJson(res, 200, { cleared: true });
    return;
  }

  if (url.pathname === "/__apikeys" && req.method === "GET") {
    sendJson(res, 200, {
      byRoute: Object.fromEntries(apiKeyByRoute),
      byLeadEmail: Object.fromEntries(apiKeyByLeadEmail),
    });
    return;
  }

  if (url.pathname === "/__health") {
    res.writeHead(200);
    res.end("ok");
    return;
  }

  if (url.pathname === "/rest/v1/clients" && req.method === "GET") {
    // A `tax_id=in.(…)` HERE IS A REGRESSION, NOT A QUERY TO ANSWER — 2026-08-19.
    //
    // That was `lookupTaxId`, the proposal asking "is any of these shapes already a client?"
    // The refusal it fed was removed: it was a public oracle of the Tuggi's client list, and
    // the guarantee it was supposed to give is now `clients_tax_id_normalized_uk`, a UNIQUE
    // index that refuses the second row on every write path.
    //
    // The double refuses instead of answering, and loudly, because the defect this guards is
    // silent by nature: a lookup put back "just to mark the row" leaves a difference in TIMING
    // and nothing else would fail.
    if (readInFilter(url, "tax_id")) {
      sendJson(res, 418, {
        code: "TUGGI-ORACLE",
        message:
          "mock-supabase-server: the public proposal must not read partner.clients by tax_id — see BR-B2B-028 and clients_tax_id_normalized_uk",
      });
      return;
    }

    // The build-time enumeration: `listApprovedPartners()` in src/lib/partner.ts,
    // which `next build` calls twice — once for the sitemap and once for the
    // pre-rendered /d/<slug> share cards (#687). No `slug=eq.`, a `status`
    // filter, and an array in return; the by-slug lookup below answers a single
    // object and would be the wrong shape for it.
    // `slug=not.is.null` travels on the list query too, so the by-slug lookup is
    // told apart by its `eq.` filter, never by the mere presence of the param.
    const status = readEqFilter(url, "status");
    if (status && !readEqFilter(url, "slug")) {
      const excludedId = readNeqFilter(url, "id");
      const approved = Object.values(CLIENTS_BY_SLUG).filter(
        (c) => c.status === status && c.slug && c.id !== excludedId,
      );
      sendJson(
        res,
        200,
        approved.map((c) => ({ slug: c.slug, updated_at: c.updated_at ?? null, client_type: c.client_type ?? null })),
      );
      return;
    }

    const slug = readEqFilter(url, "slug");
    countLookup(slug, "clients");
    const client = slug ? CLIENTS_BY_SLUG[slug] : null;
    if (!client) {
      // Shape PostgREST returns for `.single()` with zero matching rows —
      // supabase-js surfaces this as `{ data: null, error }`.
      sendJson(res, 406, {
        code: "PGRST116",
        message: "JSON object requested, multiple (or no) rows returned",
      });
      return;
    }
    sendJson(res, 200, client);
    return;
  }

  if (url.pathname === "/rest/v1/attractions" && req.method === "GET") {
    // Honours only the filters the welcome pick sends; anything else is a
    // query this double was never taught, and answers no POI.
    const onAir = readEqFilter(url, "approved") === "true" && readEqFilter(url, "is_active") === "true";
    const terms = readOrEqTerms(url);
    const rows = Object.entries(ATTRACTIONS)
      .filter(([, poi]) => onAir && poi.approved && poi.is_active)
      .filter(([id, poi]) => terms.some(([col, value]) => (col === "id" ? id : poi[col]) === value))
      .sort(([idA, a], [idB, b]) => (b.approved_at ?? "").localeCompare(a.approved_at ?? "") || idA.localeCompare(idB))
      .map(([id]) => ({ id }));
    for (const [id] of terms.filter(([col]) => col === "id")) countLookup(LATE_WELCOME_POIS.get(id), "welcome");
    sendJson(res, 200, rows);
    return;
  }

  if (url.pathname === "/rest/v1/attraction_image" && req.method === "GET") {
    const attractionId = readEqFilter(url, "attraction_id");
    const rows = (ATTRACTION_IMAGES[attractionId] ?? []).map(({ image_url }) => ({ image_url }));
    sendJson(res, 200, rows);
    return;
  }

  if (url.pathname === "/rest/v1/rpc/resolve_partner_brand_public_v1" && req.method === "POST") {
    readBody(req).then((raw) => {
      let input = "";
      try {
        input = String(JSON.parse(raw || "{}").p_input ?? "");
      } catch {
        // Malformed body: no brand.
      }
      const row = PARTNER_BRANDS[input.replace(/^@/, "")];
      sendJson(res, 200, row ? [row] : []);
    });
    return;
  }

  // `createSignedUrl` of the private bucket `partner-logos`: the path back, with a token.
  if (url.pathname.startsWith("/storage/v1/object/sign/partner-logos/") && req.method === "POST") {
    const key = url.pathname.slice("/storage/v1/object/sign/".length);
    sendJson(res, 200, { signedURL: `/object/sign/${key}?token=e2e-signed` });
    return;
  }

  if (url.pathname === "/rest/v1/attraction_descriptions" && req.method === "GET") {
    const attractionId = readEqFilter(url, "attraction_id");
    if (!attractionId) {
      sendJson(res, 406, { code: "PGRST116", message: "no rows" });
      return;
    }
    const lateSlug = LATE_WELCOME_POIS.get(attractionId);
    if (lateSlug) {
      countLookup(lateSlug, "welcome");
      const language = readEqFilter(url, "language");
      sendJson(res, 200, {
        audio_url: `http://${HOST}:${APP_PORT}/audio/call_en-us-male.mp3`,
        description: `Late partner welcome, ${language}.`,
      });
      return;
    }
    // Answers in every language rather than only the requested one: the page's
    // own en-us fallback is not what this fixture is here to exercise.
    sendJson(res, 200, {
      audio_url: `http://${HOST}:${APP_PORT}/audio/call_en-us-male.mp3`,
      description: WELCOME_DESCRIPTION,
    });
    return;
  }

  if (url.pathname === "/rest/v1/rpc/get_coupon_preview" && req.method === "POST") {
    // Only the codes in COUPON_FIXTURES are coupons; every other /d/<slug>
    // (the partner fixtures above included) answers `found:false` and falls
    // through to the partner pass, as an unknown code does in production.
    readBody(req).then((raw) => {
      let code = "";
      try {
        const sent = String(JSON.parse(raw || "{}").p_code ?? "");
        countLookup(sent, "coupon");
        code = sent.toUpperCase();
      } catch {
        // Malformed body: treated as an unknown code.
      }
      const fixture = COUPON_FIXTURES[code];
      sendJson(res, 200, fixture ? { found: true, code, ...fixture } : { found: false });
    });
    return;
  }

  if (url.pathname === "/rest/v1/rpc/get_referral_code_public" && req.method === "POST") {
    // The invite page (/c/<code>, card #840). Shape per #839: `valid` with the
    // inviter's nickname, `invalid` otherwise — never an id or a count
    // (BR-USUARIO-042). Every call is counted so the spec can prove a code
    // that can never exist is not forwarded.
    readBody(req).then((raw) => {
      let code = "";
      try {
        code = String(JSON.parse(raw || "{}").p_code ?? "");
      } catch {
        // Malformed body: an unknown code.
      }
      referralLookups.push(code);
      // Contract indicacao.md §7.5: a leading @ is a name.
      const nickname = code.startsWith("@")
        ? REFERRAL_NAME_FIXTURES[referralNameKey(code.slice(1))]
        : REFERRAL_FIXTURES[code];
      sendJson(res, 200, nickname ? { status: "valid", nickname } : { status: "invalid", nickname: null });
    });
    return;
  }

  if (url.pathname === "/rest/v1/rpc/invite_click_owner_v1" && req.method === "POST") {
    readBody(req).then((raw) => {
      let invite = "";
      try {
        invite = String(JSON.parse(raw || "{}").p_invite ?? "");
      } catch {
        // Malformed body: nobody's invite.
      }
      inviteOwnerLookups.push(invite);
      if (invite === INVITE_OWNER_FUNCTION_MISSING) {
        sendJson(res, 404, { code: "PGRST202", message: "Could not find the function drive.invite_click_owner_v1" });
        return;
      }
      sendJson(res, 200, inviteOwnerOf(invite));
    });
    return;
  }

  if (url.pathname === "/rest/v1/rpc/get_custom_route_by_slug" && req.method === "POST") {
    readBody(req).then((raw) => {
      let slug = "";
      try {
        slug = String(JSON.parse(raw || "{}").p_slug ?? "");
      } catch {
        // Malformed body: an unknown slug.
      }
      if (slug === "e2e-sem-funcao") {
        sendJson(res, 404, { code: "PGRST202", message: "Could not find the function core.get_custom_route_by_slug" });
        return;
      }
      const row = ROUTE_FIXTURES[slug];
      sendJson(res, 200, row ? [row] : []);
    });
    return;
  }

  if (url.pathname === "/rest/v1/rpc/record_route_link_opening_v1" && req.method === "POST") {
    readBody(req).then((raw) => {
      let routeId = "";
      try {
        routeId = String(JSON.parse(raw || "{}").p_route_id ?? "");
      } catch {
        // Malformed body: recorded as-is so the spec sees it.
      }
      routeOpenings.push({ route_id: routeId });
      if (routeId === ROUTE_OPENING_IDS.broken) {
        sendJson(res, 503, { code: "57P01", message: "terminating connection due to administrator command" });
        return;
      }
      const known = Object.values(ROUTE_FIXTURES).some((row) => row.id === routeId);
      const answer = () => sendJson(res, 200, known);
      if (routeId === ROUTE_OPENING_IDS.slow) setTimeout(answer, ROUTE_OPENING_SLOW_MS);
      else answer();
    });
    return;
  }

  if (url.pathname === "/__route-openings" && req.method === "GET") {
    const routeId = url.searchParams.get("route_id");
    sendJson(res, 200, { rows: routeId ? routeOpenings.filter((r) => r.route_id === routeId) : routeOpenings });
    return;
  }

  if (url.pathname === "/rest/v1/rpc/get_route_share_meta" && req.method === "POST") {
    readBody(req).then((raw) => {
      let slug = "";
      try {
        slug = String(JSON.parse(raw || "{}").p_slug ?? "");
      } catch {
        // Malformed body: an unknown slug.
      }
      const rows = ROUTE_SHARE_META[slug];
      if (!rows) {
        sendJson(res, 404, { code: "PGRST202", message: "Could not find the function core.get_route_share_meta" });
        return;
      }
      sendJson(res, 200, rows);
    });
    return;
  }

  if (url.pathname === "/rest/v1/rpc/get_route_source_post_v1" && req.method === "POST") {
    readBody(req).then((raw) => {
      let slug = "";
      try {
        slug = String(JSON.parse(raw || "{}").p_slug ?? "");
      } catch {
        // Malformed body: an unknown slug.
      }
      if (!(slug in ROUTE_SOURCE_POSTS)) {
        sendJson(res, 404, { code: "PGRST202", message: "Could not find the function core.get_route_source_post_v1" });
        return;
      }
      sendJson(res, 200, ROUTE_SOURCE_POSTS[slug]);
    });
    return;
  }

  // `download` of supabase-js: GET /object/<bucket>/<key>, read as `anon` with
  // the publishable key (the Storage policy opens a public cover).
  if (url.pathname.startsWith("/storage/v1/object/travel-diary-photos/") && req.method === "GET") {
    const key = decodeURIComponent(url.pathname.slice("/storage/v1/object/travel-diary-photos/".length));
    if (key === ROUTE_COVER_KEY) {
      res.writeHead(200, { "content-type": "image/jpeg", "content-length": ROUTE_COVER_JPEG.length });
      res.end(ROUTE_COVER_JPEG);
    } else {
      sendJson(res, 400, { statusCode: "404", error: "not_found", message: "Object not found" });
    }
    return;
  }

  if (url.pathname === "/rest/v1/rpc/get_custom_route_by_id" && req.method === "POST") {
    readBody(req).then((raw) => {
      let id = "";
      try {
        id = String(JSON.parse(raw || "{}").p_route_id ?? "");
      } catch {
        // Malformed body: an unknown id.
      }
      const row = ROUTE_BY_ID[id];
      sendJson(res, 200, row ? [row] : []);
    });
    return;
  }

  if (url.pathname === "/rest/v1/rpc/resolve_public_page" && req.method === "POST") {
    readBody(req).then((raw) => {
      let name = "";
      try {
        name = String(JSON.parse(raw || "{}").p_name ?? "");
      } catch {
        // Malformed body: an unknown name.
      }
      publicPageLookups.push(name);
      const key = name.replace(/^@/, "");
      if (PUBLIC_PAGE_FAILS.has(key)) {
        sendJson(res, 500, { code: "XX000", message: "resolver failed (fixture)" });
        return;
      }
      // An approved client without a fixture of its own has its page, as in
      // production: the sitemap lists its `/@` address.
      const client = CLIENTS_BY_SLUG[key];
      const approved =
        client?.status === "approved"
          ? { state: "page", kind: "client", client_id: client.id, name: key, verified: true, attributes: true }
          : null;
      sendJson(res, 200, PUBLIC_PAGE_FIXTURES[key] ?? approved ?? { state: "not_found" });
    });
    return;
  }

  if (url.pathname === "/rest/v1/rpc/public_photo_key" && req.method === "POST") {
    readBody(req).then((raw) => {
      let name = "";
      try {
        name = String(JSON.parse(raw || "{}").p_name ?? "");
      } catch {
        // Malformed body: an unknown name.
      }
      const key = name.replace(/^@/, "");
      if (PUBLIC_PHOTO_FAILS.has(key)) {
        sendJson(res, 500, { code: "57014", message: "canceling statement due to statement timeout" });
        return;
      }
      sendJson(res, 200, Object.hasOwn(PUBLIC_PHOTO_KEYS, key) ? PUBLIC_PHOTO_KEYS[key] : null);
    });
    return;
  }

  if (url.pathname === "/rest/v1/rpc/public_logo_key" && req.method === "POST") {
    readBody(req).then((raw) => {
      let body = {};
      try {
        body = JSON.parse(raw || "{}");
      } catch {
        // Malformed body: no argument.
      }
      if (!Object.hasOwn(body, "p_handle")) {
        sendJson(res, 404, { code: "PGRST202", message: "Could not find the function partner.public_logo_key without parameters" });
        return;
      }
      const key = String(body.p_handle ?? "").replace(/^@/, "");
      if (PUBLIC_LOGO_UNDEPLOYED.has(key)) {
        sendJson(res, 404, { code: "PGRST202", message: "Could not find the function partner.public_logo_key(p_handle) in the schema cache" });
        return;
      }
      if (PUBLIC_LOGO_FAILS.has(key)) {
        sendJson(res, 500, { code: "57014", message: "canceling statement due to statement timeout" });
        return;
      }
      sendJson(res, 200, Object.hasOwn(PUBLIC_LOGO_KEYS, key) ? PUBLIC_LOGO_KEYS[key] : null);
    });
    return;
  }

  if (url.pathname === "/rest/v1/rpc/report_public_page_as" && req.method === "POST") {
    readBody(req).then((raw) => {
      let body = {};
      try {
        body = JSON.parse(raw || "{}");
      } catch {
        // Malformed body: recorded as-is so the spec sees it.
      }
      const name = String(body.p_name ?? "").replace(/^@/, "");
      const field = String(body.p_field ?? "");
      pageReports.push({ name, field });
      if (REPORT_FAILS.has(name)) {
        sendJson(res, 503, { code: "57P01", message: "terminating connection due to administrator command" });
        return;
      }
      if (!REPORT_FIELDS.has(field)) {
        sendJson(res, 400, { code: "22023", message: "unknown field" });
        return;
      }
      const fixture = PUBLIC_PAGE_FIXTURES[name];
      if (fixture?.state !== "page" || fixture.kind !== "creator") {
        sendJson(res, 200, { state: "not_found" });
        return;
      }
      // The @ is the page's name in the resolver's answer.
      if (!fixture[field === "nickname" ? "name" : field]) {
        sendJson(res, 400, { code: "22023", message: "empty field" });
        return;
      }
      const key = `${name}:${field}`;
      const reportsCount = (reportCounts.get(key) ?? 0) + 1;
      reportCounts.set(key, reportsCount);
      sendJson(res, 200, { state: "reported", report_id: 9000 + pageReports.length, reports_count: reportsCount });
    });
    return;
  }

  if (url.pathname === "/__page-reports" && req.method === "GET") {
    const name = url.searchParams.get("name");
    sendJson(res, 200, { rows: name ? pageReports.filter((r) => r.name === name) : pageReports });
    return;
  }

  const partnerCounts = {
    "/rest/v1/rpc/record_page_visit_v2": pageVisits,
    "/rest/v1/rpc/record_download_tap_v1": downloadTaps,
  };
  if (partnerCounts[url.pathname] && req.method === "POST") {
    readBody(req).then((raw) => {
      let body = {};
      try {
        body = JSON.parse(raw || "{}");
      } catch {
        // Malformed body: recorded as-is so the spec sees it.
      }
      if (body.p_client_id === UNKNOWN_CLIENT_ID) {
        sendJson(res, 200, false);
        return;
      }
      partnerCounts[url.pathname].push({
        client_id: body.p_client_id,
        via: body.p_via,
        utm_source: body.p_utm_source,
        utm_medium: body.p_utm_medium,
        utm_campaign: body.p_utm_campaign,
      });
      sendJson(res, 200, true);
    });
    return;
  }

  // `download` of supabase-js with service_role: GET /object/<bucket>/<key>.
  if (url.pathname.startsWith("/storage/v1/object/profile-photos/") && req.method === "GET") {
    const key = decodeURIComponent(url.pathname.slice("/storage/v1/object/profile-photos/".length));
    if (key === PHOTO_KEY) {
      res.writeHead(200, { "content-type": "image/jpeg", "content-length": PHOTO_JPEG.length });
      res.end(PHOTO_JPEG);
    } else {
      sendJson(res, 400, { statusCode: "404", error: "not_found", message: "Object not found" });
    }
    return;
  }

  // `download` of the approved logo, as for the photo above (#1574).
  if (url.pathname.startsWith("/storage/v1/object/partner-logos/") && req.method === "GET") {
    const key = decodeURIComponent(url.pathname.slice("/storage/v1/object/partner-logos/".length));
    if (key === LOGO_KEY) {
      res.writeHead(200, { "content-type": "image/png", "content-length": LOGO_PNG.length });
      res.end(LOGO_PNG);
    } else if (key === LOGO_SVG_KEY) {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
      res.writeHead(200, { "content-type": "image/svg+xml" });
      res.end(svg);
    } else {
      sendJson(res, 400, { statusCode: "404", error: "not_found", message: "Object not found" });
    }
    return;
  }

  if (url.pathname === "/__page-visits" && req.method === "GET") {
    const clientId = url.searchParams.get("client_id");
    sendJson(res, 200, { rows: clientId ? pageVisits.filter((v) => v.client_id === clientId) : pageVisits });
    return;
  }

  if (url.pathname === "/__download-taps" && req.method === "GET") {
    const clientId = url.searchParams.get("client_id");
    sendJson(res, 200, { rows: clientId ? downloadTaps.filter((v) => v.client_id === clientId) : downloadTaps });
    return;
  }

  if (url.pathname === "/rest/v1/rpc/resolve_partner_slug" && req.method === "POST") {
    readBody(req).then((raw) => {
      let slug = "";
      try {
        slug = String(JSON.parse(raw || "{}").p_slug ?? "");
      } catch {
        // Malformed body: an unlisted slug.
      }
      countLookup(slug, "resolver");
      const rows = RESOLVER_FIXTURES[slug];
      if (rows) sendJson(res, 200, rows);
      else sendJson(res, 404, { code: "PGRST202", message: "Could not find the function partner.resolve_partner_slug" });
    });
    return;
  }

  if (url.pathname === "/rest/v1/rpc/record_activation_scan" && req.method === "POST") {
    readBody(req).then((raw) => {
      let body = {};
      try {
        body = JSON.parse(raw || "{}");
      } catch {
        // Malformed body: recorded as-is so the spec sees it.
      }
      activationScans.push({ slug: body.p_slug, piece: body.p_piece });
      sendJson(res, 200, true);
    });
    return;
  }

  if (url.pathname === "/__late-partner" && req.method === "POST") {
    const slug = url.searchParams.get("slug") ?? "";
    if (!slug.startsWith(LATE_PREFIX)) {
      sendJson(res, 400, { message: `a late partner slug starts with ${LATE_PREFIX}` });
      return;
    }
    const welcomePoiId = randomUUID();
    LATE_WELCOME_POIS.set(welcomePoiId, slug);
    ATTRACTIONS[welcomePoiId] = {
      partner_client_id: null,
      approved: true,
      is_active: true,
      approved_at: new Date().toISOString(),
    };
    CLIENTS_BY_SLUG[slug] = {
      id: randomUUID(),
      slug,
      status: "approved",
      updated_at: new Date().toISOString(),
      name: "Late Partner",
      company_name: null,
      welcome_poi_id: welcomePoiId,
      metadata: null,
      client_type: "restaurant",
      website: null,
      social_handle: null,
      avatar_url: null,
    };
    sendJson(res, 201, { slug });
    return;
  }

  if (url.pathname === "/__partner-lookups" && req.method === "GET") {
    const slug = url.searchParams.get("slug") ?? "";
    sendJson(res, 200, partnerLookups.get(slug) ?? { clients: 0, resolver: 0, coupon: 0, welcome: 0 });
    return;
  }

  if (url.pathname === "/__activation-scans" && req.method === "GET") {
    sendJson(res, 200, activationScans);
    return;
  }

  if (url.pathname === "/__public-page-lookups" && req.method === "GET") {
    sendJson(res, 200, publicPageLookups);
    return;
  }

  if (url.pathname === "/__referral-lookups" && req.method === "GET") {
    sendJson(res, 200, referralLookups);
    return;
  }

  if (url.pathname === "/__invite-owner-lookups" && req.method === "GET") {
    sendJson(res, 200, inviteOwnerLookups);
    return;
  }

  sendJson(res, 404, {
    message: `mock-supabase-server: unhandled ${req.method} ${url.pathname}`,
  });
});

server.listen(PORT, HOST, () => {
  console.log(`[mock-supabase] listening on http://${HOST}:${PORT}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
