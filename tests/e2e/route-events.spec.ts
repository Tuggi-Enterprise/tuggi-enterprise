import { test, expect, devices, type APIRequestContext } from "@playwright/test";
import { visitorHeaders } from "./visitor-headers";

/**
 * The event stops on the route page `/r/<slug>` (#1623, contract
 * `banco-para-app.md` Part 52, BR-ROTA-006 item 2.i, BR-EVENTO-010 items 3 and
 * 12). Served HTML only: the event arrives from the server, like the rest of
 * the page. Data: `ROUTE_WITH_EVENTS` in mock-supabase-server.mjs.
 *
 * The database drops the event that ended (BR-ROTA-006 2.i: "sai de toda leitura
 * do roteiro ... e página web"), so the page filters nothing: it shows what it
 * is given. The route that fell below two stops comes as `expired` and the page
 * already treats it as it treats any expired route.
 */

test.use({
  ...devices["iPhone 13"],
  browserName: "chromium",
  extraHTTPHeaders: { ...visitorHeaders(), "accept-language": "pt-BR,pt;q=0.9" },
});

async function html(request: APIRequestContext, path: string): Promise<string> {
  const response = await request.get(path, { maxRedirects: 0 });
  expect(response.status(), path).toBe(200);
  return response.text();
}

const cardOf = (body: string, name: string): string => {
  const start = body.indexOf(name);
  expect(start, `${name} is in the server HTML`).toBeGreaterThan(-1);
  const from = body.lastIndexOf('data-testid="tips-item"', start);
  return body.slice(from, body.indexOf("</article>", start));
};

test.describe("route page shows the event stops (#1623)", () => {
  test("BR-ROTA-006 2.i: the three event stops are in the server HTML, in the author's order", async ({ request }) => {
    const body = await html(request, "/r/roteiro-com-evento");
    expect(body).toContain('data-testid="route-events"');
    const order = ["Festival do Mar", "Roda de samba na praça", "Show na orla"].map((n) => body.indexOf(`>${n}<`));
    expect(order.every((i) => i > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  test("BR-EVENTO-010 item 3: with the author's earning the link is the offer's, sealed, and no ticket_url button", async ({ request }) => {
    const card = cardOf(await html(request, "/r/roteiro-com-evento"), "Festival do Mar");
    expect(card).toContain('href="https://ingressos.example.com/festival-do-mar?ref=autor"');
    expect(card).toMatch(/rel="sponsored nofollow noopener"/);
    expect(card).toContain("Publicidade · afiliado");
    expect(card).toContain("R$");
    expect(card).not.toContain('data-testid="tips-ticket-link"');
  });

  test("BR-EVENTO-010 item 2: without earning the link is the event's ticket_url, no seal", async ({ request }) => {
    const card = cardOf(await html(request, "/r/roteiro-com-evento"), "Show na orla");
    expect(card).toContain('href="https://bilheteria.example.com/show-na-orla"');
    expect(card).toContain('data-testid="tips-ticket-link"');
    expect(card).not.toContain("Publicidade");
    expect(card).not.toContain('data-testid="tips-offer"');
  });

  test("a free event says so, with the date in the venue's zone and no ticket button", async ({ request }) => {
    const card = cardOf(await html(request, "/r/roteiro-com-evento"), "Roda de samba na praça");
    expect(card).toContain("Gratuito");
    // 19:00Z in America/Sao_Paulo (UTC-3) is 16:00.
    expect(card).toMatch(/16:00/);
    expect(card).not.toContain("tips-ticket-link");
  });

  test("a route without event stops has no events section", async ({ request }) => {
    const body = await html(request, "/r/litoral-norte");
    expect(body).not.toContain('data-testid="route-events"');
  });

  test("BR-ROTA-006 2.i: a route that fell below two stops (expired) keeps the page the way expired routes are", async ({ request }) => {
    const body = await html(request, "/r/roteiro-vencido");
    expect(body).toContain('data-testid="route-available"');
  });
});
