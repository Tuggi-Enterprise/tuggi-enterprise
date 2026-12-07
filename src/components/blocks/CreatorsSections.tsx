import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowRight,
  Check,
  CircleCheck,
  ClipboardList,
  Clock,
  FileText,
  Link2,
  Monitor,
  Play,
  Sparkles,
} from "lucide-react";
import { DownloadCta } from "./DownloadCta";
import { FaqBeside } from "./FaqBeside";
import { FaqSection } from "./FaqSection";
import { PhoneFrame } from "./PhoneFrame";
import { CREATORS_FAQ_COUNT } from "@/lib/creators-page";

/**
 * The sections of the creators page (#1477, spec-site-home-e-criadores-2026-12
 * §5), in the page's order. Server components: every word is in the HTML.
 *
 * The route import is live in the Portal (BR-ROTA-006 2.h), so the page says
 * what BR-B2B-075 item 6 allows: paste your own link or text and the draft of
 * the route shows up on the map within minutes, to review and send for
 * approval. Never published, never someone else's post, never in the app.
 * The captures of the app's route list and of a partner's brand exist only in
 * Portuguese; the other languages show the narrating guide and no brand crop
 * (spec §3).
 */

/** The languages that have the capture of a partner's route in the app's list, and of the brand sheet. */
const CREATOR_CAPTURE_LOCALES = new Set(["pt"]);

const H2 = "mb-4 text-3xl font-extrabold tracking-tight text-tuggi-dark sm:text-4xl";

export function CreatorsHero() {
  const t = useTranslations("Creators");
  return (
    <section data-block="creators-hero" className="overflow-hidden bg-tuggi-bg pb-14 pt-8 lg:pb-24 lg:pt-16">
      <div className="page-shell grid grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-14">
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
        <PostToRoute />
      </div>
    </section>
  );
}

/** The five stops of the drawn route, in the 300 x 150 box of its map. */
const DRAWN_STOPS = [
  [38, 118],
  [92, 84],
  [150, 96],
  [204, 58],
  [262, 78],
] as const;

/**
 * The import, drawn (spec §5, row 1): one of the creator's posts becomes,
 * within minutes, a draft route on the map. HTML and SVG with the words in
 * i18n, hidden from screen readers, which read one sentence instead. The route
 * card has no distance (BR-B2B-075 item 4) and no "with story" seal: the
 * draft is not narrated yet.
 */
