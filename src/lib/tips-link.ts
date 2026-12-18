/**
 * The tips page — `tuggi.app/t/<slug>`, card #1615 (W6 of epic #1607), spec
 * `docs/design/spec-web-dicas-e-ofertas-1609-2026-12.md` §8 and §12.
 *
 * This file owns the page's UI type and every decision the page takes about
 * it, as pure functions (no React, no Next, no database), so a spec can run
 * them in Node. WHERE the data comes from is `tips-link-source.ts`.
 *
 * BR-ROTA-014 items 6 and 8, BR-ROTA-015 (the four anchors), BR-EVENTO-010
 * (the event the author registers), BR-B2B-079 (offer and seal).
 */

import { UUID_PATTERN } from "./attribution";

/** The public link of a package. Never `/r/` and never a path starting with `d` (BR-ROTA-014 item 8). */
export const TIPS_LINK_ORIGIN = "https://tuggi.app";

export function tipsLinkOf(slug: string): string {
  return `${TIPS_LINK_ORIGIN}/t/${slug}`;
}

/** The category chips, in the order the page shows them (BR-ROTA-014 item 6: closed list of four). */
export const TIP_CATEGORIES = ["places", "events", "ads", "misc"] as const;
export type TipCategory = (typeof TIP_CATEGORIES)[number];

/** The relation seal of an offer (BR-B2B-079 item 4.b), plus the two owners that carry their own word. */
export type OfferSeal = "affiliate" | "paid" | "own" | "place" | "tuggi";

/** How the visitor redeems an offer on the web. `app` has no web button: the app does not open a package yet. */
export type OfferRedeem =
  | { kind: "link"; url: string }
  | { kind: "call"; phone: string }
  /** `message` is the text the owner wrote for the chat, in his own words (BR-B2B-080 item 1.e); never translated. */
  | { kind: "whatsapp"; phone: string; message: string | null }
  | { kind: "app" };

export interface TipOffer {
  id: string;
  name: string;
  /** What the visitor gets, at most 140 characters (BR-B2B-079 item 6). */
  benefit: string;
  /** Short instruction, already translated by the server into the page language. */
  instruction: string | null;
  /** ISO instant; the offer is gone after it. Null: no end. */
  validUntil: string | null;
  seal: OfferSeal;
  redeem: OfferRedeem;
  /** The code the visitor says or types when using the offer (BR-B2B-080 item 1); null without one. */
  code: string | null;
  /** The author declared a tie with whoever offers (BR-B2B-079 item 4.d). */
  authorTie: boolean;
}

export type EventPricing =
  | { kind: "free" }
  | { kind: "single"; amount: number; currency: string }
  | { kind: "range"; min: number; max: number; currency: string }
  /** The author gave no price and did not mark it free: the page shows none rather than guess. */
  | { kind: "unknown" };

export interface TipEvent {
  name: string;
  /** ISO instants (BR-EVENTO-010 item 1.c). */
  startsAt: string;
  endsAt: string;
  /** IANA zone of the venue: the hour the author typed is the venue's hour. */
  timeZone: string;
  venue: string | null;
  pricing: EventPricing;
  /** `https` sale page of the organizer; null without one (BR-EVENTO-010 item 2). */
  ticketUrl: string | null;
  /** The organizer's WhatsApp, digits only, with the country code. */
  ticketWhatsapp: string | null;
}

/** The four anchors of BR-ROTA-015, plus the offer that stands alone in the package (BR-ROTA-014 item 7). */
export type TipAnchor =
  | {
      kind: "place";
      name: string;
      /** The catalogue point's id, the target of `/poi/<id>`; null for a place the author marked that is not a point yet. */
      poiId: string | null;
      hasStory: boolean;
      /** The line under the name (neighbourhood, address area), already localized. */
      area: string | null;
    }
  | ({ kind: "event"; poiId: string | null } & TipEvent)
  | { kind: "city"; title: string; cityName: string }
  | { kind: "standalone"; title: string };

export interface Tip {
  id: string;
  /** The author's text, at most 500 characters (BR-ROTA-015 item 2). It never sells. */
  text: string;
  /** Photo the page serves, a path of this site or an `https` URL of the media host. */
  photoUrl: string | null;
  anchor: TipAnchor;
  offer: TipOffer | null;
  /** WGS84 position when the tip has a place; null for city and standalone offer. */
  position: { lat: number; lng: number } | null;
}

export interface TipsCreator {
  /** The public @, no `@` in it. */
  handle: string;
  photoPath: string | null;
  /** The creator record the package credits (BR-B2B-066 item 3); null credits nobody. */
  partnerId: string | null;
}

export interface TipsPackage {
  slug: string;
  name: string;
  region: string | null;
  country: string | null;
  /** `public` is indexable; `link_only` is `noindex` (BR-ROTA-014 item 5). */
  visibility: "public" | "link_only";
  creator: TipsCreator;
  /** The author's order (BR-ROTA-014 item 6). */
  tips: Tip[];
}

/**
 * What the page may know about a link. One answer for every state without a
 * live version (draft, first version in review, refused, paused, deleted,
 * removed by moderation, unknown slug, database down): BR-ROTA-014 item 8.a.
 */
export type TipsLookup = { status: "available"; package: TipsPackage } | { status: "unavailable" };

export const UNAVAILABLE: TipsLookup = { status: "unavailable" };

