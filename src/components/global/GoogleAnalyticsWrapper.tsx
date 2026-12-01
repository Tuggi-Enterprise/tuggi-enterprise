"use client";

import { GoogleAnalytics } from "@next/third-parties/google";
import { useAudienceConsent } from "@/lib/useAudienceConsent";

/**
 * gtag.js, only with the audience switch of the cookie notice on, in every
 * territory (BR-USUARIO-033, edge case of the three trackers). The attribution
 * and origin switches do not load it, and this switch opens nothing of theirs.
 */
export default function GoogleAnalyticsWrapper({ gaId }: { gaId: string }) {
  const hasConsent = useAudienceConsent();

  if (!hasConsent) return null;

  return <GoogleAnalytics gaId={gaId} />;
}
