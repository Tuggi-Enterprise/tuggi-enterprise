import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

import { getCoverageData, type StateCoverage } from "../../src/lib/coverage";
import { countryCodeOfLabel, getCountryDisplayName, localizedCountryLabel } from "../../src/lib/countryNames";
import {
  COUNTRY_MIN_POINTS,
  MAP_FRAME,
  activeCountries,
  countryOptions,
  cutCountries,
} from "../../src/lib/coverage-density";

/**
 * `CoverageDensityMap`: where Tuggi is, as a world map and as text.
 *
 * Since #1483 the drawing is the whole world in Equal Earth, every country
 * grey and each country where Tuggi is painted whole in one colour: no region,
 * no density. Two rules pull this file in different directions:
 *
 *  - **DS-COMPONENTE-006**: what the map says exists as text in the served
 *    HTML, readable without JavaScript. The drawing is `aria-hidden` and lives
 *    off a `fetch`; the select of countries, the legend and the region list of
 *    /coverage are the content.
 *  - **BR-COMUNICACAO-002**: no number comes out of `coverage-snapshot.json`.
 *    The snapshot may say which countries and regions exist, never how many
 *    points they have. The counts only decide the cut (`COUNTRY_MIN_POINTS`).
 */

const COVERAGE = "/pt/coverage";
const HOME = "/pt";

/** The drawing loads only near the fold (#223), so the drawing tests scroll to it. */
const bringMapIntoView = async (page: Page) => {
  await page.locator('[data-part="map-frame"]').scrollIntoViewIfNeeded();
};

const readableText = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    const walk = (el: Element) => {
      const cs = getComputedStyle(el);
      if (cs.opacity === "0" || cs.visibility === "hidden" || cs.display === "none") return;
      for (const node of el.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) out.push(node.nodeValue ?? "");
        else if (node.nodeType === Node.ELEMENT_NODE) walk(node as Element);
      }
    };
    walk(document.body);
    return out.join(" ").replace(/\s+/g, " ");
  });

/** The regions of the countries that make the cut: what /coverage lists. */
const listedRegions = (states: StateCoverage[]) => {
  const counted = new Set(activeCountries(states));
  return states.filter((s) => s.activeCount > 0 && counted.has(s.country));
};

