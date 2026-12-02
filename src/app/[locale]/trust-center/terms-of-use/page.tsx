import { getTranslations, setRequestLocale } from "next-intl/server";
import { Metadata } from "next";
import { buildAlternates, buildOpenGraph, buildTwitterCard, defaultRobots } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });

  const title = t("termsTitle");
  const description = t("termsDescription");

  return {
    title,
    description,
    alternates: buildAlternates(locale, "trust-center/terms-of-use"),
    robots: defaultRobots,
    openGraph: buildOpenGraph({ title, description, locale, pagePath: "trust-center/terms-of-use" }),
    twitter: buildTwitterCard({ title, description }),
  };
}

export default async function TermsOfUsePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "Legal.Terms" });

  return (
    <article className="prose prose-slate max-w-none prose-headings:text-tuggi-dark prose-p:text-slate-600 prose-strong:text-tuggi-dark prose-a:text-tuggi-primary-text">
      <h1>{t("title")}</h1>
      <p className="text-sm font-semibold tracking-wider uppercase text-tuggi-slate !mb-8 border-b border-gray-100 pb-4">
        {t("lastUpdated")}
      </p>

      <p>{t("intro")}</p>
      
      <section>
        <h2>{t("s1Title")}</h2>
        <ul>
          <li>{t.rich("s1Item1", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s1Item2", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s1Item3", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* `s1Item4` is the partner's message (BR-COMUNICACAO-026, card #1287); the detail lives in
              `Legal.Privacy.s1Item19`. */}
          <li>{t.rich("s1Item4", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
        </ul>
      </section>

      <section>
        <h2 className="text-red-600">{t("s2Title")}</h2>
        <ul>
          <li>{t.rich("s2Item1", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s2Item2", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t("s2Item3")}</li>
        </ul>
      </section>

      <section>
        <h2>{t("s3Title")}</h2>
        <ul>
          <li>{t.rich("s3Item1", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s3Item2", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
        </ul>
      </section>

      <section>
        <h2>{t("s4Title")}</h2>
        <p>{t("s4Text")}</p>
      </section>

      <section>
        <h2>{t("s5Title")}</h2>
        <p>{t("s5Text")}</p>
      </section>

      <section>
        <h2>{t("s6Title")}</h2>
        <ul>
          <li>{t.rich("s6Item1", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s6Item2", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s6Item3", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s6Item4", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s6Item5", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s6Item6", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
        </ul>
      </section>

      <section>
        <h2>{t("s7Title")}</h2>
        <p>{t("s7Text")}</p>
      </section>

      <section>
        <h2>{t("s8Title")}</h2>
        <ul>
          <li>{t.rich("s8Item1", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s8Item2", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s8Item3", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("s8Item4", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
        </ul>
      </section>

      {/* BR-ROTA-009 item 5: license over itinerary and suggestion content (#1104, #1322).
          licenseItem5 and 6: BR-MONETIZACAO-020 item 2, the business stop and the ties clause (#1322).
          The app links here by the `content-you-submit` anchor. */}
      <section id="content-you-submit">
        <h2>{t("licenseTitle")}</h2>
        <ul>
          <li>{t.rich("licenseItem1", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("licenseItem2", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("licenseItem3", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("licenseItem4", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("licenseItem5", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          <li>{t.rich("licenseItem6", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
          {/* licenseItem7: the AI draft of the logbook (#1394, BR-ROTA-009 item 2.a; notice
              placed here by card #1398). */}
          <li>{t.rich("licenseItem7", { strong: (chunks) => <strong>{chunks}</strong> })}</li>
        </ul>
      </section>

      <section>
        <h2>{t("s9Title")}</h2>
        <p>{t("s9Text")}</p>
      </section>
    </article>
  );
}
