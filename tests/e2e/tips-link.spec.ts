import { test, expect, devices, type APIRequestContext } from "@playwright/test";
import {
  categoryCounts,
  clipAtWord,
  eventCardState,
  filterTips,
  isEventEnded,
  isIndexable,
  parseTipCategory,
  settleTips,
  tipCategoryOf,
  tipPoiPath,
  whatsappUrlOf,
  type Tip,
} from "../../src/lib/tips-link";
import { tipsFixtureOf } from "../../src/lib/tips-link-fixture";
import { firstPhotoKeys, parseTipsPack } from "../../src/lib/tips-link-parse";
import { pageOwnsItsCapture, landingPageOf } from "../../src/lib/arrival-origin";
import { CONSENT_KEY } from "../../src/lib/consent";
import { visitorHeaders } from "./visitor-headers";

/**
 * The tips page — `tuggi.app/t/<slug>`, card #1615 (W6 of epic #1607).
 * BR-ROTA-014 (items 5, 6, 8 and 8.a), BR-ROTA-015, BR-EVENTO-010, BR-B2B-079,
 * BR-B2B-066 item 3.
 *
 * Two halves, like `route-link.spec.ts`: pure decisions of `src/lib/tips-link.ts`
 * run in Node, and the served HTML runs on Playwright's `request` against the
 * local fixture (`TUGGI_TIPS_FIXTURE=1`, set by `playwright.config.ts`). The
 * public read of the package (W3, #1610) is not wired yet, so this is the only
 * data the page has here.
 */

const IPHONE_UA = devices["iPhone 13"].userAgent;
const NOW = new Date("2027-01-10T12:00:00Z");

async function html(request: APIRequestContext, path: string, language = "pt-BR,pt;q=0.9") {
  const response = await request.get(path, {
    headers: { "user-agent": IPHONE_UA, "accept-language": language },
    maxRedirects: 0,
  });
  return { status: response.status(), body: await response.text() };
}

const count = (body: string, needle: string) => body.split(needle).length - 1;
const pkgOf = (slug: string, now = NOW) => {
  const lookup = tipsFixtureOf(slug, now);
  if (lookup.status !== "available") throw new Error(`fixture ${slug} is not available`);
  return lookup.package;
};

test.use({ extraHTTPHeaders: { ...visitorHeaders(), "accept-language": "pt-BR,pt;q=0.9" } });

