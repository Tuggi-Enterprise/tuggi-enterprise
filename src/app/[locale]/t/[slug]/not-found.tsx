import { getLocale } from "next-intl/server";
import { headers } from "next/headers";
import { TipsUnavailableView } from "@/components/blocks/TipsLinkView";

/**
 * The 404 of `/t/<slug>` (BR-ROTA-014 item 8.a, card #1615): a short "not
 * available" page with the store and the way to the app, and nothing of the
 * package. Next sends the 404 status and `noindex` itself.
 */
export default async function TipsNotFound() {
  const [locale, requestHeaders] = await Promise.all([getLocale(), headers()]);
  return <TipsUnavailableView userAgent={requestHeaders.get("user-agent")} locale={locale} />;
}
