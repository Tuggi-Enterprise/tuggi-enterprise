import Image from "next/image";
import {
  CalendarDays,
  ChevronRight,
  ExternalLink,
  Globe,
  Headphones,
  MapPin,
  Megaphone,
  MessageCircle,
  Phone,
  Ticket,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { RouteStoreBadge } from "@/components/blocks/RouteLinkClient";
import { TipsFilterLink, TipsMap, TipsOutLink, type TipsMapPin } from "@/components/blocks/TipsLinkClient";
import { storePlatformOf } from "@/lib/store-platform";
import {
  TIP_CATEGORIES,
  categoryCounts,
  eventCardState,
  filterTips,
  formatEventWhen,
  formatMoney,
  safeHttpsUrl,
  telUrlOf,
  tipCategoryOf,
  tipPoiPath,
  whatsappUrlOf,
  type Tip,
  type TipCategory,
  type TipOffer,
  type TipsPackage,
} from "@/lib/tips-link";

/**
 * The body of the tips page (`/t/<slug>`, card #1615, spec §8 and §12). Server
 * component: every tip, the filter and the event states arrive in the HTML.
 * The only client pieces are the store badge (attribution), the GA4 clicks and
 * the map, which is complementary and paints after.
 *
 * The page promises nothing the app cannot do yet: the store call speaks of
 * Tuggi, never of opening the package (decision 22 of #1607).
 */

const H1 = "text-3xl sm:text-4xl font-extrabold text-tuggi-dark tracking-tight leading-tight";
const BTN_BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-extrabold focus:outline-none focus-visible:ring-2 focus-visible:ring-tuggi-dark";
const BTN_PRIMARY = `${BTN_BASE} bg-tuggi-secondary text-tuggi-dark hover:bg-tuggi-secondary-hover`;
const BTN_OUTLINE = `${BTN_BASE} border-2 border-tuggi-dark bg-white text-tuggi-dark hover:bg-slate-50`;

const CATEGORY_LABEL_KEY = {
  places: "catPlaces",
  events: "catEvents",
  ads: "catAds",
  misc: "catMisc",
} as const;

const CATEGORY_TONE: Record<TipCategory, string> = {
  places: "bg-sky-100 text-sky-900",
  events: "bg-violet-100 text-violet-900",
  ads: "bg-tuggi-dark text-white",
  misc: "bg-slate-100 text-slate-800",
};

function CategoryIcon({ category, size = 14 }: { category: TipCategory; size?: number }) {
  const Icon = { places: MapPin, events: CalendarDays, ads: Megaphone, misc: Globe }[category];
  return <Icon aria-hidden size={size} />;
}

const SEAL_KEY = {
  affiliate: "sealAffiliate",
  paid: "sealPaid",
  own: "sealOwn",
  place: "sealPlace",
  tuggi: "sealTuggi",
} as const;

export type T = Awaited<ReturnType<typeof getTranslations>>;

function Offer({ offer, t, locale }: { offer: TipOffer; t: T; locale: string }) {
  const redeem = offer.redeem;
  const url = redeem.kind === "link" ? safeHttpsUrl(redeem.url) : null;
  const wa = redeem.kind === "whatsapp" ? whatsappUrlOf(redeem.phone, redeem.message) : null;
  const tel = redeem.kind === "call" ? telUrlOf(redeem.phone) : null;
  const until = offer.validUntil
    ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "2-digit" }).format(new Date(offer.validUntil))
    : null;
  return (
    <div data-testid="tips-offer" className="mt-4 rounded-2xl border-2 border-tuggi-dark bg-white p-4">
      <h4 className="text-base font-extrabold text-tuggi-dark">{offer.name}</h4>
      <p className="mt-1 text-[15px] text-tuggi-slate">{offer.benefit}</p>
      {offer.instruction ? <p className="mt-2 text-[15px] text-tuggi-dark">{offer.instruction}</p> : null}
      {until ? <p className="mt-2 text-sm text-tuggi-slate">{t("validUntil", { date: until })}</p> : null}
      {offer.code ? (
        <div data-testid="tips-offer-code" className="mt-3 rounded-xl bg-slate-100 px-3 py-2">
          <p className="text-xs font-bold text-tuggi-slate">{t("codeLabel")}</p>
          <p className="select-all font-mono text-lg font-extrabold tracking-wider text-tuggi-dark">{offer.code}</p>
          <p className="text-sm text-tuggi-slate">{t("codeHint")}</p>
        </div>
      ) : null}
      {url ? (
        <TipsOutLink
          href={url}
          event="tips_offer_click"
          form="link"
          rel="sponsored nofollow noopener"
          testId="tips-offer-link"
          className={`${BTN_PRIMARY} mt-3`}
        >
          <ExternalLink aria-hidden size={16} />
          {t("ctaLink")}
          <span className="sr-only"> ({t("newWindow")})</span>
        </TipsOutLink>
      ) : null}
      {wa ? (
        <TipsOutLink
          href={wa}
          event="tips_offer_click"
          form="whatsapp"
          rel="sponsored nofollow noopener"
          testId="tips-offer-whatsapp"
          className={`${BTN_PRIMARY} mt-3`}
        >
          <MessageCircle aria-hidden size={16} />
          {t("ctaWhatsapp")}
          <span className="sr-only"> ({t("newWindow")})</span>
        </TipsOutLink>
      ) : null}
      {tel ? (
        <TipsOutLink
          href={tel}
          event="tips_offer_click"
          form="call"
          rel="sponsored nofollow noopener"
          testId="tips-offer-call"
          newWindow={false}
          className={`${BTN_PRIMARY} mt-3`}
        >
          <Phone aria-hidden size={16} />
          {t("ctaCall")}
        </TipsOutLink>
      ) : null}
    </div>
  );
}

