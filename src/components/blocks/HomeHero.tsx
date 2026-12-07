import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { Headphones, Star } from "lucide-react";
import { AudioSampleCard } from "./AudioSampleCard";
import { DownloadCta } from "./DownloadCta";
import { PhoneFrame } from "./PhoneFrame";
import { PRODUCT_FACTS } from "@/lib/product-facts";
import { HERO_SAMPLE_ID, heroClipFor } from "@/lib/audio-samples";
import { formatRating, type StoreRating } from "@/lib/store-rating";

const STAT_PRE = "h-4 text-[11px] font-semibold uppercase leading-4 tracking-wide text-tuggi-slate";
const STAT_FIGURE = "text-lg sm:text-xl font-extrabold leading-tight text-tuggi-dark whitespace-nowrap";
const STAT_LABEL = "text-xs sm:text-sm leading-snug text-tuggi-slate";

/**
 * The home hero (spec-site-home-e-criadores-2026-12 §4, row 1; #1476).
 *
 * Everything a visitor needs before scrolling, at 390 x 844: the promise, the
 * one button, three figures and a story to hear without installing anything.
 * Server-rendered and never animation-gated: the `h1` is the LCP element.
 *
 * - The map is the app's own, cropped from a capture of Rio, with the Google
 *   attribution in HTML inside the panel (Geo Guidelines: the crop never cuts
 *   it). The panel's height is fixed, so nothing shifts while it loads.
 * - The audio card plays the cable car story in the page's language, only on a
 *   press, and loads nothing before it (`preload="none"`, operator on #1474).
 * - The App Store score is shown only from a fresh read (BR-COMUNICACAO-003,
 *   6.b); without one the row has two figures and no gap.
 * - No GPS rings: a pulsing area reads as a detection radius (BR-AUDIO-028).
 */
export function HomeHero({ rating }: { rating: StoreRating | null }) {
  const t = useTranslations("Home.Hero");
  const tm = useTranslations("Home");
  const locale = useLocale();
  const clip = heroClipFor(locale);

  return (
    <section data-block="hero" className="overflow-hidden bg-tuggi-bg pb-14 pt-5 lg:pb-24 lg:pt-14">
      <div className="page-shell">
        <div className="grid grid-cols-1 items-center gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.04fr)] lg:gap-14">
          <div className="max-w-xl">
            <p className="mb-3 text-xs font-bold uppercase tracking-widest text-tuggi-primary-text sm:text-sm lg:mb-5">
              {t("eyebrow")}
            </p>
            <h1 className="mb-3 text-[2rem] font-extrabold leading-[1.1] tracking-tight text-tuggi-dark sm:text-5xl lg:mb-6 lg:text-6xl">
              {t("title")}
            </h1>
            <p className="mb-5 text-base leading-relaxed text-tuggi-slate sm:text-lg lg:mb-8 lg:text-xl">
              {t("lead")}
            </p>
            <DownloadCta placement="home_hero" qr />
            <p className="mt-2.5 text-sm font-medium text-tuggi-slate">{tm("micro")}</p>

            <ul
              aria-label={t("statsA11y")}
              className={`mt-4 grid max-w-md gap-3 border-t border-gray-200 pt-4 sm:gap-8 lg:mt-8 lg:max-w-lg lg:pt-6 ${
                rating ? "grid-cols-3" : "grid-cols-2"
              }`}
            >
              {rating && (
                <li className="flex flex-col" data-store-rating={rating.country}>
                  <span className={STAT_PRE} aria-hidden="true" />
                  <strong className={`flex items-center gap-1 ${STAT_FIGURE}`}>
                    <span className="sr-only">
                      {t("ratingA11y", { rating: formatRating(rating.value, locale) })}
                    </span>
                    <span aria-hidden="true">{formatRating(rating.value, locale)}</span>
                    <Star
                      aria-hidden="true"
                      className="h-4 w-4 fill-tuggi-secondary text-tuggi-secondary sm:h-5 sm:w-5"
                    />
                  </strong>
                  <span className={STAT_LABEL} aria-hidden="true">
                    {t("ratingLabel")}
                  </span>
                </li>
              )}
              <li className="flex flex-col">
                <span className={STAT_PRE}>{t("pointsPre")}</span>
                <strong className={STAT_FIGURE}>{t("pointsFigure", PRODUCT_FACTS)}</strong>
                <span className={STAT_LABEL}>{t("pointsLabel")}</span>
              </li>
              <li className="flex flex-col">
                <span className={STAT_PRE} aria-hidden="true" />
                <strong className={STAT_FIGURE}>{t("languagesFigure", PRODUCT_FACTS)}</strong>
                <span className={STAT_LABEL}>{t("languagesLabel")}</span>
              </li>
            </ul>
          </div>

          <div className="relative lg:h-[600px]">
            <div className="relative h-[240px] overflow-hidden rounded-3xl bg-[#e9eff4] ring-1 ring-black/5 lg:absolute lg:inset-x-0 lg:inset-y-5 lg:h-auto lg:rounded-[2rem]">
              <Image
                src="/images/app/home/rio-map.webp"
                alt={t("mapAlt")}
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 640px"
                className="object-cover object-top"
              />
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-tuggi-dark/35 to-transparent lg:hidden"
              />
              <p className="absolute right-2 top-2 rounded bg-white/85 px-1.5 py-0.5 text-[10px] font-medium leading-4 text-slate-700 lg:bottom-2 lg:left-3 lg:right-auto lg:top-auto">
                {t("mapAttribution")}
              </p>
            </div>

            <div className="absolute right-10 top-1/2 hidden w-[280px] -translate-y-1/2 lg:block">
              <PhoneFrame
                src={`/images/app/home/${locale}/guide-narrating.webp`}
                alt={t("phoneAlt")}
                sizes="280px"
                className="max-w-none"
              />
            </div>

            <div className="absolute inset-x-3 bottom-3 lg:inset-x-auto lg:-left-12 lg:bottom-14 lg:w-[336px]">
              <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-tuggi-dark px-3 py-1.5 text-xs font-bold text-white shadow-md">
                <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
                {t("audioLabel")}
              </p>
              <AudioSampleCard
                variant="inline"
                preload="none"
                sample={{
                  id: HERO_SAMPLE_ID,
                  placeName: t("audioName"),
                  city: t("audioPlace"),
                  transcript: null,
                  clips: [clip],
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
