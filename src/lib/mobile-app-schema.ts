import {
  APP_FEATURES,
  APP_NAME,
  APP_STORE_URL,
  PLAY_STORE_URL,
  SITE_URL,
} from "./app-meta";

/** One app entity: the home declares it, and anything that refers to the app points at this id. */
export const MOBILE_APP_SCHEMA_ID = `${SITE_URL}/#app`;
export const ORGANIZATION_SCHEMA_ID = `${SITE_URL}/#organization`;

/**
 * schema.org `MobileApplication` of the Tuggi app (#1472), served by the home.
 *
 * Built here and not inside the home page because the home is rebuilt in #1476
 * and this block has to survive it: the new page mounts `MobileAppJsonLd` and
 * nothing else changes. It used to be a `SoftwareApplication` emitted by the
 * layout on every page; one entity, on the page that is about the app, is what
 * a search engine expects.
 *
 * No rating: the store score goes in only from a verifiable source, and that
 * is not this card. Without it the Rich Results Test lists the item without a
 * rich result; the markup is still valid schema.org.
 */
export function buildMobileApplicationSchema({
  locale,
  description,
}: {
  locale: string;
  description: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "MobileApplication",
    "@id": MOBILE_APP_SCHEMA_ID,
    name: APP_NAME,
    operatingSystem: "iOS, Android",
    applicationCategory: "TravelApplication",
    description,
    url: `${SITE_URL}/${locale}`,
    inLanguage: locale,
    downloadUrl: [APP_STORE_URL, PLAY_STORE_URL],
    installUrl: APP_STORE_URL,
    // The store listings as identity references, for search and AI engines.
    sameAs: [APP_STORE_URL, PLAY_STORE_URL],
    screenshot: `${SITE_URL}/images/og-image-tuggi.jpg`,
    featureList: APP_FEATURES,
    // Free to download (BR-MONETIZACAO-048: the passes are in-app purchases).
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    publisher: { "@id": ORGANIZATION_SCHEMA_ID },
  };
}
