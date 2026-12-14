import type { PublicImage } from "@/lib/public-page";

/**
 * The answer of the image doors of a public @, `tuggi.app/@nome/photo` and
 * `tuggi.app/@nome/logo`, one decision for both (BR-B2B-067 items 2.b and 5).
 *
 * The bytes come through this server so that nothing the visitor receives
 * names the storage: no bucket, no key, no account id, no signed URL. A
 * redirect to a signed URL would hand all of that over again.
 *
 * Every name without the image gets the one 404 below, so the door tells
 * nothing the page's own 404 does not (item 5). A database that did not answer
 * is a 503, never that 404. The image is kept for minutes only: a removed one
 * leaves on the next read of whoever names it, and a stored copy stays short.
 */
const PUBLIC_IMAGE_CACHE = "public, max-age=300";

function notFound(): Response {
  return new Response("Not found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

/** `what` names the door in the log only, never the key. */
export async function publicImageResponse(load: () => Promise<PublicImage | null>, what: string): Promise<Response> {
  let image;
  try {
    image = await load();
  } catch (err) {
    console.error(`${what}: the database did not answer`, err instanceof Error ? err.message : "unknown");
    return new Response("Unavailable", { status: 503, headers: { "cache-control": "no-store" } });
  }
  if (!image) return notFound();

  return new Response(image.bytes, {
    status: 200,
    headers: {
      "content-type": image.contentType,
      "cache-control": PUBLIC_IMAGE_CACHE,
      "x-content-type-options": "nosniff",
    },
  });
}
