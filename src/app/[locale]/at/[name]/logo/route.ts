import { fetchPublicLogo } from "@/lib/public-page";
import { publicImageResponse } from "@/lib/public-image-response";

/**
 * `tuggi.app/@nome/logo` (#1574): the approved logo of the partner, by the
 * public @. The partner sheet of the app shows it when the account has no
 * photo; the database decides whose logo is public, `partner.public_logo_key`
 * (`fetchPublicLogo`). `middleware.ts` rewrites `/@nome/...` here like it does
 * the page and the photo. The `v` of the address only renews the cached copy
 * when the logo changes; this route does not read it.
 *
 * Same answers as the photo door (`publicImageResponse`): the bytes through
 * this server, one 404 for every name without an approved logo, a 503 while
 * the database does not answer (the function not deployed yet included).
 */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }): Promise<Response> {
  const { name } = await params;
  return publicImageResponse(() => fetchPublicLogo(name), "public logo");
}