test.describe("tips page /t/<slug>: decisions (#1615)", () => {
  test("BR-ROTA-014 item 6: the category comes from the anchor, and an offer wins", () => {
    const tips = pkgOf("dicas-cabo-frio").tips;
    expect(tips.map(tipCategoryOf)).toEqual(["places", "ads", "places", "events", "places", "misc", "ads"]);
    expect(categoryCounts(tips)).toEqual({ places: 3, events: 1, ads: 2, misc: 1 });
  });

  test("BR-ROTA-014 item 6: the filter keeps the author's order and never reorders", () => {
    const tips = pkgOf("dicas-cabo-frio").tips;
    expect(filterTips(tips, "places").map((t) => t.id)).toEqual(["t1", "t3", "t5"]);
    expect(filterTips(tips, null)).toHaveLength(7);
    expect(parseTipCategory("ads")).toBe("ads");
    expect(parseTipCategory("<script>")).toBeNull();
    expect(parseTipCategory(["events", "ads"])).toBe("events");
  });

  test("BR-EVENTO-010: an event is over from the instant it ends, decided by the clock given", () => {
    const end = { endsAt: "2027-01-10T12:00:00Z" };
    expect(isEventEnded(end, new Date("2027-01-10T11:59:59Z"))).toBe(false);
    expect(isEventEnded(end, new Date("2027-01-10T12:00:00Z"))).toBe(true);
  });

  test("BR-EVENTO-010 item 2 and BR-B2B-079: ended has no buttons, and with an offer only the offer's button stays", () => {
    const events = pkgOf("dicas-eventos").tips;
    const [paid, free, ended, withOffer] = events;
    const live = eventCardState(paid, NOW);
    expect(live.ticketUrl).toContain("https://ingressos.example.com/");
    expect(live.whatsappUrl).toBe("https://wa.me/5522999990000");
    expect(eventCardState(free, NOW)).toEqual({ ended: false, ticketUrl: null, whatsappUrl: null });
    expect(eventCardState(ended, NOW)).toEqual({ ended: true, ticketUrl: null, whatsappUrl: null });
    expect(eventCardState(withOffer, NOW)).toEqual({ ended: false, ticketUrl: null, whatsappUrl: null });
  });

  test("BR-EVENTO-010 item 2.c: only https and a real number leave the page", () => {
    const base = pkgOf("dicas-eventos").tips[0];
    const bad: Tip = {
      ...base,
      anchor: { ...(base.anchor as Extract<Tip["anchor"], { kind: "event" }>), ticketUrl: "javascript:alert(1)", ticketWhatsapp: "12" },
    };
    expect(eventCardState(bad, NOW)).toEqual({ ended: false, ticketUrl: null, whatsappUrl: null });
    expect(whatsappUrlOf("+55 (22) 99999-0000")).toBe("https://wa.me/5522999990000");
  });

  test("BR-B2B-079 item 2.b: an offer past its date is gone, with the item that carried only it", () => {
    const tips = pkgOf("dicas-eventos").tips;
    expect(tips.at(-1)?.offer).not.toBeNull();
    const settled = settleTips(tips, NOW);
    expect(settled.at(-1)?.offer).toBeNull();
    expect(tipCategoryOf(settled.at(-1)!)).toBe("places");
    const standalone = pkgOf("dicas-cabo-frio").tips.at(-1)!;
    const lapsed = { ...standalone, offer: { ...standalone.offer!, validUntil: "2027-01-09T00:00:00Z" } };
    expect(settleTips([standalone], NOW)).toHaveLength(1);
    expect(settleTips([lapsed], NOW)).toEqual([]);
  });

  test("BR-ROTA-014 item 8: only a catalogue point links to /poi/<id>", () => {
    const tips = pkgOf("dicas-cabo-frio").tips;
    expect(tipPoiPath(tips[0])).toBe("/poi/11111111-1111-4111-8111-111111111111");
    expect(tipPoiPath(tips[4])).toBeNull();
    expect(tipPoiPath(tips[5])).toBeNull();
    expect(tipPoiPath(tips[6])).toBeNull();
  });

  test("BR-ROTA-014 items 5 and 8.a: only a public package with a live version is indexable", () => {
    expect(isIndexable({ status: "available", package: pkgOf("dicas-cabo-frio") })).toBe(true);
    expect(isIndexable({ status: "available", package: pkgOf("dicas-so-com-link") })).toBe(false);
    expect(isIndexable({ status: "unavailable" })).toBe(false);
  });

  test("copy 4.3: the title is cut at 60 and the description at 155, at a whole word", () => {
    const long = "Cabo Frio: sete coisas que eu faria de novo se voltasse amanhã para a cidade, dicas de @marina.viaja";
    const cut = clipAtWord(long, 60);
    expect(cut.length).toBeLessThanOrEqual(60);
    expect(long.startsWith(cut)).toBe(true);
    expect(long[cut.length]).toBe(" ");
    expect(clipAtWord("curto", 60)).toBe("curto");
  });

  test("BR-B2B-066 item 3: /t/ owns its capture and lands as the route family", () => {
    expect(pageOwnsItsCapture("/t/x")).toBe(true);
    expect(pageOwnsItsCapture("/pt/t/x")).toBe(true);
    expect(landingPageOf("/t/x", "")).toBe("route");
  });
});

