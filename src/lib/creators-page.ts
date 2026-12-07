/**
 * The one switch of the creators page (#1477).
 *
 * Off, the page answers at its four slugs with `noindex` and nothing on the
 * site points at it: no menu item, no footer line, no door on the home, no
 * sitemap entry. On, all of those appear and the `noindex` goes. Everything
 * that depends on the page being public reads this constant and nothing else.
 *
 * On by the operator's order on #1477: the route import is live in
 * the Portal (Edge Function `import-route-draft` and
 * partner.tuggi.app/status/roteiros/importar), so BR-B2B-075 item 7 lets the
 * page out, with the import texts of item 6.
 */
export const CREATORS_PAGE_PUBLISHED = true;

/**
 * How many questions `Creators.FAQ` carries; the FAQPage JSON-LD and the e2e
 * read the same number. Seven since the import is live: q5 says the import is
 * for your own posts only (BR-B2B-075 item 6).
 */
export const CREATORS_FAQ_COUNT = 7;
