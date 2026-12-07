/**
 * route-slugs.mjs
 *
 * The public slug of a tour route, per site locale, and every slug the route
 * ever had. `update-routes.mjs` calls `assignLocaleSlugs` before it writes the
 * snapshot; the site only reads what lands there (`slugs`, `formerSlugs` on each
 * route of src/data/routes-snapshot.json).
 *
 * Why the snapshot carries the history (#1472): the slug is derived from the
 * route's name, and the curators shorten names. Each rename used to drop the
 * indexed URL into a 404 (`eletrico-28-pelos-morros-de-lisboa` became
 * `eletrico-28`). Carrying the old slugs forward from the previous snapshot is
 * what lets `tourRedirects()` in src/lib/routes.ts answer 301 for them.
 */

/** Lowercase, strip accents, keep [a-z0-9-], collapse separators to single hyphen. */
export function slugify(s) {
  return (s || "")
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // drop diacritics
    .replace(/['’`]/g, "") // drop apostrophes
    .replace(/[^a-z0-9]+/g, "-") // anything else (dash, punctuation, spaces) becomes a hyphen
    .replace(/^-+|-+$/g, "") // trim leading/trailing hyphens
    .replace(/-{2,}/g, "-"); // collapse repeats
}

/**
 * State hubs live at /tours/<country>/state/<state>. `state` is a static segment
 * and Next resolves it before the dynamic route slug, so a route slugged "state"
 * would be unreachable.
 */
export const RESERVED_ROUTE_SLUG = "state";

/**
 * Adds `slugs` and `formerSlugs` to every route, in place.
 *
 * - `slugs[locale]`, for each locale the route is published in: the slug of the
 *   route's name in that locale. The Portuguese one is `route.slug`, untouched.
 *   A locale whose name is the Portuguese name (no translation yet) keeps
 *   `route.slug`: no slug is invented ahead of the translation.
 * - A translated slug is unique per country and locale; a clash takes the same
 *   id suffix the base slug takes in update-routes.mjs.
 * - `formerSlugs`: every slug the same route id had in `previousRoutes` (base,
 *   per locale, and its own history) that it no longer has. Same country only:
 *   the redirect lives under the country segment.
 *
 * @param {Array<object>} routes          routes being written (with slug, countrySlug, locales, i18n)
 * @param {Array<object>} previousRoutes  routes of the snapshot being replaced
 */
export function assignLocaleSlugs(routes, previousRoutes = []) {
  const previousById = new Map(previousRoutes.map((r) => [r.id, r]));
  const used = new Map(); // `${countrySlug}|${locale}` -> Set(slug)
  const usedIn = (country, locale) => {
    const key = `${country}|${locale}`;
    if (!used.has(key)) used.set(key, new Set());
    return used.get(key);
  };

  // Base slugs first: they are already published and never move for a translation.
  for (const route of routes) {
    for (const locale of route.locales) usedIn(route.countrySlug, locale).add(route.slug);
  }

  for (const route of routes) {
    const slugs = {};
    for (const locale of route.locales) {
      const translated = slugify(route.i18n[locale]?.name);
      if (locale === "pt" || !translated || translated === route.slug) {
        slugs[locale] = route.slug;
        continue;
      }
      const taken = usedIn(route.countrySlug, locale);
      let slug = translated;
      if (taken.has(slug) || slug === RESERVED_ROUTE_SLUG) slug = `${slug}-${String(route.id).slice(0, 6)}`;
      taken.add(slug);
      slugs[locale] = slug;
    }
    route.slugs = slugs;

    const previous = previousById.get(route.id);
    const current = new Set(Object.values(slugs));
    const former = new Set();
    if (previous && previous.countrySlug === route.countrySlug) {
      for (const slug of [previous.slug, ...Object.values(previous.slugs ?? {}), ...(previous.formerSlugs ?? [])]) {
        if (slug && !current.has(slug)) former.add(slug);
      }
    }
    route.formerSlugs = [...former].sort();
  }
  return routes;
}
