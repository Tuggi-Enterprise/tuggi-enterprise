import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { headers } from "next/headers";
import { notFound, permanentRedirect } from "next/navigation";
import { TipsLinkView } from "@/components/blocks/TipsLinkView";
import { getTipsLookup } from "@/lib/tips-link-source";
import { clipAtWord, isIndexable, parseTipCategory, settleTips, type TipsPackage } from "@/lib/tips-link";

/**
 * The tips page — `tuggi.app/t/<slug>`, card #1615 (W6 of epic #1607), spec
 * `docs/design/spec-web-dicas-e-ofertas-1609-2026-12.md` §8.
 *
 * Rendered per request and never cached, like `/r/`: whether a package has a
 * live version is the database's answer at the time of the visit, and an event
 * ends at an instant (BR-EVENTO-010). No locale in the URL; `middleware.ts`
 * rewrites it.
 *
 * BR-ROTA-014 item 8.a: no live version answers HTTP 404 with `noindex`, the
 * same page for every state. A `link_only` package is `noindex` (item 5).
 */
export const dynamic = "force-dynamic";

type Params = Promise<{ locale: string; slug: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

/** The package as the visitor may see it at this instant: expired offers already out. */
async function readPackage(slug: string, locale: string, now: Date): Promise<{ pkg: TipsPackage | null; indexable: boolean }> {
  const lookup = await getTipsLookup(slug, locale);
  if (lookup.status !== "available") return { pkg: null, indexable: false };
  const pkg = { ...lookup.package, tips: settleTips(lookup.package.tips, now) };
  return { pkg, indexable: isIndexable(lookup) };
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  const t = await getTranslations({ locale, namespace: "TipsLink" });
  const { pkg, indexable } = await readPackage(slug, locale, new Date());

  if (!pkg) {
    return { title: t("notFoundTitle"), robots: { index: false, follow: false } };
  }
  const creator = pkg.creator.handle;
  // The 60 characters are the whole title, so the package name gives way and "dicas de @criador" stays.
  const suffix = t("metaTitle", { title: "", creator }).length;
  const title = t("metaTitle", { title: clipAtWord(pkg.name, Math.max(60 - suffix, 20)), creator });
  const description = clipAtWord(t("metaDesc", { count: pkg.tips.length, creator }), 155);
  return {
    // Bare: the root layout's title template appends the brand.
    title,
    description,
    robots: indexable ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: { title, description, siteName: "TUGGI", type: "website", images: ["/images/og-image-tuggi.jpg"] },
    twitter: { card: "summary_large_image", title, description, images: ["/images/og-image-tuggi.jpg"] },
  };
}

export default async function TipsLinkPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const now = new Date();
  const { pkg } = await readPackage(slug, locale, now);

  // No live version, unknown slug, database down: one answer (BR-ROTA-014 item 8.a).
  if (!pkg) notFound();

  // A slug typed in another case lands on the canonical one.
  if (pkg.slug !== slug) permanentRedirect(`/t/${encodeURIComponent(pkg.slug)}`);

  const category = parseTipCategory((await searchParams).c);
  const requestHeaders = await headers();
  return (
    <TipsLinkView
      pkg={pkg}
      category={category}
      userAgent={requestHeaders.get("user-agent")}
      locale={locale}
      now={now}
    />
  );
}
