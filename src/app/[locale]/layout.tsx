import { GoogleAnalytics } from "@next/third-parties/google";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { notFound } from "next/navigation";
import { ReactNode } from "react";
import { Inter } from "next/font/google";
import { Viewport } from "next";
import { GlobalHeader } from "@/components/global/GlobalHeader";
import { FatFooter } from "@/components/global/FatFooter";
import MicrosoftClarity from "@/components/global/MicrosoftClarity";
import GoogleAnalyticsWrapper from "@/components/global/GoogleAnalyticsWrapper";
import ApolloTracker from "@/components/global/ApolloTracker";
import { CookieBanner } from "@/components/global/CookieBanner";
import { AttributionGateProvider } from "@/components/global/AttributionGateProvider";
import { AttributionIpComplement } from "@/components/global/AttributionIpComplement";
import { VisitCapture } from "@/components/global/VisitCapture";
import { JsonLd } from "@/components/global/JsonLd";
import { buildAlternates } from "@/lib/seo";
import "@/app/globals.css";
import { PRODUCT_FACTS } from "@/lib/product-facts";

const inter = Inter({ subsets: ["latin"], display: "swap" });

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export const viewport: Viewport = {
  themeColor: "#0B1220",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "Metadata" });
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://www.tuggi.app";
  
  return {
    title: {
      template: "%s | TUGGI",
      default: t("rootTitle"),
    },
    description: t("rootDescription", PRODUCT_FACTS),
    metadataBase: new URL(baseUrl),
    alternates: buildAlternates(locale),
    icons: {
      icon: [
        { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
        { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      ],
      apple: [
        { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
      ],
    },
    manifest: "/site.webmanifest",
  };
}

export default async function RootLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!routing.locales.includes(locale as typeof routing.locales[number])) {
    notFound();
  }

  setRequestLocale(locale);

  const messages = await getMessages();
  // The skip link sits outside NextIntlClientProvider on purpose — it has to be
  // the first focusable element in the document (WCAG 2.2 SC 2.4.1), so it is
  // read on the server instead of through useTranslations.
  const tA11y = await getTranslations({ locale, namespace: "A11y" });

  return (
    <html lang={locale} className={inter.className}>
      <body className="bg-white text-[#0B1220] antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-[100] focus:px-6 focus:py-3 focus:bg-tuggi-primary focus:text-tuggi-dark focus:font-bold focus:rounded-xl focus:shadow-2xl focus:outline-none focus:ring-2 focus:ring-white focus:ring-offset-2"
        >
          {tA11y("skipToContent")}
        </a>
        <NextIntlClientProvider messages={messages} locale={locale}>
          {/* Wraps everything that can carry a store CTA — BR-USUARIO-033.
              The verdict of the gate is asked once per page load from here, so
              it is in hand before the tourist taps; a CTA rendered outside this
              boundary still reads the closed answer (see the provider). The
              children stay server components: they are passed as a prop. */}
          <AttributionGateProvider>
            {/* Completes an already-captured click with this browser's IPv4 —
                BR-B2B-002, contract §4. Renders nothing; it is here rather than
                on the partner page because the browser it exists for is the one
                that comes back through any OTHER page. Inside the provider on
                purpose: the id it reads is gated by it. */}
            <AttributionIpComplement />
            {/* The visit of a load from outside the site (#1370): one row with
                its origin, through the same gate as every capture. */}
            <VisitCapture />
            <GlobalHeader currentLocale={locale} />
            {/* tabIndex -1: also where the cookie notice puts the focus after
                an answer that does not reload (spec of #1374, §3). */}
            <main id="main-content" tabIndex={-1} className="min-h-screen bg-tuggi-bg outline-none">
              {children}
            </main>
            <FatFooter />
            <CookieBanner />
          </AttributionGateProvider>
          <JsonLd locale={locale} />
        </NextIntlClientProvider>
        <GoogleAnalyticsWrapper gaId="G-LFFNJDG7TJ" />
        <ApolloTracker appId="69a093d7a5444f000d2d36d6" />
        <MicrosoftClarity id="vmjex394bg" />
      </body>
    </html>
  );
}
