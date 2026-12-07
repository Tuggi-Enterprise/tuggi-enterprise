import { getTranslations } from "next-intl/server";
import { buildMobileApplicationSchema } from "@/lib/mobile-app-schema";
import { jsonLdHtml } from "@/lib/json-ld";

/** The app's `MobileApplication` JSON-LD (#1472). Mounted by the home; see src/lib/mobile-app-schema.ts. */
export async function MobileAppJsonLd({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: "Metadata" });
  const schema = buildMobileApplicationSchema({ locale, description: t("homeDescription") });
  return (
    <script
      type="application/ld+json"
      data-schema="mobile-application"
      dangerouslySetInnerHTML={{ __html: jsonLdHtml(schema) }}
    />
  );
}