// ───────────────────────────────────────────────────────────────────────────
// 1. The text, with no JavaScript at all
// ───────────────────────────────────────────────────────────────────────────

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("DS-COMPONENTE-006: every region of every country where Tuggi is is readable on /coverage", async ({
    page,
  }) => {
    await page.goto(COVERAGE);
    const text = await readableText(page);
    const { states } = await getCoverageData();
    const regions = listedRegions(states);

    expect(regions.length).toBeGreaterThan(500);

    const missing = regions
      .filter((s) => !text.includes(s.state))
      .map((s) => `${getCountryDisplayName(s.country)} / ${s.state}`);
    expect(missing.slice(0, 20), `${missing.length} regions missing from ${COVERAGE} without JS`).toEqual([]);
  });

  test("DS-COMPONENTE-006: the list on /coverage has its own heading, and it is not born invisible", async ({
    page,
  }) => {
    await page.goto(COVERAGE);
    const heading = page.locator('[data-block="coverage-list"] h3').first();
    await expect(heading).toHaveCSS("opacity", "1");
    await expect(heading).not.toHaveText("");
  });

  for (const url of [HOME, COVERAGE]) {
    test(`#1483: ${url} serves every country where Tuggi is as an option of the select, in pt alphabetical order`, async ({
      page,
    }) => {
      await page.goto(url);
      const { states } = await getCoverageData();
      const expected = countryOptions(states, "pt").map((option) => option.label);
      expect(expected.length).toBeGreaterThan(30);

      const options = await page.locator('[data-part="country-select"] option').allInnerTexts();
      // The first option is "all countries"; the rest are the countries.
      expect(options.slice(1)).toEqual(expected);
      expect([...expected].sort(new Intl.Collator("pt").compare)).toEqual(expected);
    });
  }

  test("BR-COMUNICACAO-002: no snapshot number is published in the coverage blocks", async ({ page }) => {
    await page.goto(COVERAGE);
    const { states, totalActive, totalActiveRaw, totalActiveRegions, totalActiveCountries } =
      await getCoverageData();

    const blocks = page.locator('[data-block="coverage-density"], [data-block="coverage-list"]');
    await expect(blocks).toHaveCount(2);
    const text = (await blocks.allInnerTexts()).join(" ");

    // Positive control: without it the test passes against an empty locator.
    expect(text).toContain(localizedCountryLabel("Brazil", "pt"));
    expect(text).toContain(localizedCountryLabel("Argentina", "pt"));

    const perCountryTotal = new Map<string, number>();
    const perCountryRegions = new Map<string, number>();
    for (const s of states.filter((r) => r.activeCount > 0)) {
      perCountryTotal.set(s.country, (perCountryTotal.get(s.country) ?? 0) + s.activeCount);
      perCountryRegions.set(s.country, (perCountryRegions.get(s.country) ?? 0) + 1);
    }

    const figures = new Set<number>([
      totalActive,
      totalActiveRaw,
      totalActiveRegions,
      totalActiveCountries,
      activeCountries(states).length,
      ...states.filter((r) => r.activeCount > 0).map((s) => s.activeCount),
      ...perCountryTotal.values(),
      ...perCountryRegions.values(),
    ]);

    // Each figure in the forms it would reach the screen: bare, and with the
    // two thousands separators `toLocaleString` writes in the site's languages.
    const written = [...figures].flatMap((n) => [String(n), n.toLocaleString("pt-BR"), n.toLocaleString("en-US")]);
    const appears = (form: string) =>
      new RegExp(`(?<!\\d)${form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\d)`).test(text);
    expect([...new Set(written)].filter(appears).slice(0, 10)).toEqual([]);
  });
});

// ───────────────────────────────────────────────────────────────────────────
// 2. Which countries count (#1483)
// ───────────────────────────────────────────────────────────────────────────

test.describe("#1483: the cut", () => {
  test(`a country below ${COUNTRY_MIN_POINTS} points is not one where Tuggi is, anywhere on the page`, async ({
    page,
  }) => {
    const { states } = await getCoverageData();
    const cut = cutCountries(states);
    // Control: today's snapshot has spill-over countries (Morocco off Spain's import).
    expect(cut).toContain("Morocco");

    await page.goto(COVERAGE);
    const options = await page.locator('[data-part="country-select"] option').allInnerTexts();
    const list = await page.locator('[data-block="coverage-list"]').innerText();
    for (const country of cut) {
      const label = localizedCountryLabel(country, "pt");
      expect(options, `${label} in the select`).not.toContain(label);
      expect(list, `${label} in the region list`).not.toContain(label);
    }
  });

  test("every country where Tuggi is has an ISO code, so its name follows the page's language", async () => {
    // The labels come from Intl.DisplayNames, so a country the import brings
    // in tomorrow is translated with no edit; a label ICU cannot place would
    // fall back to English, and this is where that shows.
    const { states } = await getCoverageData();
    const unplaced = activeCountries(states).filter((country) => !countryCodeOfLabel(country));
    expect(unplaced).toEqual([]);
    expect(localizedCountryLabel("Netherlands", "pt")).toBe("Países Baixos");
    expect(localizedCountryLabel("Czech Republic", "it")).toBe("Cechia");
  });
});

// ───────────────────────────────────────────────────────────────────────────
// 3. The lazy drawing (#223), and what it may not take with it
// ───────────────────────────────────────────────────────────────────────────

const TOPOJSON = /-world\.json$/;