test.describe("tips page /t/<slug>: served HTML (#1615)", () => {
  test("BR-ROTA-014 item 8: the whole package is in the HTML, in the author's order, with the creator's credit", async ({ request }) => {
    const { status, body } = await html(request, "/t/dicas-cabo-frio");
    expect(status).toBe(200);
    expect(body).toContain("Cabo Frio: 7 coisas que eu faria de novo");
    expect(body).toMatch(/data-testid="tips-author"[\s\S]*Dicas de @marina\.viaja/);
    expect(count(body, 'data-testid="tips-item"')).toBe(7);
    const order = ["Forte São Mateus", "Passeio de barco", "Mercado do Peixe", "Festival de Verão", "Café do Canal", "Leve dinheiro vivo", "Chip de dados"];
    const at = order.map((name) => body.indexOf(name, body.indexOf('data-testid="tips-list"')));
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(at.every((n) => n > 0)).toBe(true);
    // The map has no line and no numbers, and there is one link per catalogue point.
    expect(count(body, 'data-testid="tips-poi-link"')).toBe(3);
    expect(body).toContain('href="/poi/11111111-1111-4111-8111-111111111111"');
    expect(body).not.toContain('href="/r/');
  });

  test("BR-ROTA-014 item 6: ?c= filters on the server, keeps the order and counts every chip", async ({ request }) => {
    const { body } = await html(request, "/t/dicas-cabo-frio?c=places");
    expect(count(body, 'data-testid="tips-item"')).toBe(3);
    expect(body).toMatch(/data-testid="tips-filter-places"[^>]*aria-current="true"|aria-current="true"[^>]*data-testid="tips-filter-places"/);
    expect(body).toMatch(/Mostrando 3 dicas/);
    expect(body.indexOf("Forte São Mateus")).toBeLessThan(body.indexOf("Mercado do Peixe"));
    expect(body).not.toContain("Leve dinheiro vivo</h3>");
    const all = await html(request, "/t/dicas-cabo-frio?c=lixo");
    expect(count(all.body, 'data-testid="tips-item"')).toBe(7);
  });

  test("BR-B2B-079 items 4 and 5: every offer shows the seal first, link offers are sponsored, nothing is narrated", async ({ request }) => {
    const { body } = await html(request, "/t/dicas-cabo-frio");
    expect(count(body, 'data-testid="tips-offer"')).toBe(2);
    expect(body).toContain("Publicidade · parceria paga");
    expect(body).toContain("Publicidade · afiliado");
    // The seal sits before the offer's own text.
    expect(body.indexOf("Publicidade · parceria paga")).toBeLessThan(body.indexOf("10% no passeio de barco"));
    expect(body).toMatch(/href="https:\/\/esim\.example\.com[^"]*"[^>]*rel="sponsored nofollow noopener"|rel="sponsored nofollow noopener"[^>]*href="https:\/\/esim\.example\.com/);
    // BR-B2B-079 item 4.d: the tie is declared on the offer that has it and only there, before the button.
    expect(count(body, 'data-testid="tips-label-tie"')).toBe(1);
    expect(body).toMatch(/data-testid="tips-label-tie"[^>]*>(<svg[^>]*><\/svg>|<svg[\s\S]*?<\/svg>)Publicidade · parceria paga · @marina\.viaja/);
    expect(body.indexOf('data-testid="tips-label-tie"')).toBeLessThan(body.indexOf("10% no passeio de barco"));
    expect(body).toContain("Algumas dicas trazem ofertas");
    expect(body).not.toMatch(/<audio|autoplay/i);
  });

  test("BR-ROTA-015 item 1.d: the city tip has no pin and no link, and the map says how many are off the map", async ({ request }) => {
    const { body } = await html(request, "/t/dicas-cabo-frio");
    expect(body).toContain("Vale para a cidade toda");
    expect(body).toMatch(/data-testid="tips-map-note"[\s\S]*2 dicas sem lugar no mapa/);
  });

  test("BR-EVENTO-010: the four event states, with the ended one decided at the opening", async ({ request }) => {
    const { body } = await html(request, "/t/dicas-eventos");
    expect(count(body, 'data-testid="tips-event"')).toBe(3);
    expect(count(body, 'data-testid="tips-event-ended"')).toBe(1);
    expect(body).toContain("Já aconteceu");
    // Paid, link and WhatsApp: both buttons, one note, the right rel.
    expect(body).toMatch(/rel="nofollow ugc noopener"/);
    expect(body).toContain("https://wa.me/5522999990000");
    expect(body).toContain("Gratuito");
    // Ended and offer cards carry no ticket button of the event: two tickets in all? only the live paid one.
    expect(count(body, 'data-testid="tips-ticket-link"')).toBe(1);
    expect(count(body, 'data-testid="tips-ticket-whatsapp"')).toBe(1);
    expect(count(body, 'data-testid="tips-ticket-note"')).toBe(1);
    expect(body).not.toContain("https://ingressos.example.com/regata");
    expect(body).not.toContain("https://ingressos.example.com/chorinho");
    // The offer of the fourth event is the only button it keeps.
    expect(body).toContain("https://afiliado.example.com/chorinho");
    // The expired offer is not shown, and its tip is still there as a place.
    expect(body).not.toContain("Caipirinha em dobro");
    expect(body).toContain("Quiosque do Zé");
  });

  test("BR-ROTA-014 item 8.a: no live version is HTTP 404, noindex, and says nothing of the package", async ({ request }) => {
    for (const slug of ["dicas-sem-versao", "nao-existe", "..%2Fetc"]) {
      const { status, body } = await html(request, `/t/${slug}`);
      expect(status, slug).toBe(404);
      expect(body, slug).toMatch(/<meta name="robots" content="noindex/);
      expect(body, slug).not.toContain("marina");
      expect(body, slug).not.toContain("Cabo Frio");
    }
  });

  test("BR-ROTA-014 item 8.a: the 404 page shows the short notice and the store, the same for every state", async ({ page }) => {
    // Next paints every 404 of the site in the browser (shell `__next_error__`), so the text is read after hydration.
    const seen: string[] = [];
    for (const slug of ["dicas-sem-versao", "outro-slug"]) {
      const response = await page.goto(`/t/${slug}?lang=pt`);
      expect(response?.status()).toBe(404);
      await expect(page.getByTestId("tips-unavailable")).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Não achamos estas dicas");
      await expect(page.getByTestId("route-store-app")).toBeVisible();
      seen.push((await page.getByTestId("tips-unavailable").innerText()).trim());
    }
    expect(seen[0]).toBe(seen[1]);
  });

  test("BR-B2B-080: an offer with a code shows the code, its label and its hint", async ({ request }) => {
    const { body } = await html(request, "/t/dicas-cabo-frio");
    expect(body).toContain("TUGGI10");
    expect(body).toContain("Código da oferta");
    expect(body).toContain("Diga ou digite este código ao usar a oferta.");
  });

  test("BR-ROTA-014 items 5 and 8: a public package is indexable, link_only is noindex, title and description from the copy", async ({ request }) => {
    const open = await html(request, "/t/dicas-cabo-frio");
    expect(open.body).toMatch(/<meta name="robots" content="index, follow"/);
    const title = open.body.match(/<title>([^<]*) \| TUGGI<\/title>/)?.[1] ?? "";
    expect(title.length).toBeGreaterThan(0);
    expect(title.length).toBeLessThanOrEqual(60);
    expect(title.endsWith(", dicas de @marina.viaja")).toBe(true);
    expect(open.body).toMatch(/<meta name="description" content="7 dicas de @marina\.viaja para a sua viagem/);
    const link = await html(request, "/t/dicas-so-com-link");
    expect(link.status).toBe(200);
    expect(link.body).toMatch(/<meta name="robots" content="noindex, nofollow"/);
  });

  test("DS-COPY-001: the page speaks the visitor's language and never promises the app opens the package", async ({ request }) => {
    for (const [lang, needle] of [["en", "Tips from @marina.viaja"], ["es", "Consejos de @marina.viaja"], ["it", "Consigli di @marina.viaja"]] as const) {
      const { body } = await html(request, "/t/dicas-cabo-frio", lang);
      expect(body, lang).toContain(needle);
    }
    const { body } = await html(request, "/t/dicas-cabo-frio");
    expect(body).not.toContain('data-testid="route-open-app"');
    expect(body).not.toContain("tuggi://");
  });

  test("BR-B2B-066 item 3: the store badge credits the creator like /r/ and sends no route to the app", async ({ request }) => {
    const { body } = await html(request, "/t/dicas-cabo-frio");
    expect(count(body, 'data-testid="route-store-app"')).toBe(1);
    expect(body).not.toContain("route_slug");
  });
});

test.describe("tips page /t/<slug>: in the browser (#1615)", () => {
  test("copy 4.4 and 4.5: the ticket, offer and filter clicks reach GA4 with their form", async ({ page, context }) => {
    // Nothing leaves the machine: every external host is answered empty.
    await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.fulfill({ status: 204, body: "" }));
    await page.addInitScript((key) => {
      window.localStorage.setItem(key, "true");
      // The tap runs its handlers; the link does not leave the page.
      window.addEventListener("click", (e) => {
        if ((e.target as Element | null)?.closest?.("a[href]")) e.preventDefault();
      }, true);
    }, CONSENT_KEY);
    // `sendGAEvent` queues `arguments`, whose first item is the object `{ event, ...params }`.
    const events = (name: string) =>
      page.evaluate(
        (eventName) =>
          ((window as unknown as { dataLayer?: ArrayLike<Record<string, unknown>>[] }).dataLayer ?? [])
            .map((entry) => entry[0])
            .filter((item) => item && typeof item === "object" && item.event === eventName)
            .map((item) => Object.fromEntries(Object.entries(item).filter(([key]) => key !== "event"))),
        name
      );

    await page.goto("/t/dicas-eventos?lang=pt");
    // A tap before hydration has no handler yet, and before gtag.js (mounted once the consent is read) no data layer.
    await page.waitForFunction(() => {
      const link = document.querySelector('[data-testid="tips-ticket-link"]');
      const layer = (window as unknown as { dataLayer?: unknown[] }).dataLayer ?? [];
      return !!link && Object.keys(link).some((key) => key.startsWith("__reactProps")) && layer.length > 0;
    });
    await page.getByTestId("tips-ticket-link").click();
    await expect.poll(async () => events("tips_ticket_click")).toEqual([{ form: "link" }]);
    await page.getByTestId("tips-ticket-whatsapp").click();
    await expect.poll(async () => (await events("tips_ticket_click")).map((e) => e.form)).toEqual(["link", "whatsapp"]);
    await page.getByTestId("tips-offer-link").click();
    await expect.poll(async () => events("tips_offer_click")).toEqual([{ form: "link" }]);
    await page.getByTestId("tips-filter-events").click();
    await expect.poll(async () => events("tips_filter_used")).toEqual([{ category: "events" }]);
  });
});


