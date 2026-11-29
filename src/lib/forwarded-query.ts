export type PageQueryValues = Record<string, string | string[] | undefined>;
export type PageQuery = Promise<PageQueryValues>;

/**
 * The query of a visit, carried through a redirect of the shared doors
 * (`/@nome`, `/d/{slug}`, `/c/@nome`): `lang` and the `utm_*` the store links
 * and the visit count read (#1060, #1292). Never `k`: a kit scan is counted
 * under the name the QR carries, before the hop.
 */
export function forwardedQuery(query: PageQueryValues): string {
  const forwarded = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key === "k" || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) forwarded.append(key, item);
  }
  const search = forwarded.toString();
  return search ? `?${search}` : "";
}
