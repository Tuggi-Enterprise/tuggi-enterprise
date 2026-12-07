import { getTranslations } from "next-intl/server";
import { Download, Headphones, Map as MapIcon, MapPin } from "lucide-react";
import { AppPreviewQr } from "@/components/blocks/AppPreview";
import { Link } from "@/i18n/routing";
import { RouteMap } from "@/components/blocks/RouteMap";
import { RouteStopAudio } from "@/components/blocks/RouteStopAudio";
import { PartnerEventLink } from "@/components/partner-page/ClientPartnerParts";
import { PageReport } from "@/components/partner-page/PageReport";
import { PartnerSocialLinks } from "@/components/partner-page/PartnerSocialLinks";
import { PartnerStoreCta } from "@/components/partner-page/PartnerStoreCta";
import { PARTNER_DOWNLOAD_ID, PartnerIdentity, PartnerLogoPlate, PartnerPageFrame } from "@/components/partner-page/PartnerPageFrame";
import { lookupPartnerBrand } from "@/lib/partner";
import { SITE_URL } from "@/lib/app-meta";
import { creatorPhotoSrc, creatorTitleOf, pickLang, type AccountPage, type FeaturedRoute, type PublicRoute } from "@/lib/public-page";
import { AUDIO_LANG_LABELS, getAllRoutes, routeSlug, type RouteSnapshot } from "@/lib/routes";
import { formatDistance, formatDuration } from "@/lib/tourFormat";

/** Id the "see the itineraries" link aims at. */
const ROUTES_ID = "routes";

/** A stop's map, drawn only from the path: the resolver sends no stop positions. */
const NO_STOPS: never[] = [];

interface CreatorPageViewProps {
  page: AccountPage;
  locale: string;
  /** Database language of the request (`pt-br`, `en-us`…), for the featured route and its stop. */
  dbLang: string;
}

/** "EN", "PT-BR"… for a database language; the label set of the route player. */
function audioLabel(lang: string): string {
  const short = lang === "en-us" || lang === "es-es" || lang === "it-it" ? lang.slice(0, 2) : lang;
  return AUDIO_LANG_LABELS[short] ?? lang.toUpperCase();
}

/**
 * The page of a partner built from an account, as the mockup w01 draws it
 * (`docs/design/mockup-central-do-criador-2026-11/w01-pagina-criador-*.png`):
 * the creator's (BR-B2B-067 item 2.b) and, with only the blocks it has, the
 * minimal page of the influencer, the driver and the guide (item 2.d,
 * DS-COMPONENTE-110: not a page apart, the same page with fewer blocks).
 *
 * Every block is drawn from what the resolver sent and nothing else, and a
 * block without content does not appear, not even empty; a number without a
 * base is left out, never shown as zero (DS-COMPONENTE-110). Everything that
 * decides is in the server HTML: name, bio, numbers and itineraries.
 *
 * Nothing here shows a commission, a measure of the panels or a registration
 * detail (BR-B2B-067, edge cases), and nothing promises the visitor an hour or
 * a discount (item 3). The one figure is the aggregated social proof, which
 * the database sends only from its floor up.
 */