/** BR-ROTA-014 item 6: derived from the anchor and from having an offer; the offer wins. */
export function tipCategoryOf(tip: Tip): TipCategory {
  if (tip.offer || tip.anchor.kind === "standalone") return "ads";
  switch (tip.anchor.kind) {
    case "place":
      return "places";
    case "event":
      return "events";
    default:
      return "misc";
  }
}

/** An event is over from the instant it ends (BR-EVENTO-010; decided on the server at each opening). */
export function isEventEnded(event: Pick<TipEvent, "endsAt">, now: Date): boolean {
  const end = Date.parse(event.endsAt);
  return Number.isFinite(end) && end <= now.getTime();
}

/** An offer past its date is not shown (BR-B2B-079 item 2.b: nothing stale is offered). */
export function isOfferLive(offer: TipOffer, now: Date): boolean {
  if (!offer.validUntil) return true;
  const end = Date.parse(offer.validUntil);
  return !Number.isFinite(end) || end > now.getTime();
}

/**
 * Drops the offers that are over, and the standalone item that only carried one.
 * Runs before the categories are counted: a tip that lost its offer goes back to its anchor's category.
 */
export function settleTips(tips: Tip[], now: Date): Tip[] {
  const out: Tip[] = [];
  for (const tip of tips) {
    const live = tip.offer && isOfferLive(tip.offer, now) ? tip.offer : null;
    if (tip.anchor.kind === "standalone" && !live) continue;
    out.push(live === tip.offer ? tip : { ...tip, offer: live });
  }
  return out;
}

/** The `?c=` value of a chip; anything outside the closed list is "all" (null). */
export function parseTipCategory(raw: string | string[] | undefined): TipCategory | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return (TIP_CATEGORIES as readonly string[]).includes(value ?? "") ? (value as TipCategory) : null;
}

/** Filtering never reorders: the author's order stays (BR-ROTA-014 item 6). */
export function filterTips(tips: Tip[], category: TipCategory | null): Tip[] {
  return category ? tips.filter((tip) => tipCategoryOf(tip) === category) : tips;
}

export function categoryCounts(tips: Tip[]): Record<TipCategory, number> {
  const counts: Record<TipCategory, number> = { places: 0, events: 0, ads: 0, misc: 0 };
  for (const tip of tips) counts[tipCategoryOf(tip)] += 1;
  return counts;
}

/** `/poi/<id>` for a tip anchored on a catalogue point; null for every other anchor (spec §0.17). */
export function tipPoiPath(tip: Tip): string | null {
  const anchor = tip.anchor;
  if ((anchor.kind === "place" || anchor.kind === "event") && anchor.poiId && UUID_PATTERN.test(anchor.poiId)) {
    return `/poi/${anchor.poiId}`;
  }
  return null;
}

/** `noindex` for a package that is not public, and for every unavailable answer (BR-ROTA-014 items 5 and 8.a). */
export function isIndexable(lookup: TipsLookup): boolean {
  return lookup.status === "available" && lookup.package.visibility === "public";
}

/** Cuts at the last whole word under `max`, as the copy asks for title (60) and description (155). */
export function clipAtWord(value: string, max: number): string {
  const clean = value.trim().replace(/\s+/g, " ");
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return (space > max * 0.5 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, "");
}

/** Only `https` leaves the page for a ticket or an offer; the data is typed by hand upstream. */
export function safeHttpsUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * `https://wa.me/<digits>`; the number is the organizer's, digits with the country code. With a
 * `message` the chat opens with it written (`?text=`), percent-encoded; without, only the number.
 */
export function whatsappUrlOf(phone: string | null | undefined, message?: string | null): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return null;
  const text = (message ?? "").trim();
  return text ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : `https://wa.me/${digits}`;
}

export function telUrlOf(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/[^\d+]/g, "");
  return digits.replace(/\D/g, "").length >= 6 ? `tel:${digits}` : null;
}

/**
 * What an event card shows, decided from the data and the clock: the ticket
 * buttons exist only for a live, paid-or-registered event with no offer taking
 * their place (spec §12 item 7: "with an offer, only the offer's button").
 */
export interface EventCardState {
  ended: boolean;
  ticketUrl: string | null;
  whatsappUrl: string | null;
}

export function eventCardState(tip: Tip, now: Date): EventCardState {
  const none: EventCardState = { ended: false, ticketUrl: null, whatsappUrl: null };
  if (tip.anchor.kind !== "event") return none;
  const ended = isEventEnded(tip.anchor, now);
  if (ended || tip.offer) return { ...none, ended };
  return {
    ended,
    ticketUrl: safeHttpsUrl(tip.anchor.ticketUrl),
    whatsappUrl: whatsappUrlOf(tip.anchor.ticketWhatsapp),
  };
}

/** The two time lines of an event, formatted on the server in the page language and the venue's zone. */
export function formatEventWhen(
  event: Pick<TipEvent, "startsAt" | "endsAt" | "timeZone">,
  locale: string
): { sameDay: boolean; date: string; from: string; to: string; start: string; end: string } {
  const zone = event.timeZone || "UTC";
  const day = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone: zone });
  const hour = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: zone });
  const full = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: zone,
  });
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  return {
    sameDay: day.format(start) === day.format(end),
    date: day.format(start),
    from: hour.format(start),
    to: hour.format(end),
    start: full.format(start),
    end: full.format(end),
  };
}

export function formatMoney(amount: number, currency: string, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: amount % 1 ? 2 : 0 }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}
