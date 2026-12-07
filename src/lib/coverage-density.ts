/**
 * coverage-density.ts — everything the coverage map decides before it draws.
 *
 * Kept out of the component on purpose: the frame, the cut of what counts as a
 * country where Tuggi is, the TopoJSON-to-snapshot matching and the grouping of
 * the textual alternative are all testable without a browser.
 *
 * Since #1483 the map is the whole world, country by country: Tuggi brings a
 * country in whole, so the drawing has no region, no state and no density. A
 * country is either painted or it is not.
 *
 * **What this module may and may not publish.** It reads
 * `src/data/coverage-snapshot.json`. BR-COMUNICACAO-002 draws the line: the
 * snapshot may feed **data navigation** (which countries and regions exist)
 * and may not feed a **number presented as a claim**. So nothing here returns
 * a count for display; the counts only decide which countries make the cut.
 * Published coverage figures come from `lib/product-facts.ts`, which reads the
 * rule and not this file.
 */

import type { StateCoverage } from "./coverage";
import { getCountryDisplayName, localizedCountryLabel } from "./countryNames";

// ── Normalise: lowercase + strip combining diacritics + trim ─────────────────
export const norm = (s: string) =>
  s ? s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim() : "";

// ── The frame: the whole world, at its true proportions (#1483) ─────────────

/**
 * The map does not pan and does not zoom: it is the world, in Equal Earth, an
 * equal-area projection, so no country looks bigger than it is. Antarctica is
 * left out of the drawing and of the box. `scale` and `center` are the rest of
 * the world fitted to the 800-unit width with d3-geo's `geoEqualEarth` (the
 * projection `react-simple-maps` builds from the same name), with a few units
 * of margin; the height is what that fit leaves, so the frame has no band of
 * empty sea above or below.
 */
export const MAP_FRAME = {
  projection: "geoEqualEarth",
  width: 800,
  height: 352,
  center: [0, 6.89] as [number, number],
  scale: 148.3,
};

/** TopoJSON countries that are never drawn: nobody travels there with Tuggi, and it doubles the frame's height. */
export const UNDRAWN_COUNTRIES = new Set(["Antarctica"]);

// ── Colours: grey where Tuggi is not, one colour where it is ────────────────

/**
 * Water. Every value is `color-mix` of an existing brand token: no hex is
 * written here, and re-tuning a token re-tunes the map (DS-COR-001).
 */
export const MAP_OCEAN_FILL =
  "color-mix(in srgb, var(--color-tuggi-slate) 8%, var(--color-tuggi-dark))";
/** A country where Tuggi is not, yet. */
export const MAP_LAND_FILL =
  "color-mix(in srgb, var(--color-tuggi-slate) 25%, var(--color-tuggi-dark))";
export const MAP_LAND_STROKE =
  "color-mix(in srgb, var(--color-tuggi-slate) 45%, var(--color-tuggi-dark))";
/**
 * A country where Tuggi is, the whole of it. Against the grey land it clears
 * the 3:1 of a graphic object (SC 1.4.11), asserted in
 * `tests/e2e/coverage-density.spec.ts`.
 */
export const COVERED_FILL = "var(--color-tuggi-primary)";
/** The country picked in the select, so it stands out from the other covered ones. */
export const SELECTED_FILL = "var(--color-tuggi-secondary)";

// ── Which countries count ────────────────────────────────────────────────────

/**
 * Points below which a country is not one where Tuggi is (#1483): a country
 * the import pipeline brings in arrives whole, with thousands of points, and
 * one with a few hundred is the spill of a neighbour's import (Morocco off
 * Spain). The `data` checked the bank on #1483: there is no list of the
 * countries the pipeline brings in, so the cut is this floor.
 */
export const COUNTRY_MIN_POINTS = 1000;

/**
 * Country names as Natural Earth writes them, where they differ from the
 * snapshot. Kept tiny on purpose: `tests/e2e/coverage-density.spec.ts` asserts
 * every active country of the snapshot ends up with a drawn shape, so a name
 * that stops matching fails loudly instead of dropping a country off the map.
 */
export const TOPO_COUNTRY_ALIASES: Record<string, string> = {
  "dominican rep.": "Dominican Republic",
  czechia: "Czech Republic",
};

/** The snapshot country a TopoJSON country shape belongs to. */
export function snapshotCountryOf(topoName: string): string {
  return TOPO_COUNTRY_ALIASES[norm(topoName)] ?? topoName;
}

/** Points per snapshot country, every region summed. Used to cut and to order, never shown. */
function pointsByCountry(states: StateCoverage[]): Map<string, number> {
  const total = new Map<string, number>();
  for (const s of states) {
    if (s.activeCount <= 0) continue;
    total.set(s.country, (total.get(s.country) ?? 0) + s.activeCount);
  }
  return total;
}

/** Snapshot countries where Tuggi is, densest first: the ones at or above `COUNTRY_MIN_POINTS`. */
export function activeCountries(states: StateCoverage[]): string[] {
  return [...pointsByCountry(states).entries()]
    .filter(([, points]) => points >= COUNTRY_MIN_POINTS)
    .sort((a, b) => b[1] - a[1])
    .map(([country]) => country);
}

