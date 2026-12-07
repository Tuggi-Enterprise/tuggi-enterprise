/**
 * The body of every `<script type="application/ld+json">` of the site, and
 * the only place that writes it (#1485).
 *
 * `JSON.stringify` alone is not safe inside a script tag: a string that holds
 * `</script>` closes the tag, and what follows runs as HTML on the page. Some
 * of these blocks carry text a person typed (the name a creator gave her page,
 * a route title), so the `<` of every string goes out as its JSON escape. The
 * parsed value is the same; only the HTML parser stops seeing a tag. This is
 * the escape the Next.js guide prescribes (guides/json-ld).
 */
export function jsonLdHtml(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
