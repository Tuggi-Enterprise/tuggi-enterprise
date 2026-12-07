import createNextIntlPlugin from 'next-intl/plugin';
import type { NextConfig } from "next";
import { getStorageHost, STORAGE_PUBLIC_PATH, STORAGE_SIGNED_PATH } from "./src/lib/storage";
import { PARTNER_LOGO_BUCKET } from "./src/lib/partner-brand";
import { LOCALES } from "./src/i18n/locales";
import { EXTERNAL_ROUTES, localizedPathname, movedRedirects } from "./src/i18n/pathnames";
import { tourRedirects } from "./src/lib/routes";

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// Partner logos (partner.clients.avatar_url) are the only remote images the site
// renders. next/image rejects every host absent from this allowlist with a 400,
// so the list is also the guard on a column an admin types by hand in the CMS.
// Host derived from SUPABASE_URL — see src/lib/storage.ts, which the runtime
// side reads too. Empty list when the env var is missing: no allowlist is the
// safe answer, and no partner logo renders (the fallback layout, already the
// common case).
const storageHost = getStorageHost();

const nextConfig: NextConfig = {
  /* config options here */
  // Lets a build opt out of the shared `.next/`. `next dev` and `next build`
  // both own that directory, so building while a dev server is up on 3000
  // swaps its chunks out mid-flight and nothing hydrates any more. The e2e
  // suite sets this (see playwright.config.ts); production leaves it unset.
  distDir: process.env.TUGGI_DIST_DIR || ".next",
  reactCompiler: false,
  images: {
    // The e2e build only (playwright.config.ts). Production does not run
    // Next's optimizer: OpenNext hands `/_next/image` to the Cloudflare Images
    // binding (wrangler "images"). Next 16.1.6's own one, under `next start`,
    // never answers a size again once the first request for it was aborted
    // mid-resize, and a test that closes its page while a lazy screenshot
    // loads leaves the next test's home waiting on "load" forever (#1476).
    unoptimized: process.env.TUGGI_IMAGES_UNOPTIMIZED === "1",
    remotePatterns: storageHost
      ? [
          {
            protocol: "https",
            hostname: storageHost,
            // `search` stays unset (Next implies `**`) on purpose: a cache-busting
            // query on our own object must not turn a partner logo into a 400.
            pathname: `${STORAGE_PUBLIC_PATH}**`,
          },
          {
            // The approved partner logo (#1254) is a signed URL of a private
            // bucket: only that bucket's signed objects, with their token.
            protocol: "https",
            hostname: storageHost,
            pathname: `${STORAGE_SIGNED_PATH}${PARTNER_LOGO_BUCKET}/**`,
          },
        ]
      : [],
  },
  // 301 (Moved Permanently) redirects for old indexed URLs so SEO equity
  // transfers and nobody hits a 404. (Runs before the next-intl middleware.)
  async redirects() {
    // Legal pages moved under /trust-center/ — keep the old URLs alive (some
    // are linked from the App Store / Play Store listings).
    const LEGAL: [string, string][] = [
      ["terms-of-use", "trust-center/terms-of-use"],
      ["privacy-policy", "trust-center/privacy-policy"],
      ["accessibility", "trust-center/accessibility"],
      ["data-deletion", "trust-center/data-deletion"],
      ["security-sla", "trust-center/security-sla"],
      ["terms", "trust-center/terms-of-use"],
      ["privacy", "trust-center/privacy-policy"],
    ];

    // Routes that moved or left (src/i18n/pathnames.ts, MOVED_ROUTES). The
    // sources and destinations are derived from the route map per locale, so a
    // slug is never typed twice. 301, not 302/307, because the old URLs are
    // indexed and may sit in material already sent to a prospect.
    const MOVED = movedRedirects().map((rule) => ({ ...rule, statusCode: 301 as const }));

    // Tour pages (src/lib/routes.ts, tourRedirects, #1472): the Portuguese slug
    // under /en, /es and /it goes to the slug of that locale, and every slug a
    // rename left behind goes to the current one. Derived from the snapshot.
    const TOURS = tourRedirects().map((rule) => ({ ...rule, statusCode: 301 as const }));

    // Routes whose page left for another product (src/i18n/pathnames.ts,
    // EXTERNAL_ROUTES): every public slug, with and without the locale prefix,
    // leaves in one hop. The un-prefixed form is there because the middleware
    // would otherwise send `/parcerias` to `/pt/parcerias` first. The whole
    // subtree leaves too (`/pt/parcerias/proposta`): the page is gone, and the
    // portal is the one address for a partner (operator, 2026-10-21, #990).
    const EXTERNAL = EXTERNAL_ROUTES.flatMap(({ from, to }) => {
      const slugs = LOCALES.map((locale) => [locale, localizedPathname(locale, from)] as const);
      const prefixed = slugs.map(([locale, slug]) => `/${locale}${slug}`);
      const bare = [...new Set(slugs.map(([, slug]) => slug))];
      return [...prefixed, ...bare].flatMap((source) =>
        [source, `${source}/:path*`].map((pattern) => ({
          source: pattern,
          destination: to,
          statusCode: 301 as const,
        })),
      );
    });

    return [
      // Unified Portuguese locale (pt-br / pt-pt → pt).
      { source: "/pt-br", destination: "/pt", statusCode: 301 },
      { source: "/pt-pt", destination: "/pt", statusCode: 301 },
      { source: "/pt-br/:path*", destination: "/pt/:path*", statusCode: 301 },
      { source: "/pt-pt/:path*", destination: "/pt/:path*", statusCode: 301 },

      // Old legal URLs → /trust-center/ (per-locale + un-prefixed → /en canonical).
      ...LEGAL.flatMap(([from, to]) => [
        {
          source: `/:locale(en|es|pt|it)/${from}`,
          destination: `/:locale/${to}`,
          statusCode: 301 as const,
        },
        { source: `/${from}`, destination: `/en/${to}`, statusCode: 301 as const },
      ]),

      ...MOVED,
      ...TOURS,
      ...EXTERNAL,
    ];
  },
};

export default withNextIntl(nextConfig);
