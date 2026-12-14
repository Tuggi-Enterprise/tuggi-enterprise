import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { headers } from "next/headers";
import { APP_STORE_ID } from "@/lib/app-meta";
import { isShareId, shareAppSchemeUrl, type ShareKind } from "@/lib/share-link";
import { RouteOpenAppButton, RouteStoreBadge } from "@/components/blocks/RouteLinkClient";
import { storePlatformOf } from "@/lib/store-platform";

/**
 * The page of the card share link — `tuggi.app/poi/<uuid>`, `/place/<uuid>`,
 * `/event/<uuid>` (card #1572, contract `docs/contracts/link-da-ficha.md`).
 * One component for the three kinds. Derived from `RouteLinkView`: with the
 * app installed the OS opens the app (AASA and App Links claim the paths);
 * this page is for whoever has no app, or pasted the link in the address bar.
 *
 * No database read in this version (operator, 2026-12-14): the name of the
 * place travels in the text of the shared message, not here. An id that is not
 * a UUID gets the same page with the store only.
 */

const H1 = "text-3xl sm:text-4xl font-extrabold text-tuggi-dark tracking-tight leading-tight";

export async function shareLinkMetadata(kind: ShareKind, locale: string, id: string): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "ShareLink" });
  const title = t("title");
  const description = t(`metaDesc.${kind}`);
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, siteName: "TUGGI", type: "website" },
    twitter: { card: "summary", title, description },
    // Safari's Smart App Banner: "Open" with the app installed, "Get" without it.
    itunes: {
      appId: APP_STORE_ID,
      ...(isShareId(id) ? { appArgument: `https://tuggi.app/${kind}/${id}` } : {}),
    },
  };
}

export async function ShareLinkView({ kind, id }: { kind: ShareKind; id: string }) {
  const t = await getTranslations("ShareLink");
  const tRoute = await getTranslations("RouteLink");
  const platform = storePlatformOf((await headers()).get("user-agent"));
  const valid = isShareId(id);
  const placement = "share_link";

  return (
    <div className="px-5 pt-10 pb-16">
      <div className="max-w-md mx-auto flex flex-col items-center text-center">
        <section
          data-testid={valid ? "share-valid" : "share-invalid"}
          aria-labelledby="share-title"
          className="w-full flex flex-col items-center gap-3"
        >
          {valid ? <p className="text-sm font-bold text-tuggi-slate">{t(`eyebrow.${kind}`)}</p> : null}
          <h1 id="share-title" className={H1}>
            {t("title")}
          </h1>
          <p className="text-lg text-tuggi-slate leading-relaxed">{t(valid ? `lead.${kind}` : "lead.invalid")}</p>
        </section>

        <section
          data-testid="share-stores"
          aria-labelledby="share-stores-title"
          className="w-full mt-8 flex flex-col items-center gap-3"
        >
          {valid && platform !== "other" ? (
            // Phone only; a desktop has no app to open.
            <div className="w-full mb-5">
              <RouteOpenAppButton href={shareAppSchemeUrl(kind, id)} placement={placement} />
            </div>
          ) : null}
          <h2 id="share-stores-title" className="text-base font-bold text-tuggi-dark">
            {valid ? t("storeHeading") : tRoute("getApp")}
          </h2>
          <RouteStoreBadge platform={platform} placement={placement} />
        </section>
      </div>
    </div>
  );
}
