import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

import { PRODUCT_FACTS } from "../../src/lib/product-facts";
import { heroClipFor } from "../../src/lib/audio-samples";
import {
  STORE_RATING_MAX_AGE_MS,
  formatRating,
  freshRating,
  parseLookup,
} from "../../src/lib/store-rating";

/**
 * The new home (#1476): docs/design/spec-site-home-e-criadores-2026-12.md §4
 * and §9, with the operator's adjustments on #1474, and the copy of #1475.
 *
 * Anchors are the text a visitor reads, taken from the message files, never a
 * class name. `page.content()` carries the whole message file in the RSC
 * payload, so a served-HTML check reads the markup with scripts removed.
 */

const REPO_ROOT = path.resolve(__dirname, "../..");
const LOCALES = ["pt", "en", "es", "it"] as const;
type Messages = { [key: string]: string | string[] | Messages };

function messagesFor(locale: string): Messages {
  return JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "src/messages", `${locale}.json`), "utf8"));
}

function messageAt(messages: Messages, dotted: string): string {
  const value = dotted
    .split(".")
    .reduce<unknown>((node, part) => (node && typeof node === "object" ? (node as Messages)[part] : undefined), messages);
  expect(typeof value, `${dotted} exists and is a string`).toBe("string");
  return value as string;
}

/** A message with the product figures filled in and rich tags dropped, as the page renders it. */
function rendered(message: string, locale: string): string {
  let out = message.replace(/<\/?[a-z]+>/g, "");
  for (const [name, value] of Object.entries(PRODUCT_FACTS)) {
    const text = typeof value === "number" ? value.toLocaleString(locale) : String(value);
    out = out.replace(new RegExp(`\\{\\s*${name}\\s*(,\\s*number\\s*)?\\}`, "g"), text);
  }
  return out;
}

/** The served HTML without scripts: what a crawler indexes, before any JavaScript runs. */
async function servedMarkup(page: Page, locale: string): Promise<string> {
  const res = await page.request.get(`/${locale}`);
  expect(res.status()).toBe(200);
  return (await res.text())
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

const visibleText = (page: Page) =>
  page.evaluate(() => {
    const body = document.body.cloneNode(true) as HTMLElement;
    body.querySelectorAll("script, template, noscript, style").forEach((node) => node.remove());
    return (body.innerText ?? "").replace(/\s+/g, " ");
  });

const ORDER = [
  { block: "hero", key: "Home.Hero.title" },
  { block: "how", key: "Home.How.title" },
  { block: "language", key: "Home.Language.title" },
  { block: "samples", key: "Home.Samples.title" },
  { block: "coverage", key: "Coverage.Density.sectionTitle" },
  { block: "routes", key: "Home.Routes.title" },
  { block: "faq", key: "Home.FAQ.title" },
  { block: "final", key: "Home.Final.title" },
] as const;

test.describe("spec §4: the home, in order, in four languages", () => {
  for (const locale of LOCALES) {
    test(`#1476: /${locale} renders the blocks in the approved order`, async ({ page }) => {
      const messages = messagesFor(locale);
      await page.goto(`/${locale}`);
      const text = await visibleText(page);
      const positions = ORDER.map(({ block, key }) => {
        const anchor = rendered(messageAt(messages, key), locale);
        const at = text.indexOf(anchor);
        expect(at, `${locale}: "${anchor}" (${block}) is not on the page`).toBeGreaterThan(-1);
        return { block, at };
      });
      expect(positions.map((p) => p.block)).toEqual([...positions].sort((a, b) => a.at - b.at).map((p) => p.block));
    });
  }

  test("#1476 operator adjustment 1: at 1440 px the routes sit left of the questions, aligned by the top", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/pt");
    // Both boxes in one frame: images above still loading move the row
    // between two separate reads.
    const [routes, faq] = await page.evaluate(() =>
      ['[data-block="routes"]', '[data-block="faq"]'].map((selector) => {
        const box = document.querySelector(selector)!.getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width };
      }),
    );
    expect(routes.x + routes.width).toBeLessThanOrEqual(faq.x);
    expect(Math.abs(routes.y - faq.y)).toBeLessThanOrEqual(2);
  });

  test("#1476 operator adjustment 1: at 390 px the routes come first and the questions after", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/pt");
    const routes = (await page.locator('[data-block="routes"]').boundingBox())!;
    const faq = (await page.locator('[data-block="faq"]').boundingBox())!;
    expect(faq.y).toBeGreaterThan(routes.y + routes.height - 1);
  });
});

