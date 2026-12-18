import { UNAVAILABLE, type Tip, type TipsLookup, type TipsPackage } from "@/lib/tips-link";

/**
 * Local data for the tips page (#1615): development, captures and the e2e
 * suite. Reached only through `getTipsLookup` with `TUGGI_TIPS_FIXTURE=1`.
 * Dates are relative to `now`, so "ended" and "upcoming" never rot.
 *
 * Slugs:
 *  - `dicas-cabo-frio`: public, every kind of tip (the mockup `s01`).
 *  - `dicas-so-com-link`: `link_only`, one place (`noindex`).
 *  - `dicas-eventos`: the four event states of mockup `s04`, and an expired offer.
 *  - `dicas-sem-versao`: a package with no live version (the single 404).
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const iso = (ms: number) => new Date(ms).toISOString();

const CREATOR = {
  handle: "marina.viaja",
  photoPath: null,
  partnerId: "0b9c2f3e-5d1a-4c6b-8e7f-2a3b4c5d6e7f",
};

const POI_FORT = "11111111-1111-4111-8111-111111111111";
const POI_MARKET = "22222222-2222-4222-8222-222222222222";
const POI_PIER = "33333333-3333-4333-8333-333333333333";

function main(now: number): TipsPackage {
  const tips: Tip[] = [
    {
      id: "t1",
      text: "Vá no fim da tarde. A luz bate de lado nas muralhas e quase ninguém sobe até o alto.",
      photoUrl: null,
      anchor: { kind: "place", name: "Forte São Mateus", poiId: POI_FORT, hasStory: true, area: null },
      offer: null,
      position: { lat: -22.8794, lng: -42.0187 },
    },
    {
      id: "t2",
      text: "Saem de hora em hora. Sente do lado esquerdo para pegar o pôr do sol.",
      photoUrl: null,
      anchor: { kind: "place", name: "Passeio de barco pelo Canal do Itajuru", poiId: POI_PIER, hasStory: false, area: "Pier dos pescadores" },
      offer: {
        id: "o1",
        name: "10% no passeio de barco",
        benefit: "10% de desconto no passeio, de segunda a quinta.",
        instruction: "Vale de segunda a quinta. Diga o código ao embarcar.",
        validUntil: iso(now + 60 * DAY),
        seal: "paid",
        code: "TUGGI10",
        authorTie: false,
        redeem: { kind: "app" },
      },
      position: { lat: -22.8801, lng: -42.0233 },
    },
    {
      id: "t3",
      text: "Chegue antes das 11h. Depois dessa hora o peixe bom já acabou.",
      photoUrl: null,
      anchor: { kind: "place", name: "Mercado do Peixe", poiId: POI_MARKET, hasStory: true, area: null },
      offer: null,
      position: { lat: -22.8765, lng: -42.0211 },
    },
    {
      id: "t4",
      text: "Três noites de música na orla. Vale levar canga e ir a pé.",
      photoUrl: null,
      anchor: {
        kind: "event",
        poiId: null,
        name: "Festival de Verão",
        startsAt: iso(now + 10 * DAY),
        endsAt: iso(now + 12 * DAY),
        timeZone: "America/Sao_Paulo",
        venue: "Praia do Forte · Cabo Frio",
        pricing: { kind: "range", min: 80, max: 180, currency: "BRL" },
        ticketUrl: "https://ingressos.example.com/festival-de-verao",
        ticketWhatsapp: "5522999990000",
      },
      offer: null,
      position: { lat: -22.8772, lng: -42.0301 },
    },
    {
      id: "t5",
      text: "O melhor pão de queijo da cidade, em frente ao canal.",
      photoUrl: null,
      anchor: { kind: "place", name: "Café do Canal", poiId: null, hasStory: false, area: null },
      offer: null,
      position: { lat: -22.8811, lng: -42.0242 },
    },
    {
      id: "t6",
      text: "Metade dos quiosques da praia não aceita cartão.",
      photoUrl: null,
      anchor: { kind: "city", title: "Leve dinheiro vivo", cityName: "Cabo Frio" },
      offer: null,
      position: null,
    },
    {
      id: "t7",
      text: "Instale antes de viajar. Leva 2 minutos.",
      photoUrl: null,
      anchor: { kind: "standalone", title: "Chip de dados para a viagem" },
      offer: {
        id: "o2",
        name: "eSIM Brasil, 5 GB por 7 dias",
        benefit: "5 GB de internet por 7 dias, ativa assim que chega ao Brasil.",
        instruction: "Instale antes de viajar. Leva 2 minutos.",
        validUntil: null,
        seal: "affiliate",
        code: null,
        authorTie: false,
        redeem: { kind: "link", url: "https://esim.example.com/brasil?ref=marina" },
      },
      position: null,
    },
  ];
  return {
    slug: "dicas-cabo-frio",
    name: "Cabo Frio: 7 coisas que eu faria de novo",
    region: "Rio de Janeiro",
    country: "Brasil",
    visibility: "public",
    creator: CREATOR,
    tips,
  };
}

function events(now: number): TipsPackage {
  const base = (id: string, name: string, over: object, text: string, offer: Tip["offer"] = null): Tip => ({
    id,
    text,
    photoUrl: null,
    anchor: {
      kind: "event",
      poiId: null,
      name,
      startsAt: iso(now + 20 * DAY),
      endsAt: iso(now + 20 * DAY + 8 * HOUR),
      timeZone: "America/Sao_Paulo",
      venue: "Praça Porto Rotuno · Cabo Frio",
      pricing: { kind: "free" },
      ticketUrl: null,
      ticketWhatsapp: null,
      ...over,
    },
    offer,
    position: { lat: -22.88, lng: -42.02 },
  });
  return {
    slug: "dicas-eventos",
    name: "Eventos de Cabo Frio",
    region: "Rio de Janeiro",
    country: "Brasil",
    visibility: "public",
    creator: CREATOR,
    tips: [
      base("e1", "Festival de Verão", { pricing: { kind: "single", amount: 80, currency: "BRL" }, ticketUrl: "https://ingressos.example.com/fv", ticketWhatsapp: "5522999990000" }, "Três noites de música na orla."),
      base("e2", "Feira de Artesanato da Passagem", {}, "Mais de 40 artesãos na praça."),
      base(
        "e3",
        "Regata de Natal",
        {
          startsAt: iso(now - 3 * DAY - 4 * HOUR),
          endsAt: iso(now - 3 * DAY),
          pricing: { kind: "single", amount: 30, currency: "BRL" },
          ticketUrl: "https://ingressos.example.com/regata",
        },
        "Barcos enfeitados no canal, às 17h."
      ),
      base(
        "e4",
        "Noite do Chorinho no Canal",
        { pricing: { kind: "single", amount: 60, currency: "BRL" }, ticketUrl: "https://ingressos.example.com/chorinho" },
        "Chorinho ao vivo na beira do canal.",
        {
          id: "o3",
          name: "Ingresso da Noite do Chorinho",
          benefit: "Ingresso de R$ 60, vendido pelo organizador.",
          instruction: "A compra é no site do organizador. Eu ganho uma comissão.",
          validUntil: iso(now + 19 * DAY),
          seal: "affiliate",
          code: null,
          authorTie: false,
          redeem: { kind: "link", url: "https://afiliado.example.com/chorinho" },
        }
      ),
      {
        id: "e5",
        text: "Oferta que já venceu.",
        photoUrl: null,
        anchor: { kind: "place", name: "Quiosque do Zé", poiId: null, hasStory: false, area: null },
        offer: {
          id: "o4",
          name: "Caipirinha em dobro",
          benefit: "Duas pelo preço de uma.",
          instruction: null,
          validUntil: iso(now - DAY),
          seal: "own",
          code: null,
          authorTie: false,
          redeem: { kind: "link", url: "https://ze.example.com" },
        },
        position: { lat: -22.8821, lng: -42.0251 },
      },
    ],
  };
}

export function tipsFixtureOf(slug: string, now: Date): TipsLookup {
  const at = now.getTime();
  switch (slug) {
    case "dicas-cabo-frio":
      return { status: "available", package: main(at) };
    case "dicas-eventos":
      return { status: "available", package: events(at) };
    case "dicas-so-com-link": {
      const pkg = main(at);
      return { status: "available", package: { ...pkg, slug, visibility: "link_only", tips: pkg.tips.slice(0, 1) } };
    }
    default:
      return UNAVAILABLE;
  }
}
