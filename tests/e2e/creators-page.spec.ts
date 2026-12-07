import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { CREATORS_FAQ_COUNT, CREATORS_PAGE_PUBLISHED } from "../../src/lib/creators-page";

/**
 * The creators page (#1477, spec-site-home-e-criadores-2026-12 §5) and its one
 * switch. BR-B2B-075 item 7: the page goes public only with the route import
 * live; before that it lived off the menu, the footer and the sitemap. The
 * switch is on since 2026-12-07, and the page says what item 6 allows about
 * the import.
 *
 * The switch tests read the constant and assert the state it promises, so the
 * same file proves either state with nothing else to edit.
 */

const LOCALES = ["pt", "en", "es", "it"] as const;
const SLUG: Record<(typeof LOCALES)[number], string> = {
  pt: "/pt/criadores",
  en: "/en/creators",
  es: "/es/creadores",
  it: "/it/creator",
};

type Messages = Record<string, unknown>;
function messagesFor(locale: string): Messages {
  return JSON.parse(readFileSync(path.join(__dirname, `../../src/messages/${locale}.json`), "utf8"));
}
function flat(node: unknown, prefix = ""): [string, string][] {
  if (typeof node === "string") return [[prefix, node]];
  if (!node || typeof node !== "object") return [];
  return Object.entries(node).flatMap(([key, value]) => flat(value, prefix ? `${prefix}.${key}` : key));
}
/** Every string the creators page publishes, the door on the home and the menu and footer lines included. */
function creatorStrings(locale: string): [string, string][] {
  return flat(messagesFor(locale)).filter(
    ([key]) =>
      key.startsWith("Creators.") ||
      key.startsWith("Home.CreatorsDoor.") ||
      key.startsWith("Metadata.creators") ||
      key === "Header.navCreators" ||
      key === "Footer.creators",
  );
}

test.describe("#1477: the page answers at its four slugs", () => {
  for (const locale of LOCALES) {
    test(`${SLUG[locale]} serves every word in the HTML, the FAQ answers included`, async ({ request }) => {
      const response = await request.get(SLUG[locale]);
      expect(response.status()).toBe(200);
      const html = await response.text();
      const visible = visibleText(html);
      const messages = messagesFor(locale) as { Creators: Record<string, Record<string, string>> };
      for (let i = 1; i <= CREATORS_FAQ_COUNT; i++) {
        expect(visible).toContain(messages.Creators.FAQ[`q${i}`]);
        expect(visible).toContain(messages.Creators.FAQ[`a${i}`]);
      }
      // Where to tap once the app is open: the store link cannot open the request itself.
      expect(visible).toContain(messages.Creators.Steps.s1HowTo);

      const faq = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
        .map((match) => JSON.parse(match[1]))
        .find((schema) => schema["@type"] === "FAQPage");
      expect(faq.mainEntity).toHaveLength(CREATORS_FAQ_COUNT);
    });

    test(`BR-B2B-075 item 6: ${SLUG[locale]} tells the import, drawn and in the three doors`, async ({ page }) => {
      await page.goto(SLUG[locale]);
      const messages = messagesFor(locale) as { Creators: Record<string, Record<string, string>> };
      const { Hero, Doors } = messages.Creators;
      const hero = page.locator('[data-block="creators-hero"]');
      await expect(hero).toContainText(Hero.lead);
      // The drawing is hidden from screen readers, which read one sentence instead.
      const drawing = hero.locator("[data-creators-illustration]");
      await expect(drawing.locator("figcaption")).toHaveText(Hero.illustrationA11y);
      await expect(drawing.locator('[aria-hidden="true"]').first()).toContainText(Hero.badge);
      const doors = page.locator('[data-block="creators-doors"] [data-creators-door]');
      await expect(doors).toHaveCount(3);
      await expect(doors.nth(0)).toContainText(Doors.linkTitle);
      await expect(doors.nth(1)).toContainText(Doors.textTitle);
      await expect(doors.nth(2)).toContainText(Doors.fileTitle);
      await expect(page.locator('[data-block="creators-doors"]')).toContainText(Doors.minutes);
    });
  }

  test("the four buttons lead to the store link, each with its own placement", async ({ request }) => {
    const html = await (await request.get(SLUG.pt)).text();
    for (const placement of ["creators_hero", "creators_doors", "creators_showcase", "creators_final"]) {
      expect(html).toMatch(new RegExp(`href="/d/tuggi"[^>]*data-download-cta="${placement}"`));
    }
  });
});

