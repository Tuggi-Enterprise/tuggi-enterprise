import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buildTwitterCard, defaultRobots } from "@/lib/seo";
import { PRODUCT_FACTS } from "@/lib/product-facts";
import { SITE_URL } from "@/lib/app-meta";
import type { PartnerData } from "@/lib/partner";
import { creatorTitleOf, isPersonPartner, type CreatorPage, type MinimalPage } from "@/lib/public-page";

const OG_IMAGE = "/images/og-image-tuggi.jpg";

function clamp(text: string, max = 200): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

/**
 * The metadata of a place or client page. `canonical` is `/@nome` when the
 * resolver knows the page (BR-B2B-037 item 1: the canonical address), and the
 * `/d/` address otherwise (a coupon, a slug the resolver does not answer).
 * The share card stays at `/d/{slug}/opengraph-image`, the one that is
 * pre-rendered.
 */
export async function clientPageMetadata(
  locale: string,
  partner: PartnerData,
  slug: string,
  canonical: string
): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "Download" });
  const tPage = await getTranslations({ locale, namespace: "PartnerPage" });
  const named = Boolean(partner.name) && !partner.isTuggi;
  // The tab and the link preview on WhatsApp say what the page gives, after the
  // name (copy #1254 §3). The root layout template appends " | TUGGI".
  const title = named ? tPage("metaTitlePartner", { partner: partner.name ?? "" }) : t("metaTitle");
  const description = partner.description
    ? clamp(partner.description)
    : named
      ? tPage("partnerLead")
      : t("metaDesc", PRODUCT_FACTS);

  // A partner with a seal gets the generated card (d/[slug]/opengraph-image.tsx),
  // which draws the seal next to the name. The URL is written out because
  // config-based metadata wins over the opengraph-image file convention.
  const ogImage = partner.logoUrl ? `/d/${encodeURIComponent(slug)}/opengraph-image` : OG_IMAGE;

  return {
    title,
    description,
    alternates: { canonical },
    // A person partner gets here only when the resolver did not answer: the
    // record's fallback, with no @ to stand on, stays out of the index (#1333).
    // The minimal page, which has the @, is indexed (minimalPageMetadata).
    robots: isPersonPartner(partner.clientType) ? { index: false, follow: false } : defaultRobots,
    openGraph: {
      title,
      description,
      url: `${SITE_URL}${canonical}`,
      siteName: "TUGGI",
      type: "website",
      images: [{ url: ogImage, width: 1200, height: 630, alt: partner.name ?? "TUGGI" }],
    },
    twitter: buildTwitterCard({ title, description, image: ogImage }),
  };
}

/** The metadata of a creator page: indexable, canonical at `/@nome` (DS-COMPONENTE-110). */
export async function creatorPageMetadata(locale: string, page: CreatorPage): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "PartnerPage" });
  // The share card follows the page: the authorized name, or the @ (BR-B2B-067 item 2.b).
  const name = creatorTitleOf(page);
  const title = t("metaTitleCreator", { name });
  const description = page.bio ? clamp(page.bio) : t("metaDescCreator", { name });
  const canonical = `/@${page.name}`;

  return {
    title,
    description,
    alternates: { canonical },
    robots: defaultRobots,
    openGraph: {
      title,
      description,
      url: `${SITE_URL}${canonical}`,
      siteName: "TUGGI",
      type: "profile",
      images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: name }],
    },
    twitter: buildTwitterCard({ title, description, image: OG_IMAGE }),
  };
}

/**
 * The metadata of the minimal page (BR-B2B-067 item 2.d): the @, never the
 * client name, which for a person partner is the party of the term
 * (BR-USUARIO-050 item 2). The authorized name only by `creatorTitleOf`, the
 * rule of item 2.d of BR-USUARIO-050.
 *
 * Indexed, canonical at `/@nome` (operator, 2026-11-29, #1333: someone should
 * find their @ on the web), while the contract is on. A contract that ended
 * keeps the page and stops crediting (BR-B2B-067 item 6), and leaves the index
 * with the capture: nothing there is the partner's any more.
 */
export async function minimalPageMetadata(locale: string, page: MinimalPage): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "PartnerPage" });
  const name = creatorTitleOf(page);
  const title = t("metaTitlePartner", { partner: name });
  const description = t("partnerLead");
  const canonical = `/@${page.name}`;

  return {
    title,
    description,
    alternates: { canonical },
    robots: page.attributes ? defaultRobots : { index: false, follow: false },
    openGraph: {
      title,
      description,
      url: `${SITE_URL}${canonical}`,
      siteName: "TUGGI",
      type: "profile",
      images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: name }],
    },
    twitter: buildTwitterCard({ title, description, image: OG_IMAGE }),
  };
}
