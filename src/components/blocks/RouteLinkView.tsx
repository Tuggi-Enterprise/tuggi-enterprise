import Image from "next/image";
import { ArrowUpRight } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { routeAppSchemeUrl, routeLinkOf, type RouteLink } from "@/lib/route-link";
import { RouteCopyCode, RouteOpenAppButton, RouteStoreBadge } from "@/components/blocks/RouteLinkClient";
import { TipItem } from "@/components/blocks/TipsLinkView";
import { storePlatformOf } from "@/lib/store-platform";

/**
 * The body of the route page (`/r/<slug>`, card #946, spec §1.1 and §1.2),
 * shared with `/route/<uuid>` when that one cannot be resolved. Server
 * component: the page arrives ready, there is no skeleton (spec §1.2).
 *
 * `partnerId` is the author's creator record of an available route (#1222,
 * BR-ROTA-005 item 8.a); the store badge captures for it. Nothing else of the
 * share meta comes in here: the cover key stays on the server (the cover
 * bytes come in as a data URL, as the preview card draws them).
 */

const H1 = "text-3xl sm:text-4xl font-extrabold text-tuggi-dark tracking-tight leading-tight";

export async function RouteLinkView({
  route,
  userAgent,
  partnerId,
  coverDataUrl,
  authorPostUrl,
}: {
  route: RouteLink;
  userAgent: string | null;
  partnerId?: string;
  /** The approved cover as a data URL (BR-ROTA-005 item 8.b), or null: the illustration stays. */
  coverDataUrl?: string | null;
  /** The post the route came from, already validated (#1597); null keeps the @ as text. */
  authorPostUrl?: string | null;
}) {
  const t = await getTranslations("RouteLink");
  const tDownload = await getTranslations("Download");
  const locale = await getLocale();
  // The event stop's card is the tips page's own (offer, seal, ticket, price, dates in the venue's zone).
  const tTips = await getTranslations({ locale, namespace: "TipsLink" });
  const platform = storePlatformOf(userAgent);
  const available = route.status === "available";

  const facts = available
    ? [
        [route.region, route.country].filter(Boolean).join(", "),
        route.stops > 0 ? t("stops", { count: route.stops }) : "",
      ].filter(Boolean)
    : [];

  // "por @handle": the sentence is the translator's, only the @handle is the link.
  const byAuthor = available && route.authorHandle ? t("byAuthor", { handle: route.authorHandle }) : "";
  const authorTag = available && route.authorHandle ? `@${route.authorHandle}` : "";
  const tagAt = authorTag ? byAuthor.indexOf(authorTag) : -1;


  const hero = available ? (
    <section
      data-testid="route-available"
      aria-labelledby="route-title"
      className="w-full flex flex-col items-center lg:items-start gap-3"
    >
      <p className="text-sm font-bold text-tuggi-slate">{t("eyebrow")}</p>
      <h1 id="route-title" className={`${H1} lg:text-5xl line-clamp-3 break-words`}>
        {route.name}
      </h1>
      {route.authorHandle ? (
        <p
          data-testid="route-author"
          className="flex items-center justify-center lg:justify-start gap-2 text-sm font-semibold text-tuggi-slate"
        >
          {route.authorPhotoPath ? (
            <Image
              src={route.authorPhotoPath}
              alt=""
              width={28}
              height={28}
              unoptimized
              data-testid="route-author-photo"
              className="w-7 h-7 rounded-full object-cover"
            />
          ) : null}
          <span className="text-tuggi-dark break-all">
            {authorPostUrl && tagAt >= 0 ? (
              <>
                {byAuthor.slice(0, tagAt)}
                <a
                  href={authorPostUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="route-author-link"
                  aria-label={t("authorPostLink", { handle: route.authorHandle })}
                  className="inline-flex items-center gap-0.5 py-1 font-semibold text-tuggi-dark underline underline-offset-4 decoration-tuggi-border hover:text-tuggi-primary-text hover:decoration-2 hover:decoration-tuggi-primary-text focus:outline-none focus-visible:ring-2 focus-visible:ring-tuggi-dark rounded"
                >
                  {authorTag}
                  <ArrowUpRight aria-hidden size={14} />
                </a>
                {byAuthor.slice(tagAt + authorTag.length)}
              </>
            ) : (
              byAuthor
            )}
          </span>
        </p>
      ) : null}
      {route.partnerName ? (
        <p data-testid="route-partner" className="text-sm font-semibold text-tuggi-slate">
          {tDownload.rich("Campaign.referredBy", {
            name: route.partnerName,
            partner: (chunks) => <span className="text-tuggi-dark">{chunks}</span>,
          })}
        </p>
      ) : null}
      {facts.length > 0 ? (
        <p data-testid="route-facts" className="text-[15px] text-tuggi-slate">
          {facts.join(" · ")}
        </p>
      ) : null}
      <p className="text-lg text-tuggi-slate leading-relaxed">{t("lead")}</p>
    </section>
  ) : (
    <section
      data-testid={`route-${route.status}`}
      aria-labelledby="route-title"
      className="w-full flex flex-col items-center gap-3"
    >
      <h1 id="route-title" className={H1}>
        {route.status === "review"
          ? t("reviewTitle")
          : route.status === "gone"
            ? t("goneTitle")
            : t("notFoundTitle")}
      </h1>
      <p className="text-lg text-tuggi-slate leading-relaxed">
        {route.status === "review" ? t("reviewLead") : route.status === "gone" ? t("goneLead") : t("notFoundLead")}
      </p>
    </section>
  );

  const stores = (
    <section
      data-testid="route-stores"
      aria-labelledby="route-stores-title"
      className="w-full mt-8 flex flex-col items-center lg:items-start gap-3"
    >
      {available && route.id && platform !== "other" ? (
        // Above the badges: whoever already has the app leaves here (#946).
        // Phone only; a desktop has no app to open.
        <div className="w-full mb-5">
          <RouteOpenAppButton href={routeAppSchemeUrl(route.id)} slug={route.slug} />
        </div>
      ) : null}
      <h2 id="route-stores-title" className="text-base font-bold text-tuggi-dark">
        {available ? t("storeHeading") : t("getApp")}
      </h2>
      <RouteStoreBadge
        platform={platform}
        link={available ? routeLinkOf(route.slug) : undefined}
        slug={available ? route.slug : undefined}
        partnerId={available ? partnerId : undefined}
      />
    </section>
  );

  if (!available) {
    return (
      <div className="px-5 pt-10 pb-16">
        <div className="max-w-md mx-auto flex flex-col items-center text-center">
          {hero}
          {stores}
        </div>
      </div>
    );
  }

  // Desktop (spec §6.1): two columns, the left decides and acts, the right
  // shows and teaches. Below `lg` both wrappers are `contents`, so the order
  // is the one of the single column: hero, stores, code, steps, picture. On
  // `lg` the right column flips the two with `order`: picture, then steps.
  return (
    <div className="px-5 pt-10 pb-16 lg:px-8 lg:pt-16">
      <div className="max-w-md lg:max-w-6xl mx-auto flex flex-col items-center text-center lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-x-16 lg:items-start lg:text-left">
        <div className="contents lg:flex lg:flex-col lg:items-start">
          {hero}
          {stores}
          <section
            aria-labelledby="route-code-title"
            className="w-full mt-8 flex flex-col items-center lg:items-start gap-3"
          >
            <h2 id="route-code-title" className="text-base font-bold text-tuggi-dark">
              {t("codeLabel")}
            </h2>
            <RouteCopyCode code={route.slug} />
          </section>
          {route.events.length > 0 ? (
            <section
              data-testid="route-events"
              aria-labelledby="route-events-title"
              className="w-full mt-8 flex flex-col items-stretch gap-3 text-left"
            >
              <h2 id="route-events-title" className="text-base font-bold text-tuggi-dark text-center lg:text-left">
                {t("eventsTitle")}
              </h2>
              <ul className="flex flex-col gap-4">
                {route.events.map((tip) => (
                  <TipItem
                    key={tip.id}
                    tip={tip}
                    t={tTips}
                    locale={locale}
                    now={new Date()}
                    creator={route.authorHandle ?? ""}
                  />
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <div className="contents lg:flex lg:flex-col">
          <section aria-labelledby="route-how" className="w-full mt-10 text-left lg:order-2">
            <h2 id="route-how" className="text-xl font-extrabold text-tuggi-dark mb-4">
              {t("howTitle")}
            </h2>
            <ol className="flex flex-col gap-3">
              {(["step1", "step2", "step3"] as const).map((key, index) => (
                <li key={key} className="flex gap-3 items-start">
                  <span
                    aria-hidden
                    className="shrink-0 w-7 h-7 rounded-full bg-tuggi-secondary text-tuggi-dark font-extrabold text-sm flex items-center justify-center"
                  >
                    {index + 1}
                  </span>
                  <span className="text-tuggi-slate leading-relaxed pt-0.5 break-words min-w-0">
                    {key === "step3"
                      ? t.rich("step3", {
                          code: route.slug,
                          strong: (chunks) => <strong className="text-tuggi-dark">{chunks}</strong>,
                        })
                      : t(key)}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <div className="w-full mt-10 lg:mt-0 lg:order-1 rounded-3xl overflow-hidden border border-tuggi-border aspect-[4/3] relative">
            {coverDataUrl ? (
              <Image
                src={coverDataUrl}
                alt={route.name}
                data-testid="route-cover"
                fill
                unoptimized
                sizes="(min-width: 1024px) 594px, (max-width: 448px) 100vw, 448px"
                className="object-cover"
              />
            ) : (
              <Image
                src="/images/app/home-map.jpg"
                alt={t("mapAlt")}
                fill
                sizes="(min-width: 1024px) 594px, (max-width: 448px) 100vw, 448px"
                className="object-cover object-[center_40%]"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
