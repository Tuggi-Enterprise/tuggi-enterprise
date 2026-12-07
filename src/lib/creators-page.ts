/**
 * The one switch of the creators page (#1477).
 *
 * Off, the page answers at its four slugs with `noindex` and nothing on the
 * site points at it: no menu item, no footer line, no door on the home, no
 * sitemap entry. On, all of those appear and the `noindex` goes. Everything
 * that depends on the page being public reads this constant and nothing else.
 *
 * It stays off until the route import is live in the Portal (BR-B2B-075 item
 * 6): the card that turns it on brings the import texts with it.
 */
export const CREATORS_PAGE_PUBLISHED = false;