export async function CreatorPageView({ page, locale, dbLang }: CreatorPageViewProps) {
  const t = await getTranslations({ locale, namespace: "PartnerPage" });
  const number = new Intl.NumberFormat(locale);
  // BR-B2B-067 item 2.b, DS-COMPONENTE-133: the authorized name above the @, or the @ alone.
  const name = creatorTitleOf(page);
  const initial = (Array.from(page.publishedName ?? page.name)[0] ?? "@").toLocaleUpperCase(locale);
  // Item 2.d: the minimal page has no seal, bio, itineraries, POIs, numbers or report.
  const creator = page.kind === "creator" ? page : null;
  const hasRoutes = Boolean(creator?.routes.length);
  // Item 6: a minimal page whose contract ended keeps the page and credits nobody.
  const partnerId = page.kind === "creator" || page.attributes ? page.clientId : undefined;
  // The moderated photo by the public @, never a storage address; null draws the initial.
  const photoUrl = creatorPhotoSrc(page);
  // BR-B2B-070 items 2 and 4 (#1303): the creator is a partner, and with an
  // approved logo the band is the brand, as a place's: the logo plate in the
  // photo's place and the colour pair the server sent (DS-MARCA-002).
  const brand = await lookupPartnerBrand(page.name);

  const stats = [
    creator && hasRoutes && { value: creator.routes.length, label: t("statRoutes", { count: creator.routes.length }), id: "routes" },
    creator && creator.discoveredPois.length > 0 && {
      value: creator.discoveredPois.length,
      label: t("statDiscovered", { count: creator.discoveredPois.length }),
      id: "discovered",
    },
    creator && creator.listenersTotal !== null && {
      value: creator.listenersTotal,
      label: t("statListeners", { count: creator.listenersTotal }),
      id: "listeners",
    },
  ].filter((s): s is { value: number; label: string; id: string } => Boolean(s));

  const identity = (
    <PartnerIdentity
      media={
        brand ? (
          <PartnerLogoPlate logoUrl={brand.logoUrl} alt={t("brandLockup", { partner: name })} />
        ) : photoUrl ? (
          // A route of this site that reads a private bucket per request:
          // next/image would keep its own copy past the removal of the photo.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrl}
            alt={name}
            width={112}
            height={112}
            data-testid="creator-photo"
            className="h-16 w-16 lg:h-28 lg:w-28 rounded-full object-cover ring-4 ring-white shadow-md"
          />
        ) : (
          <span
            aria-hidden="true"
            data-testid="creator-initial"
            className="flex h-16 w-16 lg:h-28 lg:w-28 items-center justify-center rounded-full bg-gradient-to-br from-amber-500 to-amber-800 text-3xl lg:text-5xl font-bold text-white ring-4 ring-white shadow-md"
          >
            {initial}
          </span>
        )
      }
      name={name}
      verifiedLabel={creator?.verified ? t("verifiedA11y") : undefined}
      subline={page.publishedName ? `@${page.name}` : undefined}
      color={brand?.color}
    />
  );

  const hero = (
    <>
      {creator?.bio && (
        <p data-testid="creator-bio" className="max-w-xl whitespace-pre-line text-lg leading-relaxed text-tuggi-dark">
          {creator.bio}
        </p>
      )}

      {/* BR-B2B-061 item 6.d: between the bio and the numbers; without a bio, under the name. */}
      <PartnerSocialLinks locale={locale} partnerId={partnerId} social={page.social} className="mt-4" />

      {stats.length > 0 && (
        <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-4">
          {stats.map((s) => (
            <div key={s.id} data-testid={`creator-stat-${s.id}`} className="flex flex-col-reverse">
              <dt className="text-sm text-tuggi-slate">{s.label}</dt>
              <dd className="text-3xl font-extrabold">{number.format(s.value)}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="mt-8">
        <PartnerStoreCta
          partnerId={partnerId}
          label={hasRoutes ? t("ctaCreator") : t("download")}
          desktopHref={`#${PARTNER_DOWNLOAD_ID}`}
          placement="partner_page"
          secondary={hasRoutes ? { href: `#${ROUTES_ID}`, label: t("seeRoutes") } : undefined}
        />
      </div>
      {/* A computer reads the QR under the badges; no phone points the camera at its own screen (spec #1254 §2). */}
      <div id={PARTNER_DOWNLOAD_ID} className="mt-6 hidden w-fit rounded-3xl bg-white p-6 ring-1 ring-slate-200 lg:block">
        <AppPreviewQr url={`${SITE_URL}/@${page.name}`} />
      </div>
    </>
  );

  return (
    <PartnerPageFrame
      locale={locale}
      kind={page.kind}
      path={`/@${page.name}`}
      partnerId={partnerId}
      identity={identity}
      hero={hero}
      facts={{
        items: [
          // "Come back and tap an itinerary" only where there are itineraries to tap.
          { icon: Download, title: t("step1Title"), text: hasRoutes ? t("step1TextCreator") : t("step1Text") },
          { icon: MapIcon, title: t("step2Title"), text: t("step2Text") },
          { icon: Headphones, title: t("step3Title"), text: t("step3Text") },
        ],
      }}
      footerAction={
        // BR-USUARIO-051 item 5: by the name the page showed; the bio is offered only when there is one.
        // Not on the minimal page: the database takes a report of a creator's page only, and a form that
        // answers "received" without recording anything is worse than none (contract identidade-publica.md).
        creator && (
        <PageReport
          action={`/@${encodeURIComponent(page.name)}/report`}
          labels={{
            trigger: t("report"),
            title: t("reportTitle"),
            options: {
              display_name: t("reportOptionName"),
              nickname: t("reportOptionNickname"),
              ...(creator.bio ? { bio: t("reportOptionBio") } : {}),
            },
            send: t("reportSend"),
            received: t("reportReceived"),
            failed: t("reportFailed"),
            close: t("reportClose"),
          }}
        />
        )
      }
      aside={
        creator?.featuredRoute && (
          <FeaturedRouteCard route={creator.featuredRoute} locale={locale} dbLang={dbLang} label={t("featuredRoute")} />
        )
      }
    >
      {hasRoutes && (
        <section id={ROUTES_ID} aria-labelledby="creator-routes-title" className="mx-auto max-w-6xl px-5 py-12 lg:py-16">
          <h2 id="creator-routes-title" className="text-2xl sm:text-3xl font-extrabold">
            {t("routesTitle")}
          </h2>
          <p className="mt-2 text-base text-tuggi-slate">{t("routesSub")}</p>
          <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {creator?.routes.map((route) => (
              <li key={route.id}>
                <RouteCard route={route} partnerId={page.clientId} locale={locale} openLabel={t("openInApp")} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {creator && creator.discoveredPois.length > 0 && (
        <section aria-labelledby="creator-discovered-title" className="mx-auto max-w-6xl px-5 pb-12 lg:pb-16">
          <h2 id="creator-discovered-title" className="text-2xl sm:text-3xl font-extrabold">
            {t("discoveredTitle")}
          </h2>
          <p className="mt-2 text-base text-tuggi-slate">{t("discoveredSub")}</p>
          <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {creator.discoveredPois.map((poi) => (
              <li key={poi.id} className="rounded-2xl bg-tuggi-bg p-5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-tuggi-primary/10">
                  <MapPin aria-hidden="true" className="h-4 w-4 text-tuggi-primary-text" />
                </span>
                <p className="mt-3 text-lg font-bold leading-snug">{poi.name}</p>
                <p className="mt-2 text-sm text-tuggi-slate">{t("discoveredBy", { name })}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </PartnerPageFrame>
  );
}

/** The published snapshot of an itinerary, when the site has one: what a card can say beyond the name. */
const snapshotOf = (routeId: string): RouteSnapshot | undefined => getAllRoutes().find((r) => r.id === routeId);

/**
 * One itinerary of the grid. The resolver sends only the name; distance, stops,
 * duration and the description come from the route snapshot of the site, when
 * the itinerary is published there, and are left out when it is not. The
 * snapshot does not carry walk or drive, so the card shows no mode.
 */
async function RouteCard({
  route,
  partnerId,
  locale,
  openLabel,
}: {
  route: PublicRoute;
  partnerId: string;
  locale: string;
  openLabel: string;
}) {
  const snapshot = snapshotOf(route.id);
  const tTours = await getTranslations({ locale, namespace: "Tours" });
  const facts = snapshot
    ? [
        formatDistance(snapshot.distanceM, locale),
        snapshot.stopsCount > 0 ? tTours("stopsCount", { count: snapshot.stopsCount }) : "",
        formatDuration(snapshot.durationS),
      ].filter(Boolean)
    : [];
  const description = snapshot?.i18n[locale]?.description?.trim() || null;

  return (
    // The route link of the app (`/r/<slug>`, #946): the app opens it when
    // installed, and the page offers the store when not. The tap is
    // `partner_route_opened`, the name the app gives the same act (#1289).
    <PartnerEventLink
      partnerId={partnerId}
      event="partner_route_opened"
      params={{ source: "partner_page", route_slug: route.slug }}
      href={`/r/${encodeURIComponent(route.slug)}`}
      data-testid="creator-route-card"
      className="flex h-full flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 hover:border-tuggi-primary transition-colors"
    >
      <span>
        <span className="block text-lg font-bold leading-snug">{route.name}</span>
        {facts.length > 0 && (
          <span data-testid="creator-route-facts" className="mt-1 block text-sm text-tuggi-slate">
            {facts.join(" · ")}
          </span>
        )}
        {description && (
          <span data-testid="creator-route-description" className="mt-3 text-sm leading-relaxed text-tuggi-dark line-clamp-3">
            {description}
          </span>
        )}
      </span>
      <span className="text-sm font-bold text-tuggi-primary-text">
        {openLabel} <span aria-hidden="true">›</span>
      </span>
    </PartnerEventLink>
  );
}

/**
 * The featured itinerary (BR-B2B-067 item 2.b): the map of its path and the
 * preview of one stop with audio, played by tap (BR-MONETIZACAO-071 item 3).
 * The map and the player are the ones the route pages already use. It links
 * to the route's own page only when the site publishes one.
 */
async function FeaturedRouteCard({
  route,
  locale,
  dbLang,
  label,
}: {
  route: FeaturedRoute;
  locale: string;
  dbLang: string;
  label: string;
}) {
  const tTours = await getTranslations({ locale, namespace: "Tours" });
  const routeName = pickLang(route.names, dbLang)?.value ?? route.slug;
  // A page in THIS locale, with its slug (#1472): a route published only in pt
  // has no /en page to link to.
  const snapshot = snapshotOf(route.id);
  const published = snapshot?.locales.includes(locale) ? snapshot : undefined;

  const facts = [
    route.distanceKm !== null ? formatDistance(route.distanceKm * 1000, locale) : "",
    route.stopsCount !== null ? tTours("stopsCount", { count: route.stopsCount }) : "",
    route.durationMin !== null ? formatDuration(route.durationMin * 60) : "",
  ].filter(Boolean);

  const preview = route.preview;
  const previewLang = preview ? pickLang(preview.audio, dbLang) : null;
  const previewName = preview ? pickLang(preview.names, dbLang)?.value : null;
  // The stop's place in the itinerary, from the snapshot's ordered stops; the
  // resolver does not send it, so without the snapshot the number is left out.
  const stopIndex = preview && snapshot ? snapshot.stops.findIndex((s) => s.attractionId === preview.poiId) : -1;
  const tPage = await getTranslations({ locale, namespace: "PartnerPage" });
  const stopTitle =
    previewName && stopIndex >= 0 ? `${tPage("stopLabel", { number: stopIndex + 1 })} · ${previewName}` : previewName;

  return (
    <aside
      data-testid="featured-route"
      className="self-start overflow-hidden rounded-3xl bg-white shadow-xl ring-1 ring-slate-200"
    >
      {route.path && (
        // `isolate`: Leaflet's panes carry z-indexes in the hundreds, which would
        // otherwise paint over the consent banner and the sticky bar.
        <div className="relative isolate h-80">
          <RouteMap line={route.path} stops={NO_STOPS} className="h-full w-full" />
        </div>
      )}
      <div className="p-5">
        <p className="text-xs font-bold uppercase tracking-wider text-tuggi-slate">{label}</p>
        <h2 className="mt-1 text-xl font-extrabold leading-snug">
          {published ? (
            <Link
              href={{ pathname: "/tours/[country]/[slug]", params: { country: published.countrySlug, slug: routeSlug(published, locale) } }}
              className="hover:underline underline-offset-4"
            >
              {routeName}
            </Link>
          ) : (
            routeName
          )}
        </h2>
        {facts.length > 0 && <p className="mt-1 text-sm text-tuggi-slate">{facts.join(" · ")}</p>}
        {preview && previewLang && previewName && (
          <div data-testid="featured-route-preview">
            <RouteStopAudio
              stopName={stopTitle ?? previewName}
              defaultLang={previewLang.lang}
              audios={Object.entries(preview.audio).map(([lang, audioUrl]) => ({
                lang,
                label: audioLabel(lang),
                audioUrl,
              }))}
            />
          </div>
        )}
      </div>
    </aside>
  );
}
