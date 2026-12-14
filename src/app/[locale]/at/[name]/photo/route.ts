import { fetchPublicPhoto } from "@/lib/public-page";
import { publicImageResponse } from "@/lib/public-image-response";

/**
 * `tuggi.app/@nome/photo`: the moderated photo of the account, by the public
 * @, for the two photos that are public: a creator with a page (BR-B2B-067
 * item 2.b) and a guide shown in "Parceiros" (BR-B2B-064 item 4.a). The
 * database decides which, `partner.public_photo_key` (`fetchPublicPhoto`).
 * `middleware.ts` rewrites `/@nome/...` here like it does the page.
 *
 * Every name that has no photo to show (no page, a client's page, another
 * spelling, a creator without a photo, a guide out of "Parceiros", an object
 * that could not be read) gets the one 404 of `publicImageResponse`, which
 * also keeps the bytes away from any storage address.
 */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }): Promise<Response> {
  const { name } = await params;
  return publicImageResponse(() => fetchPublicPhoto(name), "public photo");
}
