import type { Metadata } from "next";
import Image from "next/image";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { invitePath, invitePlayStoreUrl, type ReferralInvite } from "@/lib/referral";
import { PRODUCT_FACTS } from "@/lib/product-facts";
import { buildTwitterCard } from "@/lib/seo";
import { SITE_URL } from "@/lib/app-meta";
import { storePlatformOf } from "@/lib/store-platform";
import { ReferralCopyCode, ReferralStoreBadges } from "@/components/blocks/ReferralInviteClient";
import { AppPreview, AppPreviewQr } from "@/components/blocks/AppPreview";

const OG_IMAGE = "/images/og-image-tuggi.jpg";

/**
 * The tags of the invite page, by either door (`/c/<code>`, `/@nome`). The
 * preview WhatsApp draws from them is the first thing the friend sees; the
 * inactive variant says nothing about the code or the inviter. Always out of
 * the index (#840 item 7, BR-B2B-037 item 6.d): one page per @ or code is an
 * unbounded set of thin URLs.
 */
export async function inviteMetadata(locale: string, invite: ReferralInvite): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "Referral" });
  const shown = invite.status === "shown" ? invite : null;
  const title = shown ? t("metaTitle", { nickname: shown.nickname }) : t("inactiveTitle");
  const description = shown ? t("lead") : t("metaDescInactive");
  const url = shown ? `${SITE_URL}${invitePath(shown)}` : undefined;

  return {
    // Bare: the root layout's title template appends the brand.
    title,
    description,
    robots: { index: false, follow: false },
    // The whole key, so the locale root and the hreflang set of the layout do
    // not leak in: the invite is its own address, and a dead one has none.
    alternates: { canonical: shown ? invitePath(shown) : null },
    openGraph: {
      title,
      description,
      ...(url ? { url } : {}),
      siteName: "TUGGI",
      type: "website",
      images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: "TUGGI" }],
    },
    twitter: buildTwitterCard({ title, description, image: OG_IMAGE }),
  };
}

/**
 * The invite page — BR-MONETIZACAO-085 item 2.b, cards #840, #1135 and #1333.
 * It shows who invited (the @ only, BR-USUARIO-042), the @ or the code with a
 * Copy button, the stores and the preview of what happens in the app
 * (DS-COMPONENTE-117). The link itself is not an attribution: the invite
 * the friend confirms in the app is (#836 item 1). The page records its click
 * for the app to suggest the @ (#1365, `useInviteClick`), and it credits no
 * partner (BR-B2B-037 items 6.b and 6.c).
 *
 * The only thing it may say to the friend is "join @fulano's caravan"
 * (BR-MONETIZACAO-085, ceiling 1): no hours, no gain, of anybody.
 */
export async function ReferralInviteView({ invite }: { invite: ReferralInvite }) {
  const t = await getTranslations("Referral");
  const shown = invite.status === "shown" ? invite : null;
  // Decides what the page shows, never what goes to the pasteboard.
  const platform = storePlatformOf((await headers()).get("user-agent"));
  const onComputer = platform === "other";

  const badges = (
    <ReferralStoreBadges
      shared={shown?.shared}
      playStoreUrl={invitePlayStoreUrl(shown?.shared)}
      compact={Boolean(shown) && onComputer}
    />
  );

  return (
    <div className="px-5 pt-10 pb-16">
      <div className="max-w-md mx-auto flex flex-col items-center text-center">
        {shown ? (
          <section
            data-testid="referral-valid"
            aria-labelledby="referral-title"
            className="w-full flex flex-col items-center gap-4"
          >
            <h1
              id="referral-title"
              className="text-3xl sm:text-4xl font-extrabold text-tuggi-dark tracking-tight leading-tight break-words"
            >
              {t("invitedBy", { nickname: shown.nickname })}
            </h1>
            <p className="text-lg text-tuggi-slate leading-relaxed">{t("lead")}</p>
            <ReferralCopyCode shared={shown.shared} via={shown.via} />
            <p className="text-sm text-tuggi-slate leading-relaxed">{t("pasteWithin", PRODUCT_FACTS)}</p>
          </section>
        ) : (
          <section data-testid="referral-inactive" aria-labelledby="referral-title" className="w-full">
            <h1
              id="referral-title"
              className="text-3xl sm:text-4xl font-extrabold text-tuggi-dark tracking-tight leading-tight"
            >
              {t("inactiveTitle")}
            </h1>
          </section>
        )}

        <section
          data-testid="referral-stores"
          aria-labelledby="referral-stores-title"
          className="w-full mt-10 flex flex-col items-center gap-4"
        >
          <h2 id="referral-stores-title" className="text-base font-bold text-tuggi-dark">
            {shown ? t("getAppAfterCode") : t("getApp")}
          </h2>
          {/* On a computer the QR takes the badges' place and they go under it,
              smaller (DS-COMPONENTE-117): the phone is where the app goes. */}
          {shown && onComputer && <AppPreviewQr url={`${SITE_URL}${invitePath(shown)}`} />}
          {badges}
        </section>

        {/* The preview replaces the old "how it works" steps, which promised
            the friend hours (ceiling 1). No invite, no preview. */}
        {shown && (
          <div className="w-full mt-12">
            <AppPreview platform={platform} invite={{ kind: "friend", nickname: shown.nickname, shared: shown.shared }} />
          </div>
        )}

        <div className="w-full mt-10 rounded-3xl overflow-hidden border border-tuggi-border aspect-[4/3] relative">
          <Image
            src="/images/app/home-map.jpg"
            alt={t("mapAlt")}
            fill
            sizes="(max-width: 448px) 100vw, 448px"
            className="object-cover object-[center_40%]"
          />
        </div>
      </div>
    </div>
  );
}
