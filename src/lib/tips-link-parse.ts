import { UUID_PATTERN } from "./attribution";
import { parseAuthorHandle, parseAuthorPhotoPath } from "./route-link";
import {
  UNAVAILABLE,
  type EventPricing,
  type OfferRedeem,
  type OfferSeal,
  type Tip,
  type TipAnchor,
  type TipOffer,
  type TipsLookup,
} from "./tips-link";

/**
 * `core.get_tips_pack_v1` row -> `TipsPackage`: the one place the columns of
 * the public read (contract `link-da-rota.md` §8) meet the page's type. Pure
 * (no Next, no database) so a spec runs it in Node. Card #1615.
 *
 * BR-ROTA-014 item 8.a: anything that is not an object with a name and an
 * author is the single "unavailable" answer. A field that is wrong inside one
 * item drops that item, never the package.
 */

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;
const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const isoOf = (value: unknown): string | null => {
  const raw = text(value);
  return raw && Number.isFinite(Date.parse(raw)) ? raw : null;
};

/** The bucket of the keys in `photo_keys` (contract §8.4). */
export const TIPS_PHOTO_BUCKET = "travel-diary-photos";

/** The first photo key of every item that has one, in the author's order and without repeats. */
export function firstPhotoKeys(data: unknown): string[] {
  const items = isObject(data) && Array.isArray(data.items) ? data.items : [];
  const keys: string[] = [];
  for (const item of items) {
    const list = isObject(item) && Array.isArray(item.photo_keys) ? item.photo_keys : [];
    const key = text(list[0]);
    if (key && !keys.includes(key)) keys.push(key);
  }
  return keys;
}

function sealOf(offer: Json): OfferSeal {
  // The owner who carries their own word wins over the seal column (type `OfferSeal`).
  if (offer.owner_kind === "place") return "place";
  if (offer.owner_kind === "tuggi") return "tuggi";
  if (offer.seal === "affiliate") return "affiliate";
  if (offer.seal === "own_service") return "own";
  return "paid";
}

function redeemOf(offer: Json): OfferRedeem {
  const methods = Array.isArray(offer.redeem_methods) ? offer.redeem_methods : [];
  const link = text(offer.link_url);
  const whatsapp = text(offer.whatsapp);
  const phone = text(offer.phone);
  if (methods.includes("link") && link) return { kind: "link", url: link };
  if (methods.includes("whatsapp") && whatsapp) return { kind: "whatsapp", phone: whatsapp, message: text(offer.whatsapp_message) };
  if (methods.includes("call") && phone) return { kind: "call", phone };
  return { kind: "app" };
}

function offerOf(raw: unknown, authorTie: boolean): TipOffer | null {
  if (!isObject(raw)) return null;
  const id = text(raw.offer_id);
  const name = text(raw.name);
  const benefit = text(raw.benefit);
  if (!id || !name || !benefit) return null;
  const methods = Array.isArray(raw.redeem_methods) ? raw.redeem_methods : [];
  return {
    id,
    name,
    benefit,
    instruction: text(raw.instruction),
    validUntil: isoOf(raw.valid_until),
    seal: sealOf(raw),
    redeem: redeemOf(raw),
    code: methods.includes("spoken_code") || methods.includes("verified_code") ? text(raw.code) : null,
    authorTie,
  };
}

function pricingOf(event: Json): EventPricing {
  const currency = text(event.currency) ?? "BRL";
  const min = num(event.price_min);
  const max = num(event.price_max);
  if (event.is_free === true) return { kind: "free" };
  if (min !== null && max !== null && max > min) return { kind: "range", min, max, currency };
  const amount = min ?? max;
  return amount !== null ? { kind: "single", amount, currency } : { kind: "unknown" };
}

function anchorOf(item: Json, title: string, cityName: string | null): TipAnchor | null {
  const attraction = text(item.attraction_id);
  const poiId = attraction && UUID_PATTERN.test(attraction) ? attraction : null;
  switch (item.kind) {
    case "poi":
      return { kind: "place", name: title, poiId, hasStory: item.on_air === true, area: null };
    case "annotation":
      return { kind: "place", name: title, poiId, hasStory: false, area: null };
    case "event": {
      const event = item.event;
      if (!isObject(event)) return null;
      const startsAt = isoOf(event.starts_at);
      const endsAt = isoOf(event.ends_at);
      if (!startsAt || !endsAt) return null;
      const venueId = text(event.venue_attraction_id);
      return {
        kind: "event",
        poiId: venueId && UUID_PATTERN.test(venueId) ? venueId : null,
        name: text(event.name) ?? title,
        startsAt,
        endsAt,
        timeZone: text(event.timezone) ?? "UTC",
        venue: text(event.venue_name),
        pricing: pricingOf(event),
        ticketUrl: text(event.ticket_url),
        ticketWhatsapp: text(event.whatsapp),
      };
    }
    case "city":
      return { kind: "city", title, cityName: cityName ?? title };
    case "offer":
      return { kind: "standalone", title };
    default:
      return null;
  }
}

export function tipOf(raw: unknown, cityName: string | null, photoUrls: ReadonlyMap<string, string>): Tip | null {
  if (!isObject(raw)) return null;
  const ref = text(raw.ref);
  if (!ref) return null;
  const authorTie = raw.author_tie === true;
  const offer = offerOf(raw.offer, authorTie);
  const title = text(raw.title) ?? offer?.name ?? null;
  if (!title) return null;
  const anchor = anchorOf(raw, title, cityName);
  if (!anchor) return null;
  // A standalone offer is only the offer: without a valid one there is no item.
  if (anchor.kind === "standalone" && !offer) return null;
  const keys = Array.isArray(raw.photo_keys) ? raw.photo_keys : [];
  const key = text(keys[0]);
  const lat = num(raw.lat);
  const lng = num(raw.lng);
  return {
    id: ref,
    text: text(raw.description) ?? "",
    photoUrl: key ? (photoUrls.get(key) ?? null) : null,
    anchor,
    offer,
    position: lat !== null && lng !== null ? { lat, lng } : null,
  };
}

export function parseTipsPack(data: unknown, photoUrls: ReadonlyMap<string, string> = new Map()): TipsLookup {
  const row = Array.isArray(data) ? data[0] : data;
  if (!isObject(row) || row.route_kind !== "tips") return UNAVAILABLE;
  const slug = text(row.slug);
  const name = text(row.name);
  const author = row.author;
  if (!slug || !name || !isObject(author)) return UNAVAILABLE;
  const handle = parseAuthorHandle(author.handle);
  if (!handle) return UNAVAILABLE;
  const visibility = row.visibility === "public" ? "public" : "link_only";
  const partner = text(row.author_partner_id);
  const cityName = text(row.city);
  const items = Array.isArray(row.items) ? row.items : [];
  return {
    status: "available",
    package: {
      slug,
      name,
      region: text(row.region),
      country: text(row.country),
      visibility,
      creator: {
        handle,
        photoPath: parseAuthorPhotoPath(author.photo_url),
        partnerId: partner && UUID_PATTERN.test(partner) ? partner : null,
      },
      tips: items.flatMap((item) => tipOf(item, cityName, photoUrls) ?? []),
    },
  };
}