test.describe("#223: the TopoJSON is fetched only near the fold", () => {
  test("the home fetches no TopoJSON on the first load, and only the countries one near the map", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (request) => {
      const requested = new URL(request.url()).pathname;
      if (TOPOJSON.test(requested)) asked.push(requested);
    });

    await page.goto(HOME);
    // "The network went quiet" is the claim under test, so `networkidle` is
    // the right wait here: a fetch fired during hydration happens before it.
    await page.waitForLoadState("networkidle");

    // Control: the frame is far below the fold, beyond the load-ahead margin.
    // On /coverage the map sits right under the fold, so there it loads at once
    // by design, and this test would prove nothing.
    const frame = page.locator('[data-part="map-frame"]');
    await expect(frame).toHaveCount(1);
    const viewport = page.viewportSize()!.height;
    expect((await frame.boundingBox())!.y, "the map frame is near the fold: this proves nothing").toBeGreaterThan(
      viewport * 2
    );
    expect(asked, "TopoJSON fetched before anyone came near the map (#223)").toEqual([]);

    await bringMapIntoView(page);
    await expect(page.locator("[data-country]").first()).toBeVisible({ timeout: 15_000 });
    // #1483: only the countries file; the 865 KB of regions left public/.
    expect(asked).toEqual(["/countries-world.json"]);
  });

  test("#1483: the regions TopoJSON is no longer served", async ({ request }) => {
    expect((await request.get("/states-world.json")).status()).toBe(404);
    expect(fs.existsSync(path.join(__dirname, "../../public/states-world.json"))).toBe(false);
  });
});

// ───────────────────────────────────────────────────────────────────────────
// 4. The drawing, with JavaScript
// ───────────────────────────────────────────────────────────────────────────

