/**
 * The share link of a card — `tuggi.app/poi/<uuid>`, `/place/<uuid>` and
 * `/event/<uuid>` (card #1572, contract `docs/contracts/link-da-ficha.md`).
 *
 * The page reads no database in this version: it only hands the visitor to the
 * app or to the store. The id is checked for shape and never trusted further.
 */

export const SHARE_KINDS = ["poi", "place", "event"] as const;
export type ShareKind = (typeof SHARE_KINDS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isShareId(id: string): boolean {
  return UUID.test(id);
}

/** The scheme the app already routes (`DeepLinkService`, `case '/poi'`, `'/place'`, `'/event'`). */
export function shareAppSchemeUrl(kind: ShareKind, id: string): string {
  return `tuggi://${kind}?id=${encodeURIComponent(id)}`;
}
