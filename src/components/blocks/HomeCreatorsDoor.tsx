import { useTranslations } from "next-intl";
import { ArrowRight } from "lucide-react";
import { Link } from "@/i18n/routing";

/**
 * The home's one line to the creators page (#1477). The home renders it only
 * while the page is public (src/lib/creators-page.ts).
 */
export function HomeCreatorsDoor() {
  const t = useTranslations("Home.CreatorsDoor");
  return (
    <section data-block="creators-door" className="bg-tuggi-bg pt-4">
      <div className="page-shell">
        <p className="flex flex-col gap-2 rounded-2xl bg-white px-6 py-5 text-tuggi-slate ring-1 ring-gray-200 sm:flex-row sm:items-center sm:justify-between">
          <span>{t("text")}</span>
          <Link
            href="/creators"
            className="inline-flex min-h-11 items-center gap-2 rounded font-semibold text-tuggi-primary-text focus:outline-none focus-visible:ring-2 focus-visible:ring-tuggi-primary-text focus-visible:ring-offset-2"
          >
            {t("link")}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </p>
      </div>
    </section>
  );
}
