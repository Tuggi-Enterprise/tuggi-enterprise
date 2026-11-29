import type { Metadata } from "next";
import { permanentRedirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { getReferralInvite } from "@/lib/referral";
import { forwardedQuery, type PageQuery } from "@/lib/forwarded-query";
import { ReferralInviteView, inviteMetadata } from "@/components/blocks/ReferralInviteView";

/**
 * `tuggi.app/c/<code>` — the invite page with the code that came in the link,
 * cards #840 and #1135, BR-MONETIZACAO-085 item 2.b.
 *
 * `tuggi.app/c/@nome`, the invite link emitted from 2026-11-08 to 2026-11-28,
 * resolves for good through the one resolver of `/@nome`, with the same result
 * (BR-MONETIZACAO-085 item 2.a, BR-B2B-037 item 2, #1333): a permanent hop
 * before any read, carrying the query of the visit. `/c/<code>` is not an entry
 * of that resolver, and a code is never turned into somebody's @ or page.
 *
 * Rendered per request and never cached: whether a code is valid is the
 * database's answer at the time of the visit, and the preview depends on the
 * user agent. Like `/d/<slug>`, the URL carries no locale: `middleware.ts`
 * rewrites `/c/<code>` to `/<locale>/c/<code>` from the visitor's language.
 */
export const dynamic = "force-dynamic";

type Params = Promise<{ locale: string; code: string }>;

/** The name of a segment that carries an explicit `@`, without it, or null. */
function explicitNameOf(segment: string): string | null {
  try {
    const decoded = decodeURIComponent(segment).trim();
    return decoded.startsWith("@") ? decoded.slice(1) : null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, code } = await params;
  // An @ is the permanent hop below: nothing is looked up for it, not even for the tags.
  if (explicitNameOf(code) !== null) return {};
  return inviteMetadata(locale, await getReferralInvite(code));
}

export default async function ReferralInvitePage({ params, searchParams }: { params: Params; searchParams: PageQuery }) {
  const { locale, code } = await params;
  const name = explicitNameOf(code);
  if (name !== null) permanentRedirect(`/@${encodeURIComponent(name)}${forwardedQuery(await searchParams)}`);

  setRequestLocale(locale);
  return <ReferralInviteView invite={await getReferralInvite(code)} />;
}
