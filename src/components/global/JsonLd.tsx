import { useTranslations } from "next-intl";
import { SITE_URL, SUPPORT_EMAIL, SOCIAL_PROFILES } from "@/lib/app-meta";
import { ORGANIZATION_SCHEMA_ID } from "@/lib/mobile-app-schema";
import { PRODUCT_FACTS } from "@/lib/product-facts";
import { jsonLdHtml } from "@/lib/json-ld";

/**
 * Organization and WebSite, on every page. The app entity (`MobileApplication`)
 * is the home's, since #1472: `MobileAppJsonLd`.
 */
export function JsonLd({ locale }: { locale: string }) {
  const t = useTranslations("Metadata");

  const baseUrl = SITE_URL;
  // localePrefix="always": every locale is prefixed, incl. the default.
  const localizedUrl = `${baseUrl}/${locale}`;

  const organizationSchema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": ORGANIZATION_SCHEMA_ID,
    "name": "TUGGI",
    "url": baseUrl,
    "logo": `${baseUrl}/images/logo_tuggi_full.png`,
    "description": t("rootDescription", PRODUCT_FACTS),
    "contactPoint": {
      "@type": "ContactPoint",
      "contactType": "customer support",
      "email": SUPPORT_EMAIL,
      "availableLanguage": ["English", "Portuguese", "Spanish"],
    },
    // Real public profiles — fill SOCIAL_PROFILES in src/lib/app-meta.ts.
    "sameAs": SOCIAL_PROFILES,
  };

  const websiteSchema = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${baseUrl}/#website`,
    "name": "TUGGI",
    "url": localizedUrl,
    "description": t("homeDescription"),
    "publisher": {
      "@id": ORGANIZATION_SCHEMA_ID,
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdHtml(organizationSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdHtml(websiteSchema) }}
      />
    </>
  );
}
