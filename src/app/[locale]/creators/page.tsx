import { getTranslations, setRequestLocale } from "next-intl/server";
import { Metadata } from "next";
import {
  CreatorAudiences,
  CreatorDoors,
  CreatorFollower,
  CreatorGains,
  CreatorShowcase,
  CreatorSteps,
  CreatorsHero,
} from "@/components/blocks/CreatorsSections";
import { FaqSection } from "@/components/blocks/FaqSection";
import { FinalCta } from "@/components/blocks/FinalCta";
import { buildAlternates, buildOpenGraph, buildTwitterCard, defaultRobots } from "@/lib/seo";
import { CREATORS_PAGE_PUBLISHED } from "@/lib/creators-page";

/** How many questions `Creators.FAQ` carries; the FAQPage JSON-LD reads the same number. */
const CREATORS_FAQ_COUNT = 6;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });
  const title = t("creatorsTitle");
  const description = t("creatorsDescription");

  return {
    title,
    description,
    alternates: buildAlternates(locale, "/creators"),
    // Out of the index while the page is off (src/lib/creators-page.ts).
    robots: CREATORS_PAGE_PUBLISHED ? defaultRobots : { index: false, follow: true },
    openGraph: buildOpenGraph({ title, description, locale, pagePath: "/creators" }),
    twitter: buildTwitterCard({ title, description }),
  };
}

/**
 * The creators program (#1477, spec-site-home-e-criadores-2026-12 §5). One
 * action, apply in the app, through the store link: the page says where to
 * tap once the app is open (Passport, Trips tab, "Become a creator").
 */
export default async function CreatorsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations({ locale, namespace: "Creators" });
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: Array.from({ length: CREATORS_FAQ_COUNT }, (_, idx) => idx + 1).map((i) => ({
      "@type": "Question",
      name: t(`FAQ.q${i}`),
      acceptedAnswer: { "@type": "Answer", text: t(`FAQ.a${i}`) },
    })),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />
      <CreatorsHero />
      <CreatorDoors />
      <CreatorFollower />
      <CreatorGains />
      <CreatorShowcase />
      <CreatorSteps />
      <CreatorAudiences />
      <FaqSection namespace="Creators.FAQ" count={CREATORS_FAQ_COUNT} />
      <FinalCta
        title={t("Final.title")}
        body={t("Final.body")}
        micro={t("micro")}
        placement="creators_final"
        label={t("cta")}
      />
    </>
  );
}