test.describe("the drawing", () => {
  test("#1483: the whole world is drawn, and the countries where Tuggi is are painted, no others", async ({
    page,
  }) => {
    await page.goto(COVERAGE);
    await bringMapIntoView(page);
    const shapes = page.locator("[data-country]");
    await expect(shapes.first()).toBeVisible({ timeout: 15_000 });

    const painted = new Set(
      await shapes.evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-country") ?? ""))
    );
    const { states } = await getCoverageData();
    const covered = new Set(activeCountries(states));

    expect([...painted].filter((name) => !covered.has(name)), "a country without Tuggi painted").toEqual([]);
    // The silent failure: a name that stops matching the TopoJSON drops off the map with no error.
    expect([...covered].filter((name) => !painted.has(name)), "a country with Tuggi the TopoJSON did not draw").toEqual(
      []
    );
    // The rest of the world is drawn too, grey: Asia, Africa, Oceania.
    expect(await page.locator('[data-part="map-frame"] path').count()).toBeGreaterThan(150);
  });

  test("the frame reserves its own height, at the projected world's ratio", async ({ page }) => {
    await page.goto(COVERAGE);
    const frame = page.locator('[data-part="map-frame"]');
    await expect(frame).toBeVisible();

    const box = (await frame.boundingBox())!;
    expect(box.width / box.height).toBeCloseTo(MAP_FRAME.width / MAP_FRAME.height, 2);
    // Wider than tall: the world, not a near-square crop of two continents.
    expect(box.width / box.height).toBeGreaterThan(2);

    await bringMapIntoView(page);
    await expect(frame.locator("[data-country]").first()).toBeVisible({ timeout: 15_000 });
    expect((await frame.boundingBox())!.height, "the frame changed height when the map arrived").toBeCloseTo(
      box.height,
      0
    );
  });

  test("the map stays out of the tab order (SC 2.4.3, 4.1.2)", async ({ page }) => {
    await page.goto(COVERAGE);
    await bringMapIntoView(page);
    const frame = page.locator('[data-part="map-frame"]');
    await expect(frame.locator("[data-country]").first()).toBeVisible({ timeout: 15_000 });

    expect(await frame.locator("path").count()).toBeGreaterThan(100);
    expect(await frame.locator('[tabindex="0"]').count()).toBe(0);
    await expect(frame.locator("svg")).toHaveAttribute("aria-hidden", "true");
  });

  test("#1483: picking a country in the select paints it in its own colour", async ({ page }) => {
    await page.goto(HOME);
    await bringMapIntoView(page);
    await expect(page.locator("[data-country]").first()).toBeVisible({ timeout: 15_000 });

    const { states } = await getCoverageData();
    const [first] = countryOptions(states, "pt");
    const select = page.locator('[data-part="country-select"]');
    await select.selectOption(first.country);
    await expect(select).toHaveValue(first.country);

    const chosen = page.locator(`[data-country="${first.country}"]`);
    await expect(chosen.first()).toHaveAttribute("data-selected", "");
    await expect(page.locator("[data-selected]")).toHaveCount(await chosen.count());

    const fills = await page.evaluate((name) => {
      const fillOf = (el: Element | null) => (el ? getComputedStyle(el).fill : "");
      return {
        chosen: fillOf(document.querySelector(`[data-country="${name}"]`)),
        other: fillOf(document.querySelector(`[data-country]:not([data-country="${name}"])`)),
      };
    }, first.country);
    expect(fills.chosen).not.toBe(fills.other);
  });

  test("SC 1.4.11: a country where Tuggi is stands out from the grey land, and the legend shows its colour", async ({
    page,
  }) => {
    await page.goto(COVERAGE);
    await bringMapIntoView(page);
    await expect(page.locator("[data-country]").first()).toBeVisible({ timeout: 15_000 });

    const measured = await page.evaluate(() => {
      // The colour is resolved by the browser's own canvas: `color-mix()`
      // comes back as `color(srgb …)` or `lab()`, which a naive parse misreads.
      const srgb = (color: string, background: string) => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const section = document.querySelector('[data-block="coverage-density"]')!;
      const background = getComputedStyle(section).backgroundColor;
      const land = document.querySelector('[data-part="map-frame"] path:not([data-country])')!;
      return {
        swatch: srgb(getComputedStyle(document.querySelector("[data-covered-swatch]")!).backgroundColor, background),
        land: srgb(getComputedStyle(land).fill, background),
        painted: [...document.querySelectorAll("[data-country]")].map((el) => srgb(getComputedStyle(el).fill, background)),
      };
    });

    const luminance = ([r, g, b]: number[]) => {
      const channel = (value: number) => {
        const c = value / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const ratio = (a: number[], b: number[]) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };

    // A graphic object is 3:1 (SC 1.4.11), not 4.5:1.
    expect(ratio(measured.swatch, measured.land)).toBeGreaterThanOrEqual(3);
    expect(measured.painted.length).toBeGreaterThan(30);
    for (const fill of measured.painted) {
      expect(fill, "a painted country does not use the legend's colour").toEqual(measured.swatch);
    }
  });
});

test.describe("360 px", () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test("the page does not scroll sideways (SC 1.4.10)", async ({ page }) => {
    await page.goto(COVERAGE);
    await expect(page.locator('[data-part="map-frame"]')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow, "the whole page scrolls sideways at 360 px").toBeLessThanOrEqual(0);
  });
});

// ───────────────────────────────────────────────────────────────────────────
// 5. The legend and the select, in the four languages
// ───────────────────────────────────────────────────────────────────────────

for (const locale of ["pt", "en", "es", "it"]) {
  test(`#1483: /${locale} has one legend line and a labelled select (SC 1.4.1, 1.3.1)`, async ({ page }) => {
    await page.goto(`/${locale}/coverage`);
    const block = page.locator('[data-block="coverage-density"]');
    await expect(block.locator("[data-covered-swatch]")).toHaveCount(1);
    expect((await block.locator("[data-covered-swatch] + span").innerText()).trim().length).toBeGreaterThan(5);
    const select = block.getByRole("combobox");
    await expect(select).toHaveCount(1);
    expect(await select.evaluate((el) => (el as HTMLSelectElement).labels?.[0]?.textContent?.trim().length ?? 0)).toBeGreaterThan(5);
  });
}
