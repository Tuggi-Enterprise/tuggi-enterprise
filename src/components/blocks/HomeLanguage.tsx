import { useLocale, useTranslations } from "next-intl";
import { BookOpen } from "lucide-react";
import { DownloadCta } from "./DownloadCta";
import { PhoneFrame } from "./PhoneFrame";
import { PRODUCT_FACTS } from "@/lib/product-facts";

/**
 * "In your language" (spec-site-home-e-criadores-2026-12 §4, row 3; #1476).
 * The pills read `Languages.langs`, the one list of audio languages the site
 * publishes (BR-IDIOMA-001), like `LanguagesStrip`. The figure is "options",
 * never "languages" (BR-IDIOMA-002), and choosing it is a pass benefit
 * (BR-MONETIZACAO-071), which the sentence says.
 */
export function HomeLanguage() {
  const t = useTranslations("Home.Language");
  const locale = useLocale();
  const langs = useTranslations("Languages").raw("langs") as string[];

  return (
    <section data-block="language" className="bg-tuggi-bg py-16 lg:py-24">
      <div className="page-shell">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <div className="max-w-xl">
            <p className="mb-3 text-xs font-bold uppercase tracking-widest text-tuggi-primary-text sm:text-sm">
              {t("eyebrow")}
            </p>
            <h2 className="mb-4 text-3xl font-extrabold tracking-tight text-tuggi-dark sm:text-4xl">
              {t("title")}
            </h2>
            <p className="mb-6 text-lg leading-relaxed text-tuggi-slate">{t("body", PRODUCT_FACTS)}</p>
            <ul className="mb-6 flex flex-wrap gap-2">
              {langs.map((lang) => (
                <li
                  key={lang}
                  className="rounded-full border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-tuggi-dark"
                >
                  {lang}
                </li>
              ))}
            </ul>
            <p className="mb-8 flex items-start gap-3 text-base leading-relaxed text-tuggi-slate">
              <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-tuggi-primary-text" aria-hidden="true" />
              <span>{t("read")}</span>
            </p>
            <DownloadCta placement="home_language" />
          </div>
          <PhoneFrame
            src={`/images/app/home/${locale}/story-text.webp`}
            alt={t("phoneAlt")}
            sizes="(max-width: 1024px) 240px, 290px"
            className="max-w-[240px] lg:max-w-[290px]"
          />
        </div>
      </div>
    </section>
  );
}
