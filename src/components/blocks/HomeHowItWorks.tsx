import { useLocale, useTranslations } from "next-intl";
import { Music, Navigation } from "lucide-react";
import { PhoneFrame } from "./PhoneFrame";

const STEPS = [1, 2, 3] as const;

/**
 * "Turn on the guide. It does the rest." (spec-site-home-e-criadores-2026-12
 * §4, row 2; #1476). The effort is one tap: three numbered steps, and two lines
 * that say the guide plays alongside the navigation app and the music
 * (BR-AUDIO-019). Static: no line drawing itself, nothing in a loop.
 */
export function HomeHowItWorks() {
  const t = useTranslations("Home.How");
  const locale = useLocale();

  return (
    <section data-block="how" className="border-t border-gray-100 bg-white py-16 lg:py-24">
      <div className="page-shell">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <div className="relative order-2 lg:order-1">
            <div
              aria-hidden="true"
              className="absolute left-1/2 top-1/2 aspect-square h-[78%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-tuggi-bg"
            />
            <div className="relative">
              <PhoneFrame
                src={`/images/app/home/${locale}/guide-started.webp`}
                alt={t("phoneAlt")}
                sizes="(max-width: 1024px) 240px, 290px"
                className="max-w-[240px] lg:max-w-[290px]"
              />
            </div>
          </div>
          <div className="order-1 max-w-xl lg:order-2">
            <h2 className="mb-3 text-3xl font-extrabold tracking-tight text-tuggi-dark sm:text-4xl">
              {t("title")}
            </h2>
            <p className="mb-8 text-lg text-tuggi-slate">{t("lead")}</p>
            <ol className="flex flex-col gap-6">
              {STEPS.map((n) => (
                <li key={n} className="flex gap-4">
                  <span
                    aria-hidden="true"
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-tuggi-primary text-base font-bold text-white"
                  >
                    {n}
                  </span>
                  <div>
                    <h3 className="text-lg font-bold leading-snug text-tuggi-dark">{t(`step${n}Title`)}</h3>
                    <p className="mt-1 text-base leading-relaxed text-tuggi-slate">{t(`step${n}Text`)}</p>
                  </div>
                </li>
              ))}
            </ol>
            <ul className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <li className="flex items-center gap-3 rounded-2xl bg-tuggi-bg px-4 py-3.5 text-sm font-semibold text-tuggi-dark">
                <Navigation className="h-5 w-5 shrink-0 text-tuggi-primary-text" aria-hidden="true" />
                {t("withNavigation")}
              </li>
              <li className="flex items-center gap-3 rounded-2xl bg-tuggi-bg px-4 py-3.5 text-sm font-semibold text-tuggi-dark">
                <Music className="h-5 w-5 shrink-0 text-tuggi-primary-text" aria-hidden="true" />
                {t("withMusic")}
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