/** Snapshot countries left out by `COUNTRY_MIN_POINTS`, for the record on the card. */
export function cutCountries(states: StateCoverage[]): string[] {
  return [...pointsByCountry(states).entries()]
    .filter(([, points]) => points < COUNTRY_MIN_POINTS)
    .map(([country]) => country);
}

export interface CountryOption {
  /** The snapshot's own label: the identity, never shown to a reader. */
  country: string;
  /** The same country written in the page's language. */
  label: string;
}

/**
 * Every country where Tuggi is, written in the page's language and in that
 * language's alphabetical order: the options of the map's select. Built on the
 * server: the drawing is a client component, and resolving `Intl.DisplayNames`
 * or a collator on both sides of hydration is how the browser's ICU and Node's
 * get to disagree in a locale nobody tested (#215).
 */
export function countryOptions(states: StateCoverage[], locale: string): CountryOption[] {
  const collator = new Intl.Collator(locale);
  return activeCountries(states)
    .map((country) => ({ country, label: localizedCountryLabel(country, locale) }))
    .sort((a, b) => collator.compare(a.label, b.label));
}

// ── The textual alternative — names, grouped, in reading order ──────────────

export type CoverageGroupId = "americas" | "europe" | "other";

const EUROPE = new Set([
  "United Kingdom",
  "Ireland",
  "France",
  "Spain",
  "Portugal",
  "Italy",
  "Germany",
  "Austria",
  "Switzerland",
  "Belgium",
  "Luxembourg",
  "Slovenia",
  "Netherlands",
  "Czech Republic",
  "Croatia",
  "Iceland",
  "Poland",
  "Hungary",
]);

const AMERICAS = new Set([
  "United States of America",
  "Canada",
  "Mexico",
  "Guatemala",
  "Belize",
  "El Salvador",
  "Honduras",
  "Nicaragua",
  "Costa Rica",
  "Panama",
  "Cuba",
  "Haiti",
  "Dominican Republic",
  "Jamaica",
  "Colombia",
  "Venezuela",
  "Guyana",
  "Suriname",
  "Ecuador",
  "Peru",
  "Bolivia",
  "Brazil",
  "Paraguay",
  "Uruguay",
  "Chile",
  "Argentina",
]);

/** Which heading a country is listed under. */
export function groupOf(country: string): CoverageGroupId {
  if (AMERICAS.has(country)) return "americas";
  if (EUROPE.has(country)) return "europe";
  return "other";
}

export interface CoverageRegion {
  name: string;
  /** Route hub for this region, when one exists. */
  href: string | null;
}

export interface CoverageCountry {
  /** The snapshot's own label — the identity, never shown to a reader. */
  country: string;
  /** The same country written in the page's language. Display only (#215). */
  label: string;
  /** Every active region, densest first. Names only — see the module header. */
  regions: CoverageRegion[];
}

export interface CoverageGroup {
  id: CoverageGroupId;
  countries: CoverageCountry[];
}

const GROUP_ORDER: CoverageGroupId[] = ["americas", "europe", "other"];

/**
 * The map's information as text: every region of every country where Tuggi
 * is, grouped by continent, country ordered by coverage and region by size.
 *
 * Complete on purpose. This is what a reader without JavaScript, a crawler and
 * a screen reader get instead of 980 `aria-hidden` paths, and a list truncated
 * at four regions per country would be an alternative to a different map
 * (DS-COMPONENTE-006).
 *
 * `locale` is required rather than defaulted: what the reader sees is written
 * in the language of the page, and a default here would be a silent English
 * page waiting to happen. The **key** stays English — `tourHubs` is built by
 * `getStateHubPaths()` from `getCountryDisplayName()`, so a translated string
 * on that lookup would drop every route link with no error at all (#215).
 */
export function groupCoverage(
  states: StateCoverage[],
  locale: string,
  tourHubs: Record<string, string> = {}
): CoverageGroup[] {
  const byCountry = new Map<string, { total: number; regions: StateCoverage[] }>();
  const counted = new Set(activeCountries(states));

  for (const s of states) {
    if (s.activeCount <= 0 || !counted.has(s.country)) continue;
    const entry = byCountry.get(s.country) ?? { total: 0, regions: [] };
    entry.total += s.activeCount;
    entry.regions.push(s);
    byCountry.set(s.country, entry);
  }

  const countries: CoverageCountry[] = [...byCountry.entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .map(([country, entry]) => {
      // The key, in English. `getStateHubPaths()` writes the other half of this
      // string with the same function — the two have to stay the same fact.
      const hubKey = getCountryDisplayName(country);
      return {
        country,
        label: localizedCountryLabel(country, locale),
        regions: entry.regions
          .sort((a, b) => b.activeCount - a.activeCount)
          .map((r) => ({ name: r.state, href: tourHubs[`${hubKey}|${r.state}`] ?? null })),
      };
    });

  return GROUP_ORDER.map((id) => ({
    id,
    countries: countries.filter((c) => groupOf(c.country) === id),
  })).filter((group) => group.countries.length > 0);
}
