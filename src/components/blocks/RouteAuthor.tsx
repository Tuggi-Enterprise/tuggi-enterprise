import { getTranslations } from "next-intl/server";
import { PartnerSocialLinks } from "@/components/partner-page/PartnerSocialLinks";
import { creatorPhotoSrc, creatorTitleOf, type RouteAuthor as RouteAuthorData } from "@/lib/public-page";

interface RouteAuthorProps {
  author: RouteAuthorData;
  locale: string;
}

/**
 * The creator of a route, on the route page (#1485, BR-B2B-067): the identity
 * of the card of `tuggi.app/@nome` (photo, the authorized name above the @ or
 * the @ alone, bio, networks) and the way to that page. Rendered on the
 * server, with no script.
 *
 * The button goes to the site's own `/@nome`, never to a network: opening
 * that page is what credits the creator (item 3). This block credits and
 * counts nothing itself, so the network links carry no partner.
 */
export async function RouteAuthor({ author, locale }: RouteAuthorProps) {
  const t = await getTranslations({ locale, namespace: "Tours" });
  const title = creatorTitleOf(author);
  const handle = `@${author.name}`;
  const pagePath = `/@${encodeURIComponent(author.name)}`;
  // The moderated photo by the public @, never a storage address; null draws the initial.
  const photoUrl = creatorPhotoSrc(author);
  const initial = (Array.from(author.publishedName ?? author.name)[0] ?? "@").toLocaleUpperCase(locale);

  return (
    <section aria-labelledby="route-author-title" data-testid="route-author" className="bg-white pb-12">
      <div className="page-shell">
        <div className="flex flex-col gap-5 rounded-3xl border border-gray-100 bg-tuggi-bg p-6 shadow-sm sm:flex-row sm:items-start lg:p-8">
          {photoUrl ? (
            // A route of this site that reads a private bucket per request, as on the creator's page.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photoUrl}
              alt=""
              width={80}
              height={80}
              data-testid="route-author-photo"
              className="h-16 w-16 shrink-0 rounded-full object-cover ring-4 ring-white shadow-md lg:h-20 lg:w-20"
            />
          ) : (
            <span
              aria-hidden="true"
              data-testid="route-author-initial"
              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-500 to-amber-800 text-3xl font-bold text-white ring-4 ring-white shadow-md lg:h-20 lg:w-20"
            >
              {initial}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 id="route-author-title" data-testid="route-author-name" className="text-2xl font-extrabold leading-tight text-tuggi-dark break-words">
              {t("authorBy", { name: title })}
            </h2>
            {author.publishedName && (
              <p data-testid="route-author-handle" className="mt-1 text-sm text-tuggi-slate">
                {handle}
              </p>
            )}
            {author.bio && (
              <p data-testid="route-author-bio" className="mt-3 max-w-2xl whitespace-pre-line leading-relaxed text-tuggi-dark">
                {author.bio}
              </p>
            )}
            <PartnerSocialLinks locale={locale} social={author.social} className="mt-3 -ml-2.5" />
            <a
              href={pagePath}
              data-testid="route-author-link"
              className="mt-5 inline-flex items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white px-6 py-3.5 font-bold text-tuggi-dark transition-all hover:bg-gray-50"
            >
              {t("authorCta", { handle })}
              <span aria-hidden="true">›</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
