import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { ShareLinkView, shareLinkMetadata } from "@/components/blocks/ShareLinkView";

/** `tuggi.app/place/<uuid>` — the share link of a card (#1572). Body and metadata in `ShareLinkView`. */
export const dynamic = "force-dynamic";

type Params = Promise<{ locale: string; id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, id } = await params;
  return shareLinkMetadata("place", locale, id);
}

export default async function ShareLinkPage({ params }: { params: Params }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return <ShareLinkView kind="place" id={id} />;
}
