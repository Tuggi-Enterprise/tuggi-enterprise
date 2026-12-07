import { useLocale, useTranslations } from "next-intl";
import { ArrowRight } from "lucide-react";
import { Link } from "@/i18n/routing";
import { RouteCard } from "./RouteCard";
import { FaqSection } from "./FaqSection";
import { homeRoutes } from "@/lib/routes";
import { toRouteCardVM } from "@/lib/tourView";

/** How many questions `Home.FAQ` carries; the FAQPage JSON-LD reads the same number. */
export const HOME_FAQ_COUNT = 7;

/**
 * "Routes to follow" and the FAQ, side by side (#1476; operator's adjustment 1
 * on #1474): at 1440 px the routes on the left and the questions on the right,
 * aligned by the top; at 390 px the routes first, the questions after.
 *
 * The routes are a row that scrolls with snap at every width: in half of the
 * rail a grid of three would squeeze each card under 200 px. With fewer than
 * three routes in the language the routes column does not render and the
 * questions take the row (spec §7).
 */
export function HomeRoutesAndFaq() {
  const t = useTranslations("Home.Routes");
  const locale = useLocale();
  const routes = homeRoutes(locale).map((route) => toRouteCardVM(route, locale));

  return (
    <section data-block="routes-faq" className="border-t border-gray-100 bg-white py-16 lg:py-24">
      <div
        className={`page-shell grid grid-cols-1 items-start gap-14 ${routes.length ? "lg:grid-cols-2 lg:gap-16" : ""}`}
      >
        {routes.length > 0 && (
          <div data-block="routes" className="min-w-0">
            <h2 className="mb-3 text-3xl font-extrabold tracking-tight text-tuggi-dark sm:text-4xl">{t("title")}</h2>
            <p className="mb-6 text-lg text-tuggi-slate">{t("lead")}</p>
            <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
              {routes.map((vm) => (
                <li key={vm.href} className="w-[78%] shrink-0 snap-start sm:w-[280px]">
                  <RouteCard vm={vm} />
                </li>
              ))}
            </ul>
            <Link
              href="/tours"
              className="mt-6 inline-flex min-h-11 items-center gap-2 rounded font-semibold text-tuggi-primary-text focus:outline-none focus-visible:ring-2 focus-visible:ring-tuggi-primary-text focus-visible:ring-offset-2"
            >
              {t("seeAll")}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        )}
        <FaqSection namespace="Home.FAQ" count={HOME_FAQ_COUNT} linkHref="/coverage" embedded />
      </div>
    </section>
  );
}