function EventBlock({ tip, t, locale, now }: { tip: Tip; t: T; locale: string; now: Date }) {
  if (tip.anchor.kind !== "event") return null;
  const event = tip.anchor;
  const state = eventCardState(tip, now);
  const when = formatEventWhen(event, locale);
  const dateLine = state.ended
    ? t("eventEnded")
    : when.sameDay
      ? t("eventSameDay", { date: when.date, from: when.from, to: when.to })
      : t("eventRange", { start: when.start, end: when.end });
  const price =
    event.pricing.kind === "free"
      ? { label: t("eventFree"), free: true }
      : event.pricing.kind === "unknown"
        ? null
        : event.pricing.kind === "single"
        ? { label: t("eventPrice", { price: formatMoney(event.pricing.amount, event.pricing.currency, locale) }), free: false }
        : {
            label: t("eventPriceRange", {
              min: formatMoney(event.pricing.min, event.pricing.currency, locale),
              max: formatMoney(event.pricing.max, event.pricing.currency, locale),
            }),
            free: false,
          };
  return (
    <div data-testid={state.ended ? "tips-event-ended" : "tips-event"} className="mt-1 flex flex-col gap-1.5">
      <p className="flex items-center gap-2 text-[15px] font-bold text-tuggi-dark">
        <CalendarDays aria-hidden size={16} className="shrink-0 text-tuggi-primary-text" />
        {dateLine}
      </p>
      {event.venue ? (
        <p className="flex items-center gap-2 text-[15px] text-tuggi-slate">
          <MapPin aria-hidden size={16} className="shrink-0 text-tuggi-primary-text" />
          {t("eventAt", { place: event.venue })}
        </p>
      ) : null}
      {!state.ended && price ? (
        <p
          className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${
            price.free ? "bg-emerald-100 text-emerald-900" : "bg-slate-100 text-tuggi-dark"
          }`}
        >
          <Ticket aria-hidden size={14} />
          {price.label}
        </p>
      ) : null}
    </div>
  );
}

export function TipItem({ tip, t, locale, now, creator }: { tip: Tip; t: T; locale: string; now: Date; creator: string }) {
  const category = tipCategoryOf(tip);
  const state = eventCardState(tip, now);
  const poiPath = tipPoiPath(tip);
  const anchor = tip.anchor;
  const title =
    anchor.kind === "place" || anchor.kind === "event" ? anchor.name : anchor.title;
  const label = tip.offer ? t(SEAL_KEY[tip.offer.seal]) : t(CATEGORY_LABEL_KEY[category]);
  const hasTickets = Boolean(state.ticketUrl || state.whatsappUrl);

  return (
    <li>
      <article
        data-testid="tips-item"
        data-category={category}
        className="flex gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
      >
        <div
          className={`relative h-[72px] w-[72px] shrink-0 overflow-hidden rounded-xl bg-slate-100 sm:h-24 sm:w-24 ${
            state.ended ? "grayscale" : ""
          }`}
        >
          {tip.photoUrl ? (
            <Image src={tip.photoUrl} alt="" fill unoptimized sizes="96px" className="object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-tuggi-slate">
              <CategoryIcon category={category} size={28} />
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p
            data-testid="tips-label"
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-extrabold ${CATEGORY_TONE[tip.offer ? "ads" : category]}`}
            {...(tip.offer ? { "aria-label": `${t("sealLabel")}: ${label}` } : {})}
          >
            <CategoryIcon category={tip.offer ? "ads" : category} size={12} />
            {label}
          </p>
          {tip.offer?.authorTie && creator ? (
            <p
              data-testid="tips-label-tie"
              className={`ml-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-extrabold ${CATEGORY_TONE.ads}`}
            >
              <Megaphone aria-hidden size={12} />
              {`${t("sealPaid")} · @${creator}`}
            </p>
          ) : null}
          <h3 className="mt-1.5 break-words text-lg font-extrabold text-tuggi-dark">{title}</h3>

          {anchor.kind === "event" ? <EventBlock tip={tip} t={t} locale={locale} now={now} /> : null}
          {anchor.kind === "place" && (anchor.area || anchor.hasStory) ? (
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm text-tuggi-slate">
              {anchor.area ? <span>{anchor.area}</span> : null}
              {anchor.hasStory ? (
                <span className="inline-flex items-center gap-1">
                  <Headphones aria-hidden size={14} className="text-tuggi-primary-text" />
                  {t("withStory")}
                </span>
              ) : null}
            </p>
          ) : null}
          {anchor.kind === "city" ? <p className="mt-0.5 text-sm text-tuggi-slate">{t("cityTag")}</p> : null}

          <p className="mt-2 whitespace-pre-line break-words text-[15px] leading-relaxed text-tuggi-slate">{tip.text}</p>

          {hasTickets ? (
            <div className="mt-3">
              <div className="flex flex-wrap gap-2">
                {state.ticketUrl ? (
                  <TipsOutLink
                    href={state.ticketUrl}
                    event="tips_ticket_click"
                    form="link"
                    rel="nofollow ugc noopener"
                    testId="tips-ticket-link"
                    className={BTN_PRIMARY}
                  >
                    <ExternalLink aria-hidden size={16} />
                    {t("ticketLink")}
                    <span className="sr-only"> ({t("newWindow")})</span>
                  </TipsOutLink>
                ) : null}
                {state.whatsappUrl ? (
                  <TipsOutLink
                    href={state.whatsappUrl}
                    event="tips_ticket_click"
                    form="whatsapp"
                    rel="noopener"
                    testId="tips-ticket-whatsapp"
                    className={state.ticketUrl ? BTN_OUTLINE : BTN_PRIMARY}
                  >
                    <MessageCircle aria-hidden size={16} />
                    {t("ticketWhatsapp")}
                    <span className="sr-only"> ({t("newWindow")})</span>
                  </TipsOutLink>
                ) : null}
              </div>
              <p data-testid="tips-ticket-note" className="mt-2 text-xs text-tuggi-slate">
                {t("ticketNote")}
              </p>
            </div>
          ) : null}

          {poiPath ? (
            <a
              href={poiPath}
              data-testid="tips-poi-link"
              className="mt-3 inline-flex min-h-11 items-center gap-0.5 text-sm font-bold text-tuggi-primary-text hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-tuggi-dark rounded"
            >
              {t("viewOnTuggi")}
              <ChevronRight aria-hidden size={16} />
            </a>
          ) : null}

          {tip.offer ? <Offer offer={tip.offer} t={t} locale={locale} /> : null}
        </div>
      </article>
    </li>
  );
}

export async function TipsLinkView({
  pkg,
  category,
  userAgent,
  locale,
  now,
}: {
  pkg: TipsPackage;
  /** The `?c=` chip, already parsed; null is "all". */
  category: TipCategory | null;
  userAgent: string | null;
  locale: string;
  now: Date;
}) {
  const t = await getTranslations({ locale, namespace: "TipsLink" });
  const platform = storePlatformOf(userAgent);
  const counts = categoryCounts(pkg.tips);
  const shown = filterTips(pkg.tips, category);
  const facts = [[pkg.region, pkg.country].filter(Boolean).join(", "), t("count", { count: pkg.tips.length })].filter(Boolean);
  const creator = pkg.creator.handle;
  const pins: TipsMapPin[] = pkg.tips.flatMap((tip) =>
    tip.position ? [{ lat: tip.position.lat, lng: tip.position.lng, category: tipCategoryOf(tip) }] : []
  );
  const withoutPin = pkg.tips.length - pins.length;
  const hasOffers = pkg.tips.some((tip) => tip.offer);
  const chip = (active: boolean) =>
    `inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border-2 px-4 text-sm font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-tuggi-dark ${
      active ? "border-tuggi-dark bg-tuggi-dark text-white" : "border-slate-400 bg-white text-tuggi-dark hover:bg-slate-50"
    }`;

  return (
    <div className="px-5 pb-16 pt-8 lg:px-8 lg:pt-12">
      <div className="mx-auto max-w-3xl lg:max-w-6xl">
        <div className="lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start lg:gap-x-12">
          <section data-testid="tips-hero" aria-labelledby="tips-title" className="flex flex-col gap-3">
            <p className="text-sm font-bold text-tuggi-slate">{t("eyebrow")}</p>
            <h1 id="tips-title" className={`${H1} lg:text-5xl break-words`}>
              {pkg.name}
            </h1>
            <p data-testid="tips-author" className="flex items-center gap-2 text-sm font-semibold text-tuggi-slate">
              {pkg.creator.photoPath ? (
                <Image
                  src={pkg.creator.photoPath}
                  alt={t("photoAlt", { creator })}
                  width={28}
                  height={28}
                  unoptimized
                  className="h-7 w-7 rounded-full object-cover"
                />
              ) : null}
              <span className="break-all text-tuggi-dark">{t("by", { creator })}</span>
            </p>
            <p data-testid="tips-facts" className="text-[15px] text-tuggi-slate">
              {facts.join(" · ")}
            </p>
            <p className="text-lg leading-relaxed text-tuggi-slate">{t("lead", { creator })}</p>

            <div id="tips-stores" data-testid="tips-stores" className="mt-3 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-tuggi-bg p-5">
              <h2 className="text-base font-bold text-tuggi-dark">{t("storeHeading")}</h2>
              <RouteStoreBadge
                platform={platform}
                partnerId={pkg.creator.partnerId ?? undefined}
                placement="tips_link"
                namespace="TipsLink"
              />
            </div>
          </section>

          {pins.length > 0 ? (
            <div className="mt-8 lg:mt-0">
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-3xl border border-slate-300 bg-slate-100">
                <TipsMap pins={pins} label={t("mapAlt")} />
                {withoutPin > 0 ? (
                  <p
                    data-testid="tips-map-note"
                    className="absolute bottom-3 left-3 z-[500] inline-flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm font-semibold text-tuggi-dark shadow"
                  >
                    <Globe aria-hidden size={16} />
                    {t("mapNote", { count: withoutPin })}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        <section aria-labelledby="tips-list-title" className="mt-10">
          <h2 id="tips-list-title" className="sr-only">
            {t("count", { count: pkg.tips.length })}
          </h2>
          <nav aria-label={t("filterLabel")} className="-mx-5 overflow-x-auto px-5 pb-1 lg:mx-0 lg:px-0">
            <div className="flex gap-2">
              <TipsFilterLink href="?" category="all" current={category === null} className={chip(category === null)}>
                {t("filterAll")}
                <span className="rounded-full bg-white/20 px-2 text-xs tabular-nums">{pkg.tips.length}</span>
              </TipsFilterLink>
              {TIP_CATEGORIES.filter((c) => counts[c] > 0).map((c) => (
                <TipsFilterLink
                  key={c}
                  href={`?c=${c}`}
                  category={c}
                  current={category === c}
                  className={chip(category === c)}
                >
                  {t(CATEGORY_LABEL_KEY[c])}
                  <span className="rounded-full bg-slate-100 px-2 text-xs tabular-nums text-tuggi-dark">{counts[c]}</span>
                </TipsFilterLink>
              ))}
            </div>
          </nav>
          {category ? (
            <p data-testid="tips-filter-result" className="mt-3 text-sm text-tuggi-slate">
              {shown.length > 0 ? t("filterResult", { count: shown.length }) : t("filterNone")}{" "}
              <a href="?" className="font-bold text-tuggi-primary-text underline">
                {t("filterAll")}
              </a>
            </p>
          ) : null}

          <ul data-testid="tips-list" className="mt-4 flex flex-col gap-4">
            {shown.map((tip) => (
              <TipItem key={tip.id} tip={tip} t={t} locale={locale} now={now} creator={creator} />
            ))}
          </ul>
        </section>

        <section className="mt-10 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-tuggi-bg p-5 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-extrabold text-tuggi-dark">{t("storeHeading")}</h2>
          <a href="#tips-stores" className={BTN_OUTLINE}>
            {t("getApp")}
          </a>
        </section>

        {hasOffers ? (
          <p data-testid="tips-offers-note" className="mt-6 text-sm text-tuggi-slate">
            {t("hasOffers")}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** The single 404 answer of BR-ROTA-014 item 8.a: no name, author, tip or photo, whatever the state was. */
export async function TipsUnavailableView({ userAgent, locale }: { userAgent: string | null; locale: string }) {
  const t = await getTranslations({ locale, namespace: "TipsLink" });
  return (
    <div className="px-5 pb-16 pt-10">
      <div className="mx-auto flex max-w-md flex-col items-center gap-3 text-center">
        <section data-testid="tips-unavailable" aria-labelledby="tips-title" className="flex flex-col items-center gap-3">
          <h1 id="tips-title" className={H1}>
            {t("notFoundTitle")}
          </h1>
          <p className="text-lg leading-relaxed text-tuggi-slate">{t("notFoundLead")}</p>
        </section>
        <section className="mt-6 flex flex-col items-center gap-3">
          <h2 className="text-base font-bold text-tuggi-dark">{t("getApp")}</h2>
          <RouteStoreBadge platform={storePlatformOf(userAgent)} placement="tips_link" namespace="TipsLink" />
        </section>
      </div>
    </div>
  );
}