test.describe("#1477 operator adjustment: the audiences beside the questions, as on the home", () => {
  test("at 1440 px the audiences sit left of the questions, aligned by the top, the cards stacked", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(SLUG.pt);
    // One frame for every box: images above still loading move the row between reads.
    const { audiences, faq, cards } = await page.evaluate(() => {
      const box = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      };
      const row = document.querySelector('[data-block="creators-audiences-faq"]')!;
      return {
        audiences: box(row.querySelector('[data-block="creators-audiences"]')!),
        faq: box(row.querySelector('[data-block="faq"]')!),
        cards: [...row.querySelectorAll('[data-block="creators-audiences"] h3')].map((h) => box(h.parentElement!)),
      };
    });
    expect(audiences.x + audiences.width).toBeLessThanOrEqual(faq.x);
    expect(Math.abs(audiences.y - faq.y)).toBeLessThanOrEqual(2);
    expect(cards).toHaveLength(3);
    for (let i = 1; i < cards.length; i++) {
      expect(cards[i].x).toBe(cards[0].x);
      expect(cards[i].y).toBeGreaterThan(cards[i - 1].y + cards[i - 1].height - 1);
    }
  });

  test("at 390 px the audiences come first and the questions after", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(SLUG.pt);
    const audiences = (await page.locator('[data-block="creators-audiences"]').boundingBox())!;
    const faq = (await page.locator('[data-block="faq"]').boundingBox())!;
    expect(faq.y).toBeGreaterThan(audiences.y + audiences.height - 1);
  });

  test("the questions stay native <details>, in one FAQ on the page", async ({ page }) => {
    await page.goto(SLUG.pt);
    await expect(page.locator('[data-block="faq"]')).toHaveCount(1);
    await expect(page.locator('[data-block="faq"] details')).toHaveCount(CREATORS_FAQ_COUNT);
  });
});

test.describe(`#1477 switch (CREATORS_PAGE_PUBLISHED = ${CREATORS_PAGE_PUBLISHED})`, () => {
  test("BR-B2B-075 item 7: the robots meta follows the switch", async ({ request }) => {
    for (const locale of LOCALES) {
      const html = await (await request.get(SLUG[locale])).text();
      const robots = html.match(/<meta name="robots" content="([^"]+)"/)?.[1] ?? "";
      if (CREATORS_PAGE_PUBLISHED) expect(robots, SLUG[locale]).not.toContain("noindex");
      else expect(robots, SLUG[locale]).toContain("noindex");
    }
  });

  test("BR-B2B-075 item 7: the sitemap lists the page only when the switch is on", async ({ request }) => {
    const xml = await (await request.get("/sitemap.xml")).text();
    for (const locale of LOCALES) {
      expect(xml.includes(`${SLUG[locale]}</loc>`), SLUG[locale]).toBe(CREATORS_PAGE_PUBLISHED);
    }
  });

  test("BR-B2B-075 item 7: menu, footer and home door point at the page only when the switch is on", async ({
    page,
  }) => {
    for (const locale of LOCALES) {
      await page.goto(`/${locale}`);
      const links = page.locator(`a[href$="${SLUG[locale]}"]`);
      for (const scope of ["header", "footer", '[data-block="creators-door"]']) {
        const count = await page.locator(scope).locator(`a[href$="${SLUG[locale]}"]`).count();
        expect(count > 0, `${scope} in /${locale}`).toBe(CREATORS_PAGE_PUBLISHED);
      }
      expect((await links.count()) > 0, `/${locale}`).toBe(CREATORS_PAGE_PUBLISHED);
    }
  });
});

test.describe("BR-B2B-075, verification note: what the creator strings never say", () => {
  for (const locale of LOCALES) {
    test(`${locale}.json: no commission figure, no "forever", no subscription, nothing above the import ceiling`, () => {
      const offenders: string[] = [];
      for (const [key, value] of creatorStrings(locale)) {
        if (/%|R\$|€|US\$/.test(value)) offenders.push(`${key}: currency or percent`);
        if (/(comiss|commission|comisi|commission)\w*[^.]{0,40}\d|\d[^.]{0,40}(comiss|commission|comisi)/i.test(value))
          offenders.push(`${key}: a figure next to the commission`);
        if (/para sempre|forever|para siempre|per sempre/i.test(value)) offenders.push(`${key}: forever`);
        if (/assinatura|subscription|suscripci|abbonament/i.test(value)) offenders.push(`${key}: subscription`);
        if (/\b(km|metros|meters|metri|miles|milhas|millas|miglia)\b/i.test(value)) offenders.push(`${key}: distance unit`);
        // Item 6, the import's ceiling: minutes, never seconds or "right away"; only Instagram, TikTok and a blog.
        if (/segundos|seconds|secondi|na hora|instantly|right away|al instante|all'istante/i.test(value))
          offenders.push(`${key}: faster than minutes`);
        if (/youtube|facebook|pinterest|kwai|twitter|threads/i.test(value)) offenders.push(`${key}: another network`);
      }
      expect(offenders).toEqual([]);
    });
  }
});

/** The text a visitor reads in the served HTML: no scripts, no tags, entities decoded. */
function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}