function PostToRoute() {
  const t = useTranslations("Creators.Hero");
  const stops = ["stop1", "stop2", "stop3"] as const;
  return (
    <figure data-creators-illustration className="relative lg:h-[560px]">
      <figcaption className="sr-only">{t("illustrationA11y")}</figcaption>
      <div aria-hidden="true">
        <div className="absolute left-1/2 top-1/2 hidden h-[500px] w-[500px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white lg:block" />
        <div className="relative w-[66%] max-w-[264px] -rotate-2 lg:absolute lg:left-0 lg:top-2 lg:w-[248px] lg:-rotate-3">
          <div className="rounded-2xl border border-gray-200 bg-white p-3.5 shadow-[0_20px_45px_-12px_rgba(11,18,32,0.3)]">
            <div className="mb-3 flex items-center gap-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-amber-400 to-orange-600 text-sm font-bold text-white">
                {t("postHandle").charAt(1).toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight text-tuggi-dark">{t("postHandle")}</p>
                <p className="text-xs text-tuggi-slate">{t("postSource")}</p>
              </div>
            </div>
            <div className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-emerald-300 via-teal-500 to-sky-700">
              <span className="absolute left-3 top-3 rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-bold text-white">
                {t("postTitle")}
              </span>
              <span className="grid h-11 w-11 place-items-center rounded-full bg-white/90 text-tuggi-dark">
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              </span>
            </div>
            <p className="mt-3 text-sm leading-snug text-tuggi-dark">{t("postCaption")}</p>
            <p className="mt-3 flex items-center gap-2 rounded-lg border border-gray-200 bg-tuggi-bg px-3 py-2 text-xs font-semibold text-tuggi-slate">
              <Link2 className="h-3.5 w-3.5 shrink-0 text-tuggi-primary-text" />
              <span className="truncate">{t("postLink")}</span>
            </p>
          </div>
        </div>
        <p className="absolute right-2 top-[120px] z-10 inline-flex items-center gap-1.5 rounded-full bg-tuggi-dark px-3.5 py-2 text-sm font-bold text-white shadow-lg lg:left-[236px] lg:right-auto lg:top-[150px]">
          <Sparkles className="h-4 w-4 text-tuggi-secondary" />
          {t("badge")}
        </p>
        <div className="relative z-[5] ml-auto mt-4 w-[88%] max-w-[320px] lg:absolute lg:bottom-0 lg:right-0 lg:mt-0 lg:w-[300px]">
          <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-[0_24px_50px_-12px_rgba(11,18,32,0.35)]">
            <svg viewBox="0 0 300 150" className="block h-auto w-full" focusable="false">
              <rect width="300" height="150" fill="#edf0f2" />
              <path d="M196 -10 Q250 40 320 30 L320 -10 Z" fill="#d7ead2" />
              <path d="M-10 150 Q60 128 130 150 Z" fill="#cfe6f3" />
              <g stroke="#fff" strokeWidth="7" strokeLinecap="round" fill="none">
                <path d="M-10 62 L310 96" />
                <path d="M-10 132 L310 44" />
                <path d="M70 -10 L112 160" />
                <path d="M178 -10 L228 160" />
              </g>
              <path
                d={`M${DRAWN_STOPS.map(([x, y]) => `${x} ${y}`).join(" L")}`}
                fill="none"
                stroke="var(--color-tuggi-primary)"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {DRAWN_STOPS.map(([x, y], i) => (
                <g key={i}>
                  <circle cx={x} cy={y} r="11.5" fill="var(--color-tuggi-primary)" stroke="#fff" strokeWidth="3" />
                  <text x={x} y={y + 4} textAnchor="middle" fontSize="11.5" fontWeight="800" fill="#fff">
                    {i + 1}
                  </text>
                </g>
              ))}
            </svg>
            <div className="p-4">
              <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">
                <CircleCheck className="h-3.5 w-3.5" />
                {t("routeStatus")}
              </p>
              <p className="text-lg font-extrabold leading-snug text-tuggi-dark">{t("routeTitle")}</p>
              <p className="text-sm text-tuggi-slate">{t("routeMeta")}</p>
              <ol className="mt-3 flex flex-col gap-2 border-t border-gray-100 pt-3">
                {stops.map((key, i) => (
                  <li key={key} className="flex items-center gap-2.5 text-sm">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-tuggi-primary text-xs font-bold text-white">
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-tuggi-dark">{t(key)}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </div>
    </figure>
  );
}

const DOOR_CARD = "relative flex flex-col rounded-3xl bg-white p-6 lg:p-7";
const DOOR_ICON = "mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-tuggi-bg text-tuggi-primary-text";
const DOOR_TITLE = "mb-2 text-xl font-extrabold text-tuggi-dark";
const DOOR_TEXT = "mb-5 leading-relaxed text-tuggi-slate";
const DOOR_SAMPLE = "rounded-xl border border-gray-200 bg-tuggi-bg px-3.5 py-3 text-sm text-tuggi-slate";

/**
 * The three ways in (spec §5, row 2), all three the import of BR-B2B-075 item
 * 6: the link (the fastest), the text, and a PDF or a TXT or MD list. The band
 * under them keeps "within minutes" next to the import and says the review
 * happens on a computer.
 */
export function CreatorDoors() {
  const t = useTranslations("Creators.Doors");
  const cta = useTranslations("Creators");
  return (
    <section data-block="creators-doors" className="border-t border-gray-100 bg-white py-16 lg:py-24">
      <div className="page-shell">
        <div className="mb-10 max-w-2xl lg:mb-12">
          <h2 className={H2}>{t("title")}</h2>
          <p className="text-lg text-tuggi-slate">{t("lead")}</p>
        </div>
        <ul className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <li data-creators-door="link" className={`${DOOR_CARD} border-2 border-tuggi-primary shadow-lg`}>
            <span className="absolute -top-3 left-6 rounded-full bg-tuggi-dark px-3 py-1 text-xs font-bold text-white">
              {t("linkBadge")}
            </span>
            <span className={DOOR_ICON} aria-hidden="true">
              <Link2 className="h-7 w-7" />
            </span>
            <h3 className={DOOR_TITLE}>{t("linkTitle")}</h3>
            <p className={DOOR_TEXT}>{t("linkText")}</p>
            <p aria-hidden="true" className={`${DOOR_SAMPLE} mt-auto flex items-center gap-2 font-semibold`}>
              <Link2 className="h-4 w-4 shrink-0 text-tuggi-primary-text" />
              <span className="truncate">{t("linkSample")}</span>
            </p>
          </li>
          <li data-creators-door="text" className={`${DOOR_CARD} border border-gray-200`}>
            <span className={DOOR_ICON} aria-hidden="true">
              <ClipboardList className="h-7 w-7" />
            </span>
            <h3 className={DOOR_TITLE}>{t("textTitle")}</h3>
            <p className={DOOR_TEXT}>{t("textText")}</p>
            <p aria-hidden="true" className={`${DOOR_SAMPLE} mt-auto leading-relaxed`}>
              {t("textSample1")}
              <br />
              {t("textSample2")}
              <br />
              {t("textSample3")}
            </p>
          </li>
          <li data-creators-door="file" className={`${DOOR_CARD} border border-gray-200`}>
            <span className={DOOR_ICON} aria-hidden="true">
              <FileText className="h-7 w-7" />
            </span>
            <h3 className={DOOR_TITLE}>{t("fileTitle")}</h3>
            <p className={DOOR_TEXT}>{t("fileText")}</p>
            <ul aria-hidden="true" className="mt-auto flex flex-col gap-2">
              {(["fileSample1", "fileSample2"] as const).map((key) => (
                <li key={key} className={`${DOOR_SAMPLE} flex items-center gap-2 font-semibold`}>
                  <FileText className="h-4 w-4 shrink-0 text-tuggi-primary-text" />
                  <span className="truncate">{t(key)}</span>
                </li>
              ))}
            </ul>
          </li>
        </ul>
        <div className="mt-10 flex flex-col gap-6 rounded-3xl bg-tuggi-bg p-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <ul className="flex flex-col gap-3 text-tuggi-dark">
            <li className="flex items-start gap-3">
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-tuggi-primary-text" aria-hidden="true" />
              <span>{t("minutes")}</span>
            </li>
            <li className="flex items-start gap-3">
              <Monitor className="mt-0.5 h-5 w-5 shrink-0 text-tuggi-primary-text" aria-hidden="true" />
              <span>{t("computer")}</span>
            </li>
          </ul>
          <div className="shrink-0">
            <DownloadCta placement="creators_doors" label={cta("cta")} />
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

/**
 * "Made for people who already recommend places" beside the creators' FAQ,
 * the home's row (`FaqBeside`): at 1440 px the three audiences stacked on the
 * left and the questions on the right, aligned by the top; at 390 px the
 * audiences first. The heading carries the FAQ heading's margin, so the first
 * card and the first question start on the same line.
 */
export function CreatorAudiencesAndFaq() {
  const t = useTranslations("Creators.Audiences");
  return (
    <FaqBeside block="creators-audiences-faq" faq={<FaqSection namespace="Creators.FAQ" count={CREATORS_FAQ_COUNT} embedded />}>
      <div data-block="creators-audiences" className="min-w-0">
        <h2 className="mb-8 text-3xl font-extrabold tracking-tight text-tuggi-dark sm:text-4xl">{t("title")}</h2>
        <div className="flex flex-col gap-4">
          {(["influencer", "guide", "driver"] as const).map((key) => (
            <div key={key} className="rounded-2xl bg-white p-6 ring-1 ring-gray-200">
              <h3 className="mb-2 text-xl font-bold text-tuggi-dark">{t(`${key}Title`)}</h3>
              <p className="leading-relaxed text-tuggi-slate">{t(`${key}Text`)}</p>
            </div>
          ))}
        </div>
      </div>
    </FaqBeside>
  );
}