test.describe("operator adjustment 3 on #1474: all the text in the served HTML, questions in <details>", () => {
  for (const locale of LOCALES) {
    test(`#1476: /${locale} serves every question and every full answer before JavaScript`, async ({ page }) => {
      const messages = messagesFor(locale);
      const html = await servedMarkup(page, locale);
      // The country list is the map's select since #1483, no longer a <details>.
      expect(html.match(/<details/g)?.length ?? 0, "the seven questions").toBeGreaterThanOrEqual(7);
      for (let i = 1; i <= 7; i++) {
        expect(html).toContain(rendered(messageAt(messages, `Home.FAQ.q${i}`), locale));
        // The answer can be split by the coverage link; each side is checked whole.
        for (const part of messageAt(messages, `Home.FAQ.a${i}`).split(/<\/?link>/)) {
          if (part.trim()) expect(html, `a${i} in ${locale}`).toContain(rendered(part, locale));
        }
      }
      expect(html).not.toMatch(/<details\b[^>]*\sopen(=""|\s|>)/);
    });

    test(`#1476: /${locale} FAQPage JSON-LD carries the same seven answers, links as plain text`, async ({ page }) => {
      const messages = messagesFor(locale);
      const raw = await (await page.request.get(`/${locale}`)).text();
      const blocks = [...raw.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(
        (m) => JSON.parse(m[1]),
      );
      const faq = blocks.find((b) => b["@type"] === "FAQPage");
      expect(faq, "FAQPage block").toBeTruthy();
      expect(faq.mainEntity).toHaveLength(7);
      faq.mainEntity.forEach((q: { name: string; acceptedAnswer: { text: string } }, idx: number) => {
        expect(q.name).toBe(messageAt(messages, `Home.FAQ.q${idx + 1}`));
        expect(q.acceptedAnswer.text).toBe(rendered(messageAt(messages, `Home.FAQ.a${idx + 1}`), locale));
      });
      expect(blocks.some((b) => b["@type"] === "MobileApplication"), "#1472 MobileApplication stays").toBe(true);
    });
  }

  test("spec §9 item 7, #1483: the country list is the map's select, in the served HTML, closed, and reachable from the keyboard", async ({
    page,
  }) => {
    await page.goto("/pt");
    const select = page.locator('[data-block="coverage-density"] [data-part="country-select"]');
    await expect(select).toHaveCount(1);
    expect(await select.locator("option").count()).toBeGreaterThan(30);
    // A native select: closed until opened, focusable, operated by the platform's own keys.
    await expect(select).toHaveValue("");
    await select.focus();
    await expect(select).toBeFocused();
  });
});

test.describe("the hero (spec §4 row 1, §9)", () => {
  test("BR-AUDIO-028 item 8: no pulsing GPS ring anywhere on the home", async ({ page }) => {
    await page.goto("/pt");
    await expect(page.locator(".tuggi-gps-ring")).toHaveCount(0);
  });

  for (const locale of LOCALES) {
    test(`operator adjustment 2: /${locale} hero plays the cable car story only on a press, preload none`, async ({
      page,
    }) => {
      const audioRequests: string[] = [];
      page.on("request", (req) => {
        if (req.url().includes("/audio/sugarloaf-cable-car")) audioRequests.push(req.url());
      });
      await page.goto(`/${locale}`);
      const hero = page.locator('[data-block="hero"]');
      const audio = hero.locator("audio");
      await expect(audio).toHaveAttribute("preload", "none");
      await expect(audio).toHaveAttribute("src", heroClipFor(locale).src);
      await page.waitForLoadState("load");
      expect(audioRequests, "nothing loads before the press").toEqual([]);
      const name = messageAt(messagesFor(locale), "Home.Hero.audioName");
      await expect(hero.getByText(name)).toBeVisible();
      expect(fs.existsSync(path.join(REPO_ROOT, "public", heroClipFor(locale).src))).toBe(true);
    });
  }

  test("spec §9 item 1: at 390 x 844 the button, the figures and the whole audio card show without scrolling", async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem("tuggi_cookie_consent", "false"));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/pt");
    const hero = page.locator('[data-block="hero"]');
    for (const target of [
      hero.locator('[data-download-cta="home_hero"]'),
      hero.locator("ul[aria-label]"),
      hero.locator("article"),
    ]) {
      const box = (await target.boundingBox())!;
      expect(box.y + box.height, "inside the first fold").toBeLessThanOrEqual(844);
    }
  });

  test("spec §9 item 6: the Google attribution is legible inside the map panel", async ({ page }) => {
    for (const locale of LOCALES) {
      await page.goto(`/${locale}`);
      await expect(
        page.locator('[data-block="hero"]').getByText(messageAt(messagesFor(locale), "Home.Hero.mapAttribution")),
      ).toBeVisible();
    }
  });

  test("BR-IDIOMA-002: the language figure says options, never languages", () => {
    for (const locale of LOCALES) {
      const figure = messageAt(messagesFor(locale), "Home.Hero.languagesFigure");
      expect(figure).toContain("{contentLanguages}");
      expect(figure.replace("{contentLanguages}", "")).not.toMatch(/idiomas|languages|lingue/i);
    }
  });
});