const POI = "11111111-1111-4111-8111-111111111111";
const row = (over: Record<string, unknown> = {}) => ({
  route_id: "r1",
  slug: "dicas-da-marina",
  route_kind: "tips",
  name: "Dicas de Cabo Frio",
  visibility: "public",
  region: "RJ",
  country: "BR",
  city: "Cabo Frio",
  author_partner_id: "0b9c2f3e-5d1a-4c6b-8e7f-2a3b4c5d6e7f",
  author: { handle: "marina.viaja", photo_url: "https://tuggi.app/@marina.viaja/photo?v=ab12" },
  ...over,
  items: [
    { ref: "i1", kind: "poi", category: "places", title: "Forte", description: "Vá ao fim da tarde.", attraction_id: POI, on_air: true, lat: -22.87, lng: -42.01, photo_keys: ["u/a.jpg", "u/b.jpg"] },
    {
      ref: "i2", kind: "annotation", category: "ads", title: "Passeio", description: "Saem de hora em hora.", lat: -22.88, lng: -42.02,
      offer: { offer_id: "o1", owner_kind: "creator", name: "10% no passeio", benefit: "10% de desconto.", seal: "affiliate", redeem_methods: ["spoken_code", "link"], code: "MARINA10", link_url: "https://loja.example.com/x", valid_until: "2027-06-01T00:00:00Z" },
      author_tie: true,
    },
    { ref: "i3", kind: "event", category: "events", title: "Festival", description: "Música na orla.", lat: -22.87, lng: -42.03,
      event: { name: "Festival de Verão", starts_at: "2027-01-20T20:00:00Z", ends_at: "2027-01-22T23:00:00Z", timezone: "America/Sao_Paulo", is_free: false, price_min: 80, price_max: 180, currency: "BRL", ticket_url: "https://ingressos.example.com/f", whatsapp: "5522999990000", venue_name: "Praia do Forte" } },
    { ref: "i4", kind: "offer", category: "ads", offer: { offer_id: "o2", owner_kind: "place", name: "Café grátis", benefit: "Um café na compra de um pão.", seal: "own_service", redeem_methods: ["verified_code", "call"], code: "CAFE1", phone: "+552299990000" } },
    { ref: "i5", kind: "city", category: "misc", title: "Cabo Frio", description: "Sal e mar." },
    { ref: "bad", kind: "event", title: "Sem data", event: { name: "x" } },
  ],
});

