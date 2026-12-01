"use client";

import Script from "next/script";
import { useAudienceConsent } from "@/lib/useAudienceConsent";

export default function MicrosoftClarity({ id }: { id: string }) {
  // Only load Clarity once the audience switch of the cookie notice is on,
  // same as GA and Apollo, in every territory (BR-USUARIO-033, edge case of
  // the three trackers). Clarity sets third-party cookies (clarity.ms /
  // bing.com); loading it before consent both fails Lighthouse Best Practices
  // and is non-compliant (LGPD/GDPR). The attribution and origin switches do
  // not load it.
  const hasConsent = useAudienceConsent();

  if (!hasConsent) return null;

  return (
    <Script
      id="microsoft-clarity"
      strategy="afterInteractive"
      dangerouslySetInnerHTML={{
        __html: `
          (function(c,l,a,r,i,t,y){
              c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
              t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
              y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
          })(window, document, "clarity", "script", "${id}");
        `,
      }}
    />
  );
}
