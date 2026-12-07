import { getTranslations, setRequestLocale } from "next-intl/server";
import { Metadata } from "next";
import { HomeHero } from "@/components/blocks/HomeHero";
import { HomeHowItWorks } from "@/components/blocks/HomeHowItWorks";
import { HomeLanguage } from "@/components/blocks/HomeLanguage";
import { HomeSamples } from "@/components/blocks/HomeSamples";
import { ProofBlock } from "@/components/blocks/ProofBlock";
import { CoverageDensityMap } from "@/components/blocks/CoverageDensityMap";
import { HOME_FAQ_COUNT, HomeRoutesAndFaq } from "@/components/blocks/HomeRoutesAndFaq";
import { FinalCta } from "@/components/blocks/FinalCta";
import { HomeCreatorsDoor } from "@/components/blocks/HomeCreatorsDoor";
import { buildAlternates, buildOpenGraph, buildTwitterCard, defaultRobots } from "@/lib/seo";
import { getCoverageData } from "@/lib/coverage";
import { getStateHubPaths } from "@/lib/routes";
import { PRODUCT_FACTS } from "@/lib/product-facts";
import { readAppStoreRating } from "@/lib/store-rating-server";
import { MobileAppJsonLd } from "@/components/global/MobileAppJsonLd";
import { CREATORS_PAGE_PUBLISHED } from "@/lib/creators-page";

/**
 * The page is regenerated once a day, so the App Store score it shows is never
 * older than the seven days BR-COMUNICACAO-003, 6.b(iv) allows, even without a
 * deploy. Everything else on it is fixed at build.
 */
export const revalidate = 86400;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });

  const title = t("homeTitle");
  const description = t("homeDescription");

  return {
    title,
    description,
    alternates: buildAlternates(locale, ""),
    robots: defaultRobots,
    openGraph: buildOpenGraph({
      title,
      description,
      locale,
      pagePath: "",
      imageAlt: t("homeOgImageAlt"),
    }),
    twitter: buildTwitterCard({ title, description }),
  };
}

/**
 * The home (spec-site-home-e-criadores-2026-12 §4, with the operator's
 * adjustments on #1474; #1476). One action, download the app, repeated five
 * times: header, hero, "in your language", "hear what it's like" and the final
 * card. Every word, the FAQ answers included, is in the HTML the server sends;
 * only media waits (images below the fold, the audio on a press, the coverage
 * drawing when it comes into view).
 */
export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  // FAQPage JSON-LD built server-side from the same translations the FAQ
  // renders, so AI engines and search can cite the answers. The `<link>` of an
  // answer is a link on the page and plain text here.
  const faq = await getTranslations({ locale, namespace: "Home.FAQ" });
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: Array.from({ length: HOME_FAQ_COUNT }, (_, idx) => idx + 1).map((i) => ({
      "@type": "Question",
      name: faq(`q${i}`),
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.markup(`a${i}`, { ...PRODUCT_FACTS, link: (chunks) => chunks }),
      },
    })),
  };

  const home = await getTranslations({ locale, namespace: "Home" });
  const coverage = await getCoverageData();
  const rating = await readAppStoreRating();

  return (
    <>
      <MobileAppJsonLd locale={locale} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <HomeHero rating={rating} />
      <HomeHowItWorks />
      <HomeLanguage />
      <HomeSamples />
      <ProofBlock />
      <CoverageDensityMap
        states={coverage.states}
        tourHubs={getStateHubPaths(locale)}
        detail="countries"
        listToggle={home("Coverage.listToggle")}
      />
      <HomeRoutesAndFaq />
      {CREATORS_PAGE_PUBLISHED && <HomeCreatorsDoor />}
      <FinalCta
        title={home("Final.title")}
        body={home("Final.body")}
        micro={home("micro")}
        placement="home_final"
      />
      <p className="bg-tuggi-bg pb-8 text-center text-xs text-tuggi-slate">{home("trademarks")}</p>
    </>
  );
}