test.describe("tips page: the public read becomes the page's type (#1615)", () => {
  test("BR-ROTA-014 item 8.a: null, a route row and junk are the one unavailable answer", () => {
    for (const data of [null, undefined, "x", [], { ...row(), route_kind: "route" }, { ...row(), author: null }, { ...row(), name: "" }]) {
      expect(parseTipsPack(data).status).toBe("unavailable");
    }
  });

  test("BR-ROTA-014 item 5: public indexes and link_only leaves noindex", () => {
    expect(isIndexable(parseTipsPack(row()))).toBe(true);
    expect(isIndexable(parseTipsPack(row({ visibility: "link_only" })))).toBe(false);
    expect(isIndexable(parseTipsPack(row({ visibility: "anything" })))).toBe(false);
  });

  test("BR-ROTA-015: each anchor kind maps, an item with a broken event is dropped, the order is kept", () => {
    const lookup = parseTipsPack(row(), new Map([["u/a.jpg", "https://signed.example/a"]]));
    if (lookup.status !== "available") throw new Error("expected available");
    const tips = lookup.package.tips;
    expect(tips.map((t) => t.anchor.kind)).toEqual(["place", "place", "event", "standalone", "city"]);
    expect(tips.map(tipCategoryOf)).toEqual(["places", "ads", "events", "ads", "misc"]);
    expect(tips[0].photoUrl).toBe("https://signed.example/a");
    expect(tips[0].anchor).toMatchObject({ poiId: POI, hasStory: true });
    expect(lookup.package.creator).toMatchObject({ handle: "marina.viaja", photoPath: "/@marina.viaja/photo?v=ab12" });
  });

  test("BR-EVENTO-010 item 2: price range, ticket and WhatsApp reach the event", () => {
    const lookup = parseTipsPack(row());
    if (lookup.status !== "available") throw new Error("expected available");
    expect(lookup.package.tips[2].anchor).toMatchObject({
      pricing: { kind: "range", min: 80, max: 180, currency: "BRL" },
      ticketUrl: "https://ingressos.example.com/f",
      ticketWhatsapp: "5522999990000",
      venue: "Praia do Forte",
    });
  });

  test("BR-B2B-079 and BR-B2B-080: the code, the seal and the way to redeem come from the offer", () => {
    const lookup = parseTipsPack(row());
    if (lookup.status !== "available") throw new Error("expected available");
    const [, creatorOffer, , placeOffer] = lookup.package.tips.map((t) => t.offer);
    expect(creatorOffer).toMatchObject({ seal: "affiliate", code: "MARINA10", authorTie: true, redeem: { kind: "link", url: "https://loja.example.com/x" } });
    expect(placeOffer).toMatchObject({ seal: "place", code: "CAFE1", redeem: { kind: "call", phone: "+552299990000" } });
  });

  test("BR-B2B-079 item 4.d: the tie reaches the offer only when the author declared it", () => {
    const data = row();
    const lookup = parseTipsPack(data);
    if (lookup.status !== "available") throw new Error("expected available");
    expect(lookup.package.tips[1].offer?.authorTie).toBe(true);
    expect(lookup.package.tips[3].offer?.authorTie).toBe(false);
    (data.items[1] as Record<string, unknown>).author_tie = false;
    const none = parseTipsPack(data);
    if (none.status !== "available") throw new Error("expected available");
    expect(none.package.tips[1].offer?.authorTie).toBe(false);
  });

  test("BR-B2B-080 item 1.e: the owner's ready message goes into the wa.me link, encoded, and only when there is one", () => {
    expect(whatsappUrlOf("+55 22 99999-0000")).toBe("https://wa.me/5522999990000");
    expect(whatsappUrlOf("+55 22 99999-0000", "  ")).toBe("https://wa.me/5522999990000");
    expect(whatsappUrlOf("+55 22 99999-0000", "Olá, vim pelo Tuggi!\nQuero o café grátis & 10%"))
      .toBe("https://wa.me/5522999990000?text=Ol%C3%A1%2C%20vim%20pelo%20Tuggi!%0AQuero%20o%20caf%C3%A9%20gr%C3%A1tis%20%26%2010%25");
    expect(whatsappUrlOf("123", "oi")).toBeNull();
    const data = row();
    Object.assign(data.items[3].offer as Record<string, unknown>, { redeem_methods: ["whatsapp"], whatsapp: "5522999990000", whatsapp_message: "Oi, vim pelo Tuggi" });
    const lookup = parseTipsPack(data);
    if (lookup.status !== "available") throw new Error("expected available");
    expect(lookup.package.tips[3].offer?.redeem).toEqual({ kind: "whatsapp", phone: "5522999990000", message: "Oi, vim pelo Tuggi" });
    delete (data.items[3].offer as Record<string, unknown>).whatsapp_message;
    const bare = parseTipsPack(data);
    if (bare.status !== "available") throw new Error("expected available");
    expect(bare.package.tips[3].offer?.redeem).toMatchObject({ kind: "whatsapp", message: null });
  });

  test("BR-B2B-080: a code is shown only for a way that uses one", () => {
    const data = row();
    (data.items[1].offer as Record<string, unknown>).redeem_methods = ["link"];
    const lookup = parseTipsPack(data);
    if (lookup.status !== "available") throw new Error("expected available");
    expect(lookup.package.tips[1].offer?.code).toBeNull();
  });

  test("BR-ROTA-014 item 6: the first photo key of each item is signed once", () => {
    expect(firstPhotoKeys(row())).toEqual(["u/a.jpg"]);
    expect(firstPhotoKeys(null)).toEqual([]);
  });
});
