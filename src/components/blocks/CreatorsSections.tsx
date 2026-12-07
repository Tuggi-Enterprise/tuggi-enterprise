import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { ArrowRight, Check, MapPin } from "lucide-react";
import { DownloadCta } from "./DownloadCta";
import { PhoneFrame } from "./PhoneFrame";

/**
 * The sections of the creators page (#1477, spec-site-home-e-criadores-2026-12
 * §5), in the page's order. Server components: every word is in the HTML.
 *
 * Cut from the spec until the route import is live in the Portal (BR-B2B-075
 * item 6): the hero's post-to-route drawing, the link door and its "in
 * minutes" seal. The door left is the map and the recording. The captures of
 * the app's route list and of a partner's brand exist only in Portuguese; the
 * other languages show the narrating guide and no brand crop (spec §3).
 */

/** The languages that have the capture of a partner's route in the app's list, and of the brand sheet. */
const CREATOR_CAPTURE_LOCALES = new Set(["pt"]);

const H2 = "mb-4 text-3xl font-extrabold tracking-tight text-tuggi-dark sm:text-4xl";

export function CreatorsHero() {
  const t = useTranslations("Creators");
  const locale = useLocale();
  return (
    <section data-block="creators-hero" className="overflow-hidden bg-tuggi-bg pb-14 pt-8 lg:pb-24 lg:pt-16">
      <div className="page-shell grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:gap-16">
        <div className="max-w-2xl">
          <p className="mb-3 text-xs font-bold uppercase tracking-widest text-tuggi-primary-text sm:text-sm lg:mb-5">
            {t("Hero.eyebrow")}
          </p>
          <h1 className="mb-4 text-[2rem] font-extrabold leading-[1.1] tracking-tight text-tuggi-dark sm:text-5xl lg:mb-6">
            {t("Hero.title")}
          </h1>
          <p className="mb-6 text-base leading-relaxed text-tuggi-slate sm:text-lg lg:mb-8 lg:text-xl">
            {t("Hero.lead")}
          </p>
          <DownloadCta placement="creators_hero" label={t("cta")} qr />
          <p className="mt-2.5 text-sm font-medium text-tuggi-slate">{t("micro")}</p>
        </div>
        <div className="mx-auto hidden w-[260px] lg:block">
          <PhoneFrame
            src={`/images/app/home/${locale}/guide-narrating.webp`}
            alt={t("Follower.altGuide")}
            sizes="260px"
          />
        </div>
      </div>
    </section>
  );
}

