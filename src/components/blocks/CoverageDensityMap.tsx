import { Fragment } from "react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowRight } from "lucide-react";

import { Link as LocalizedLink } from "@/i18n/routing";
import type { StateCoverage } from "@/lib/coverage";
import { COVERED_FILL, countryOptions, groupCoverage } from "@/lib/coverage-density";
import { CoverageDensityCanvas } from "./CoverageDensityCanvas";

interface Props {
  states: StateCoverage[];
  /** "<country>|<region>" → route hub path, built on the server. */
  tourHubs?: Record<string, string>;
  /**
   * How far the served text goes.
   *
   * `"regions"` is /coverage: every region of every country where Tuggi is,
   * which is what makes the page worth indexing.
   *
   * `"countries"` is the home (#194). The select above the map already carries
   * every country in the served HTML (#1483), so the home adds only the link
   * to the full list: every region printed on the highest-traffic page would
   * be the whole of /coverage published twice.
   */
  detail?: "regions" | "countries";
}

/**
 * Where Tuggi is, as a world map and as text (#1483).
 *
 * **The text is not a caption, it is the content.** The map is a client
 * drawing that needs JavaScript and a `fetch` to say anything; the select of
 * countries, the legend and, on /coverage, the list of regions say the same in
 * the HTML the server sends (DS-COMPONENTE-006).
 *
 * **No number on this page comes from the snapshot** (BR-COMUNICACAO-002): it
 * may say which countries and regions exist, never how many points they have.
 * Published coverage figures live in `lib/product-facts.ts`.
 */
export async function CoverageDensityMap({ states, tourHubs = {}, detail = "regions" }: Props) {
  const t = await getTranslations("Coverage.Density");
  const locale = await getLocale();
  const groups = groupCoverage(states, locale, tourHubs);

  if (!groups.length) return null;

  return (
    <>
      <section data-block="coverage-density" className="py-20 bg-tuggi-dark relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-10"
          style={{
            backgroundImage: "radial-gradient(var(--color-tuggi-slate) 1px, transparent 1px)",
            backgroundSize: "30px 30px",
          }}
        />

        <div className="container mx-auto px-6 relative z-10">
          <h2 className="mb-10 text-center text-3xl md:text-5xl font-black text-white">
            {t("sectionTitle")}
          </h2>

          <CoverageDensityCanvas countries={countryOptions(states, locale)} />

          {/* Server-rendered on purpose: the one key to a drawing that says
              nothing without it, so colour does not carry it alone (SC 1.4.1). */}
          <p className="mt-6 flex items-center justify-center gap-2">
            <span
              data-covered-swatch
              aria-hidden="true"
              className="h-3 w-4 shrink-0 rounded-[3px]"
              style={{ backgroundColor: COVERED_FILL }}
            />
            <span className="text-sm font-semibold text-gray-300">{t("legendCovered")}</span>
          </p>

          {detail === "countries" && (
            <div className="mt-6 text-center">
              <LocalizedLink
                href="/coverage"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded font-semibold text-tuggi-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-tuggi-primary focus-visible:ring-offset-2 focus-visible:ring-offset-tuggi-dark"
              >
                {t("countryListCta")}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </LocalizedLink>
            </div>
          )}
        </div>
      </section>

      {detail === "regions" && (
      <section data-block="coverage-list" className="py-20 bg-white border-t border-gray-100">
        <div className="container mx-auto px-6">
          <div className="text-center mb-12">
            <h3 className="text-3xl md:text-4xl font-black text-tuggi-dark mb-4">
              {t("listTitle")}
            </h3>
            <p className="text-tuggi-slate text-lg max-w-2xl mx-auto">
              {t("listIntro")}
            </p>
          </div>

          {groups.map((group) => (
            <div key={group.id} className="mb-12 last:mb-0">
              <h4 className="text-xs font-bold uppercase tracking-widest text-tuggi-slate mb-5 pb-2 border-b border-gray-200">
                {t(`group.${group.id}`)}
              </h4>
              <ul className="columns-1 sm:columns-2 lg:columns-3 gap-8">
                {group.countries.map((country) => (
                  <li key={country.country} className="break-inside-avoid mb-6">
                    <span className="block text-base font-black text-tuggi-dark leading-tight">
                      {country.label}
                    </span>
                    <p className="text-sm text-tuggi-slate leading-relaxed">
                      {country.regions.map((region, index) => (
                        <Fragment key={region.name}>
                          {index > 0 && ", "}
                          {region.href ? (
                            <Link
                              href={region.href}
                              className="text-tuggi-primary-text font-semibold underline decoration-tuggi-primary/40 underline-offset-2 hover:decoration-tuggi-primary"
                            >
                              {region.name}
                            </Link>
                          ) : (
                            region.name
                          )}
                        </Fragment>
                      ))}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
      )}
    </>
  );
}