test.describe("BR-COMUNICACAO-003 item 6.b: the App Store score is read, never written", () => {
  const LOOKUP = { resultCount: 1, results: [{ averageUserRating: 4.66667, userRatingCount: 12 }] };
  const READ_AT = "2026-12-07T12:00:00.000Z";

  test("6.b(i): the score comes from the store's answer, with any count", () => {
    expect(parseLookup(LOOKUP, READ_AT)).toEqual({
      store: "app_store",
      country: "br",
      value: 4.66667,
      count: 12,
      readAt: READ_AT,
    });
    expect(parseLookup({ resultCount: 0, results: [] }, READ_AT)).toBeNull();
    expect(parseLookup({ results: [{ averageUserRating: 0, userRatingCount: 0 }] }, READ_AT)).toBeNull();
    expect(parseLookup("not json", READ_AT)).toBeNull();
  });

  test("6.b(iii): the same one decimal the store page shows, in the page's number format", () => {
    expect(formatRating(4.66667, "pt")).toBe("4,7");
    expect(formatRating(4.66667, "en")).toBe("4.7");
    expect(formatRating(5, "it")).toBe("5,0");
  });

  test("6.b(iv): a read older than seven days leaves the slot empty", () => {
    const rating = parseLookup(LOOKUP, READ_AT);
    const readAt = Date.parse(READ_AT);
    expect(freshRating(rating, new Date(readAt + STORE_RATING_MAX_AGE_MS - 1))).toEqual(rating);
    expect(freshRating(rating, new Date(readAt + STORE_RATING_MAX_AGE_MS + 1))).toBeNull();
    expect(freshRating(null, new Date(readAt))).toBeNull();
  });

  test("6.b(i): no message, constant or component writes a score down", () => {
    for (const locale of LOCALES) {
      const raw = fs.readFileSync(path.join(REPO_ROOT, "src/messages", `${locale}.json`), "utf8");
      expect(raw).not.toMatch(/[1-5][.,][0-9]\s*(na|on the|en la|su) App Store/);
    }
    // The hero prints the score through formatRating and nowhere else.
    const hero = fs.readFileSync(path.join(REPO_ROOT, "src/components/blocks/HomeHero.tsx"), "utf8");
    expect(hero.match(/formatRating\(rating\.value, locale\)/g)).toHaveLength(2);
    expect(hero).not.toMatch(/rating[^.\n]*[=:]\s*[1-5][.,][0-9]/);
  });

  test("spec §9 item 5 and 6.b(ii): with a score the row has three figures and names the store; without, two", async ({
    page,
  }) => {
    await page.goto("/pt");
    const stats = page.locator('[data-block="hero"] ul[aria-label] > li');
    const withRating = (await page.locator("[data-store-rating]").count()) > 0;
    await expect(stats).toHaveCount(withRating ? 3 : 2);
    if (withRating) {
      await expect(page.locator("[data-store-rating]")).toContainText("App Store");
      await expect(page.locator("[data-store-rating]")).toContainText(/[1-5],[0-9]/);
    }
  });
});

test.describe("spec §9 item 2: one label, and every button sends click_store with its placement", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    viewport: { width: 1280, height: 900 },
  });

  test("#1476: header, hero, language, samples and final card each report their own placement", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __events: unknown[][]; gtag: (...a: unknown[]) => void };
      w.__events = [];
      w.gtag = (...args: unknown[]) => w.__events.push(args);
      localStorage.setItem("tuggi_cookie_consent", "false");
    });
    await page.context().route(/apps\.apple\.com|play\.google\.com/, (route) => route.fulfill({ status: 204 }));
    await page.goto("/pt");
    const placements = ["header", "home_hero", "home_language", "home_samples", "home_final"];
    for (const placement of placements) {
      const button = page.locator(`[data-download-cta="${placement}"]`);
      await expect(button).toHaveAttribute("href", /^https:\/\/apps\.apple\.com\//);
      await button.evaluate((el) => (el as HTMLAnchorElement).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
    }
    const events = await page.evaluate(() => (window as unknown as { __events: unknown[][] }).__events);
    const sent = events
      .filter((e) => e[0] === "event" && e[1] === "click_store")
      .map((e) => (e[2] as { placement: string }).placement);
    for (const placement of placements) expect(sent).toContain(placement);
  });

  test("spec §9 item 2: no store badge outside the footer", async ({ page }) => {
    await page.goto("/pt");
    await expect(page.locator('main img[src*="badges"], main img[srcset*="badges"]')).toHaveCount(0);
  });
});

test.describe("spec §9 items 8 and 9", () => {
  test("every link and button of the new blocks is at least 44 px tall", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/pt");
    const blocks = ["hero", "how", "language", "samples", "routes-faq", "coverage-density", "final-cta"];
    for (const block of blocks) {
      const targets = page.locator(
        `[data-block="${block}"] a, [data-block="${block}"] button, [data-block="${block}"] summary, [data-block="${block}"] select`,
      );
      for (const box of await targets.evaluateAll((els) =>
        // An inline link inside a sentence is the WCAG 2.5.8 "inline" exception.
        els.filter((el) => (el as HTMLElement).offsetParent !== null && !el.closest("p")).map((el) => ({
          h: el.getBoundingClientRect().height,
          text: (el.textContent ?? "").trim().slice(0, 40),
        })),
      )) {
        expect(box.h, `${block}: "${box.text}"`).toBeGreaterThanOrEqual(44);
      }
    }
  });

  test("with prefers-reduced-motion nothing on the home animates", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/pt");
    const running = await page.evaluate(() =>
      document.getAnimations().filter((a) => a.playState === "running").length,
    );
    expect(running).toBe(0);
  });
});