export function CreatorDoors() {
  const t = useTranslations("Creators");
  return (
    <section data-block="creators-doors" className="bg-white py-16 lg:py-24">
      <div className="page-shell">
        <h2 className={H2}>{t("Doors.title")}</h2>
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-gray-200 bg-tuggi-bg p-6 lg:p-8">
            <h3 className="mb-2 text-xl font-bold text-tuggi-dark">{t("Doors.mapTitle")}</h3>
            <p className="mb-5 leading-relaxed text-tuggi-slate">{t("Doors.mapText")}</p>
            <ul aria-hidden="true" className="flex flex-col gap-2">
              {(["mapSample1", "mapSample2"] as const).map((key) => (
                <li
                  key={key}
                  className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-tuggi-dark ring-1 ring-gray-200"
                >
                  <MapPin className="h-4 w-4 text-tuggi-primary-text" />
                  {t(`Doors.${key}`)}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col justify-center gap-6 rounded-2xl border border-gray-200 p-6 lg:p-8">
            <p className="text-lg leading-relaxed text-tuggi-slate">{t("Doors.computer")}</p>
            <DownloadCta placement="creators_doors" label={t("cta")} />
          </div>
        </div>
      </div>
    </section>
  );
}

export function CreatorFollower() {
  const t = useTranslations("Creators.Follower");
  const locale = useLocale();
  const hasList = CREATOR_CAPTURE_LOCALES.has(locale);
  const notes = ["note1", "note2", "note3", "note4", "note5"] as const;
  return (
    <section data-block="creators-follower" className="bg-tuggi-bg py-16 lg:py-24">
      <div className="page-shell grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-4">
          <h2 className={H2}>{t("title")}</h2>
          <p className="mb-6 text-lg leading-relaxed text-tuggi-slate">{t("body")}</p>
          <ul className="flex flex-col gap-3">
            {(["point1", "point2", "point3"] as const).map((key) => (
              <li key={key} className="flex items-start gap-3 leading-relaxed text-tuggi-slate">
                <Check className="mt-1 h-4 w-4 shrink-0 text-tuggi-primary-text" aria-hidden="true" />
                {t(key)}
              </li>
            ))}
          </ul>
        </div>
        <div className="grid grid-cols-1 items-center gap-8 sm:grid-cols-[minmax(0,0.9fr)_auto_minmax(0,1.1fr)] lg:col-span-8">
          <figure className="rounded-2xl bg-[#fffbea] p-5 shadow-sm ring-1 ring-amber-200">
            <figcaption className="mb-3 text-xs font-bold uppercase tracking-widest text-tuggi-slate">
              {t("before")}
            </figcaption>
            <p className="mb-3 font-semibold text-tuggi-dark">{t("notebookTitle")}</p>
            <ol className="list-decimal pl-5 text-sm leading-7 text-slate-700">
              {notes.map((key) => (
                <li key={key}>{t(key)}</li>
              ))}
            </ol>
          </figure>
          <ArrowRight className="mx-auto hidden h-6 w-6 text-tuggi-slate sm:block" aria-hidden="true" />
          <div>
            <p className="mb-3 text-xs font-bold uppercase tracking-widest text-tuggi-primary-text">{t("withTuggi")}</p>
            <div className={`grid gap-4 ${hasList ? "grid-cols-2" : "grid-cols-1 max-w-[200px]"}`}>
              {hasList && (
                <figure>
                  <PhoneFrame
                    src={`/images/app/creators/${locale}/routes-list.webp`}
                    alt={t("altList")}
                    sizes="(max-width: 640px) 45vw, 200px"
                  />
                  <figcaption className="mt-2 text-center text-xs text-tuggi-slate">{t("captionList")}</figcaption>
                </figure>
              )}
              <figure>
                <PhoneFrame
                  src={`/images/app/home/${locale}/guide-narrating.webp`}
                  alt={t("altGuide")}
                  sizes="(max-width: 640px) 45vw, 200px"
                />
                <figcaption className="mt-2 text-center text-xs text-tuggi-slate">{t("captionGuide")}</figcaption>
              </figure>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function CreatorGains() {
  const t = useTranslations("Creators.Gains");
  const locale = useLocale();
  const hasBrand = CREATOR_CAPTURE_LOCALES.has(locale);
  return (
    <section data-block="creators-gains" className="bg-white py-16 lg:py-24">
      <div className="page-shell">
        <h2 className={H2}>{t("title")}</h2>
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-3xl bg-tuggi-dark p-6 text-white lg:p-10">
            <h3 className="mb-3 text-2xl font-bold">{t("commissionTitle")}</h3>
            <p className="mb-6 leading-relaxed text-slate-300">{t("commissionBody")}</p>
            <ol className="flex flex-col gap-3">
              {(["step1", "step2", "step3"] as const).map((key, i) => (
                <li key={key} className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-tuggi-primary text-sm font-bold text-white">
                    {i + 1}
                  </span>
                  <span className="font-semibold">{t(key)}</span>
                </li>
              ))}
            </ol>
          </div>
          <div className="rounded-3xl border border-gray-200 bg-tuggi-bg p-6 lg:p-10">
            <h3 className="mb-3 text-2xl font-bold text-tuggi-dark">{t("brandTitle")}</h3>
            <p className="mb-6 leading-relaxed text-tuggi-slate">{t("brandBody")}</p>
            {hasBrand && (
              <figure>
                <Image
                  src={`/images/app/creators/${locale}/brand-sheet.webp`}
                  alt={t("brandAlt")}
                  width={780}
                  height={272}
                  sizes="(max-width: 1024px) 90vw, 520px"
                  className="h-auto w-full rounded-2xl ring-1 ring-black/5"
                />
                <figcaption className="mt-2 text-xs text-tuggi-slate">{t("brandCaption")}</figcaption>
              </figure>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export function CreatorShowcase() {
  const t = useTranslations("Creators");
  return (
    <section data-block="creators-showcase" className="bg-tuggi-bg py-16 lg:py-24">
      <div className="page-shell max-w-3xl">
        <p className="mb-3 text-xs font-bold uppercase tracking-widest text-tuggi-primary-text sm:text-sm">
          {t("Showcase.eyebrow")}
        </p>
        <h2 className={H2}>{t("Showcase.title")}</h2>
        <p className="mb-5 inline-flex rounded-full bg-white px-4 py-2 font-mono text-sm font-semibold text-tuggi-dark ring-1 ring-gray-200">
          {t("Showcase.url")}
        </p>
        <p className="mb-6 text-lg leading-relaxed text-tuggi-slate">{t("Showcase.body")}</p>
        <ul className="mb-8 flex flex-col gap-3">
          {(["point1", "point2", "point3"] as const).map((key) => (
            <li key={key} className="flex items-start gap-3 leading-relaxed text-tuggi-slate">
              <Check className="mt-1 h-4 w-4 shrink-0 text-tuggi-primary-text" aria-hidden="true" />
              {t(`Showcase.${key}`)}
            </li>
          ))}
        </ul>
        <DownloadCta placement="creators_showcase" label={t("cta")} />
      </div>
    </section>
  );
}

export function CreatorSteps() {
  const t = useTranslations("Creators.Steps");
  return (
    <section data-block="creators-steps" className="bg-white py-16 lg:py-24">
      <div className="page-shell">
        <h2 className={H2}>{t("title")}</h2>
        <ol className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {([1, 2, 3] as const).map((n) => (
            <li key={n} className="rounded-2xl border border-gray-200 p-6">
              <p className="mb-2 text-xs font-bold uppercase tracking-widest text-tuggi-primary-text">
                {n} · {t(`s${n}Where`)}
              </p>
              <h3 className="mb-2 text-xl font-bold text-tuggi-dark">{t(`s${n}Title`)}</h3>
              <p className="leading-relaxed text-tuggi-slate">{t(`s${n}Text`)}</p>
              {n === 1 && (
                <>
                  <p data-creators-howto className="mt-4 rounded-xl bg-tuggi-bg p-4 text-sm font-medium leading-relaxed text-tuggi-dark">
                    {t("s1HowTo")}
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-tuggi-slate">{t("s1Other")}</p>
                </>
              )}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function CreatorAudiences() {
  const t = useTranslations("Creators.Audiences");
  return (
    <section data-block="creators-audiences" className="bg-tuggi-bg py-16 lg:py-24">
      <div className="page-shell">
        <h2 className={H2}>{t("title")}</h2>
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {(["influencer", "guide", "driver"] as const).map((key) => (
            <div key={key} className="rounded-2xl bg-white p-6 ring-1 ring-gray-200">
              <h3 className="mb-2 text-xl font-bold text-tuggi-dark">{t(`${key}Title`)}</h3>
              <p className="leading-relaxed text-tuggi-slate">{t(`${key}Text`)}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
