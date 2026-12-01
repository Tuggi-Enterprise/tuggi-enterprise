import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { permanentRedirect } from "next/navigation";
import { PartnerHeroWrapper } from "@/components/blocks/PartnerHeroWrapper";
import { ClientPartnerPage } from "@/components/partner-page/ClientPartnerPage";
import { CreatorPageView } from "@/components/partner-page/CreatorPageView";
import { DownloadTapScope } from "@/components/global/DownloadTapScope";
import { ReferralInviteView, inviteMetadata } from "@/components/blocks/ReferralInviteView";
import { kitPieceOf, recordActivationScan } from "@/lib/activation-scan";
import { lookupPartnerSlug } from "@/lib/partner";
import { clientPageMetadata, creatorPageMetadata, minimalPageMetadata } from "@/lib/partner-page-metadata";
import { minimalPageOf, recordPageVisit, resolvePublicPage } from "@/lib/public-page";
import { forwardedQuery, type PageQuery } from "@/lib/forwarded-query";
import { inviteOfAddress } from "@/lib/referral";
import { requestWelcomeLang } from "@/lib/request-welcome-lang";
import { queryUtmOf } from "@/lib/store-click";

/**
 * `tuggi.app/@nome` — the one address of every partner and every account,
 * BR-B2B-037 items 1, 2 and 6 (#1333). The resolver (`resolvePublicPage`)
 * picks one side per opening, and an opening does one thing only (item 6.c):
 *  - a partner with a page: the partner page (BR-B2B-067), which credits and
 *    counts. The creator's with its blocks (2.b); a hotel's or a restaurant's
 *    (2.a); the minimal page of the influencer, the driver and the guide (2.d);
 *  - every other name: the invite page (item 6.b, BR-MONETIZACAO-085 item 2.b),
 *    the same for all of them but the @ of the address, HTTP 200 and out of the
 *    index (6.d). It credits no partner and its render asks nobody about the
 *    name; the click it records is resolved by `/api/attribution` (#1365).
 * The printed `/d/{slug}` and the shared `/c/@nome` are the other two doors,
 * through the same resolver (item 2).
 *
 * The `@` lives in the URL only: `middleware.ts` rewrites `/@nome` here, with
 * the visitor's language, because Next reads a folder named `@x` as a
 * parallel-route slot. This internal path redirects to `/@nome` if asked for.
 *
 * Rendered on every request and never stored (#987 for `/d/`): each opening
 * counts with the UTM of its URL (`recordPageVisit`, BR-B2B-068 item 2.e), a
 * tap on its download button counts inside `DownloadTapScope` (2.f), and a
 * photo removed or a flag turned off leaves the page on the next read.
 *
 * The kit QR is printed with this address since #1147, so `?k={piece}` counts
 * here exactly as on `/d/` (BR-B2B-050 item 4): under the name the QR carries,
 * before the render and before a redirect, which drops `k`.
 */
export const dynamic = "force-dynamic";

type Params = Promise<{ locale: string; name: string }>;
type Query = PageQuery;

const langOf = (query: Record<string, string | string[] | undefined>) =>
  typeof query.lang === "string" ? query.lang : undefined;

export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: Query }): Promise<Metadata> {
  const { locale, name } = await params;
  const page = await resolvePublicPage(name);
  if (page.state === "page" && page.kind === "creator") return creatorPageMetadata(locale, page);
  if (page.state === "page" && page.kind === "minimal") return minimalPageMetadata(locale, page);
  if (page.state === "page" && page.kind === "client") {
    const dbLang = await requestWelcomeLang(locale, langOf(await searchParams));
    const resolved = await lookupPartnerSlug(page.name, dbLang);
    if (resolved?.kind === "partner") {
      const minimal = minimalPageOf(page, resolved.partner.clientType);
      if (minimal) return minimalPageMetadata(locale, minimal);
      return clientPageMetadata(locale, resolved.partner, page.name, `/@${page.name}`);
    }
  }
  if (page.state === "not_found") return inviteMetadata(locale, inviteOfAddress(name));
  return { robots: { index: false, follow: false } };
}

export default async function PublicPartnerPage({ params, searchParams }: { params: Params; searchParams: Query }) {
  const { locale, name } = await params;
  const query = await searchParams;
  setRequestLocale(locale);

  const requestHeaders = new Headers(await headers());
  // A kit QR (#815, #1147): counted with the printed name, awaited with the
  // resolver so a redirect or a 404 never cuts it, and never delaying the page.
  // The function itself refuses a name that is not a reserved slug.
  const piece = kitPieceOf(query.k);
  const [page] = await Promise.all([
    resolvePublicPage(name),
    piece ? recordActivationScan(name, piece, requestHeaders) : null,
  ]);

  // Every name without a page: the invite page, the same for all but the @ of
  // the address, nothing credited and nothing counted (BR-B2B-037 items 6.b
  // and 6.d, BR-B2B-067 item 5).
  if (page.state === "not_found") return <ReferralInviteView invite={inviteOfAddress(name)} />;

  // Another spelling, the @ before the change, a place's printed slug: one
  // permanent hop to the recorded name (BR-B2B-067 item 4). The page there
  // credits the same partner.
  if (page.state === "redirect") {
    permanentRedirect(`/@${encodeURIComponent(page.to)}${forwardedQuery(query)}`);
  }

  const dbLang = await requestWelcomeLang(locale, langOf(query));
  const visit = recordPageVisit(page.clientId, "at_name", queryUtmOf(query), requestHeaders);
  const counted = (view: ReactNode) => (
    <DownloadTapScope clientId={page.clientId} via="at_name">
      {view}
    </DownloadTapScope>
  );

  // The creator's page, and the minimal page the resolver answers as such (BR-B2B-067 items 2.b and 2.d).
  if (page.kind === "creator" || page.kind === "minimal") {
    await visit;
    return counted(<CreatorPageView page={page} locale={locale} dbLang={dbLang} />);
  }

  // A place, a client or a person partner: the record comes from the read `/d/{slug}` makes.
  const [resolved] = await Promise.all([lookupPartnerSlug(page.name, dbLang), visit]);
  // The resolver knows the page and the read of its blocks failed: the plain
  // download page, as `/d/{slug}` does, and never a 404 for a real partner.
  if (resolved?.kind !== "partner") {
    return counted(
      <main>
        <PartnerHeroWrapper partnerData={null} />
      </main>
    );
  }
  // The influencer, the driver and the guide: the minimal page, never the client name (BR-B2B-067 item 2.d).
  const minimal = minimalPageOf(page, resolved.partner.clientType);
  if (minimal) return counted(<CreatorPageView page={minimal} locale={locale} dbLang={dbLang} />);

  return counted(
    <ClientPartnerPage
      locale={locale}
      partner={resolved.partner}
      coupon={resolved.coupon}
      slug={page.name}
      path={`/@${page.name}`}
      attributes={page.attributes}
      verified={page.verified}
      social={page.social}
    />
  );
}
