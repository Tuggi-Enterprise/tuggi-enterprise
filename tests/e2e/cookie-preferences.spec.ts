import { test, expect, type Page, type Request } from "@playwright/test";
import { ATTRIBUTION_COOKIE, ATTRIBUTION_IP_PATH, serializeAttribution } from "../../src/lib/attribution";
import {
  ATTRIBUTION_GATE_ENDPOINT,
  CONSENT_KEY,
  CONSENT_VERSION,
  LEGACY_CONSENT_GRANTED,
  parseConsent,
  serializeConsent,
  type PurposeAnswer,
} from "../../src/lib/consent";
import en from "../../src/messages/en.json";
import pt from "../../src/messages/pt.json";
import { appCookieDomain, visitorHeaders } from "./visitor-headers";

/**
 * The cookie notice of #1374: Accept, Decline and Customize, one switch per
 * purpose, the variant by territory and the way back from the footer —
 * BR-USUARIO-033 items 8.b, 8.d, 8.e and 9, and BR-USUARIO-028 item 1. The
 * form is `docs/design/spec-aviso-de-cookies-duas-finalidades-2026-12.md`, §7.
 */

const PARTNER_ID = "22222222-2222-4222-8222-222222222222";
const CLICK_ID = "3f2c6a1e-9b7d-4c2a-8e51-0d6b9f4a7c13";
const PARTNER_PATH = "/d/e2e-com-logo?lang=en&utm_source=instagram&utm_medium=social";
const uniqueAddress = () => `198.20.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;

/** A name in pt or en: the partner page of the fixture is English (`?lang=en`), the rest is `/pt`. */
const either = (key: "regionLabel" | "customize") => new RegExp(`^(${pt.CookieBanner[key]}|${en.CookieBanner[key]})$`);
const notice = (page: Page) => page.getByRole("region", { name: either("regionLabel") });
const switches = (page: Page) => notice(page).getByRole("switch");
const customize = (page: Page) => notice(page).getByRole("button", { name: either("customize") });

function value(attribution: PurposeAnswer, origin: PurposeAnswer, audience: PurposeAnswer): string {
  return serializeConsent({ version: CONSENT_VERSION, answers: { attribution, origin, audience } });
}

/** A visitor from `country`, optionally carrying an answer in both stores, on `/pt`. */
async function visit(page: Page, country: string, stored?: string, path = "/pt") {
  await page.setExtraHTTPHeaders(visitorHeaders({ country, address: uniqueAddress() }));
  if (stored) {
    await page.context().addCookies([{ name: CONSENT_KEY, value: stored, domain: appCookieDomain(), path: "/" }]);
    await page.addInitScript(
      ([key, answer]) => {
        if (!sessionStorage.getItem("e2e-seeded")) {
          localStorage.setItem(key, answer);
          sessionStorage.setItem("e2e-seeded", "1");
        }
      },
      [CONSENT_KEY, stored]
    );
  }
  const verdict = page.waitForResponse((res) => new URL(res.url()).pathname === ATTRIBUTION_GATE_ENDPOINT);
  await page.goto(path);
  await verdict;
}

async function storedAnswer(page: Page) {
  const cookie = (await page.context().cookies()).find((c) => c.name === CONSENT_KEY)?.value;
  const local = await page.evaluate((key) => localStorage.getItem(key), CONSENT_KEY);
  expect(local, "both stores carry the same answer").toBe(cookie ?? null);
  return parseConsent(cookie)?.answers ?? null;
}

const checkedStates = async (page: Page) =>
  switches(page).evaluateAll((all) => all.map((el) => el.getAttribute("aria-checked")));

test.describe("the closed notice", () => {
  test("BR-USUARIO-033 8.b: Decline and Accept have the same size and the same computed style", async ({ page }) => {
    await visit(page, "PT");
    const decline = notice(page).getByRole("button", { name: pt.CookieBanner.decline, exact: true });
    const accept = notice(page).getByRole("button", { name: pt.CookieBanner.accept, exact: true });
    await expect(decline).toBeVisible();
    await expect(accept).toBeVisible();
    // Both boxes in the same frame: the notice slides in, and two reads a frame
    // apart would compare one button mid-slide with the other.
    const [a, b] = await page.evaluate(() =>
      [...document.querySelectorAll("section[aria-label] button")]
        .filter((el) => !el.hasAttribute("aria-expanded") && !el.closest("fieldset"))
        .map((el) => el.getBoundingClientRect().toJSON() as DOMRect)
    );
    expect(a.width).toBeCloseTo(b.width, 0);
    expect(a.height).toBeCloseTo(b.height, 0);
    expect(a.y).toBeCloseTo(b.y, 0);
    const style = (el: Element) => {
      const s = getComputedStyle(el);
      return [s.backgroundColor, s.color, s.fontSize, s.fontWeight, s.borderRadius].join("|");
    };
    expect(await decline.evaluate(style)).toBe(await accept.evaluate(style));
  });

  test("BR-USUARIO-033 8.e: in a gated territory the text names the three purposes and Customize shows three switches, all off", async ({ page }) => {
    await visit(page, "PT");
    await expect(notice(page).getByText(pt.CookieBanner.textGated)).toBeVisible();
    await expect(customize(page)).toHaveAttribute("aria-expanded", "false");
    await customize(page).click();
    await expect(customize(page)).toHaveAttribute("aria-expanded", "true");
    await expect(switches(page)).toHaveCount(3);
    const names = [pt.CookieBanner.partnerLabel, pt.CookieBanner.originLabel, pt.CookieBanner.audienceLabel];
    const hints = [pt.CookieBanner.partnerHint, pt.CookieBanner.originHint, pt.CookieBanner.audienceHint];
    for (let i = 0; i < 3; i++) {
      await expect(switches(page).nth(i)).toHaveAccessibleName(names[i]);
      await expect(switches(page).nth(i)).toHaveAccessibleDescription(hints[i]);
    }
    expect(await checkedStates(page)).toEqual(["false", "false", "false"]);
    // Decline and Accept step aside while the switches are open; Save takes their place.
    await expect(notice(page).getByRole("button", { name: pt.CookieBanner.accept, exact: true })).toHaveCount(0);
    await expect(notice(page).getByRole("button", { name: pt.CookieBanner.save })).toBeVisible();
  });

  test("BR-USUARIO-033 8.e: in Brazil the text names only the audience, and there is one switch", async ({ page }) => {
    await visit(page, "BR");
    await expect(notice(page).getByText(pt.CookieBanner.textUngated)).toBeVisible();
    await customize(page).click();
    await expect(switches(page)).toHaveCount(1);
    await expect(switches(page).first()).toHaveAccessibleName(pt.CookieBanner.audienceLabel);
  });

  test("BR-USUARIO-033 item 2: a failed verdict opens the gated variant, and it does not change afterwards", async ({ page }) => {
    await page.route(`**${ATTRIBUTION_GATE_ENDPOINT}`, (route) => route.fulfill({ status: 500, body: "" }));
    await page.setExtraHTTPHeaders(visitorHeaders({ country: "BR", address: uniqueAddress() }));
    await page.goto("/pt");
    await expect(notice(page).getByText(pt.CookieBanner.textGated)).toBeVisible();
    await customize(page).click();
    await expect(switches(page)).toHaveCount(3);
    await page.waitForTimeout(500);
    await expect(notice(page).getByText(pt.CookieBanner.textGated)).toBeVisible();
  });

  test("spec §3: Tab order is the policy link, Customize, Decline, Accept; open, the switches and Save", async ({ page }) => {
    await visit(page, "PT");
    await notice(page).getByRole("link", { name: pt.CookieBanner.policyLink }).focus();
    const order: string[] = [];
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("Tab");
      order.push(await page.evaluate(() => document.activeElement?.textContent?.trim() ?? ""));
    }
    expect(order).toEqual([pt.CookieBanner.customize, pt.CookieBanner.decline, pt.CookieBanner.accept]);

    await customize(page).focus();
    await page.keyboard.press("Enter");
    const opened: string[] = [];
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Tab");
      opened.push(await page.evaluate(() => document.activeElement?.getAttribute("role") ?? document.activeElement?.textContent?.trim() ?? ""));
    }
    expect(opened).toEqual(["switch", "switch", "switch", pt.CookieBanner.save]);

    // Esc folds the switches back and returns the focus to Customize, saving nothing.
    await page.keyboard.press("Escape");
    await expect(customize(page)).toHaveAttribute("aria-expanded", "false");
    await expect(customize(page)).toBeFocused();
    expect(await storedAnswer(page)).toBeNull();
  });
});

test.describe("answering", () => {
  test("BR-USUARIO-033 8.b and 8.c.i: Decline switches the three off, does not reload, writes nothing and moves the focus to the content", async ({ page }) => {
    const captures: Request[] = [];
    page.on("request", (req) => {
      if (new URL(req.url()).pathname === "/api/attribution" && req.method() === "POST") captures.push(req);
    });
    await visit(page, "PT", undefined, PARTNER_PATH);
    const decline = notice(page).getByRole("button", { name: /^decline$/i });
    await page.evaluate(() => ((window as unknown as { __sameLoad: boolean }).__sameLoad = true));
    await decline.click();
    await expect(notice(page)).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __sameLoad?: boolean }).__sameLoad)).toBe(true);
    expect(await storedAnswer(page)).toEqual({ attribution: "denied", origin: "denied", audience: "denied" });
    await expect(page.locator("#main-content")).toBeFocused();
    expect((await page.context().cookies()).find((c) => c.name === ATTRIBUTION_COOKIE)).toBeUndefined();
    // The capture the page sent before the answer was refused like every other.
    for (const capture of captures) {
      expect(await (await capture.response())!.json()).toMatchObject({ click_id: null, consent_required: true });
    }
  });

  test("BR-USUARIO-033 8.b: Save with every switch off is Decline", async ({ page }) => {
    await visit(page, "PT");
    await customize(page).click();
    await notice(page).getByRole("button", { name: pt.CookieBanner.save }).click();
    await expect(notice(page)).toHaveCount(0);
    expect(await storedAnswer(page)).toEqual({ attribution: "denied", origin: "denied", audience: "denied" });
    await expect(page.locator("#main-content")).toBeFocused();
  });

  test("BR-USUARIO-033 8.c.iii: only the origin, on a partner page: no tuggi_attr, the Play link carries the label and no token", async ({ page }) => {
    await page.route(`**${ATTRIBUTION_IP_PATH}`, (route) => route.fulfill({ status: 204 }));
    await visit(page, "PT", value("denied", "granted", "denied"), PARTNER_PATH);
    await expect(notice(page)).toHaveCount(0);
    const play = page.locator('a[href*="play.google.com"]:visible').first();
    await expect.poll(async () => (await play.getAttribute("href")) ?? "").toContain("utm_source");
    const href = (await play.getAttribute("href"))!;
    expect(href).not.toContain("tuggi_click_");
    expect(href).not.toContain("partner_id_");
    await page.waitForTimeout(1500);
    expect((await page.context().cookies()).find((c) => c.name === ATTRIBUTION_COOKIE)).toBeUndefined();
  });

  test("BR-USUARIO-033 8.c.ii: only the attribution, on a partner page: the token goes and the origin label does not", async ({ page }) => {
    await page.route(`**${ATTRIBUTION_IP_PATH}`, (route) => route.fulfill({ status: 204 }));
    await visit(page, "PT", value("granted", "denied", "denied"), PARTNER_PATH);
    const play = page.locator('a[href*="play.google.com"]:visible').first();
    await expect.poll(async () => (await play.getAttribute("href")) ?? "").toContain("tuggi_click_");
    expect(await play.getAttribute("href")).not.toContain("utm_");
  });

  test("BR-USUARIO-033 8.d: the legacy yes brings the notice back once, with attribution and audience on and origin off, and keeps the partner", async ({ page }) => {
    await visit(page, "PT", LEGACY_CONSENT_GRANTED, PARTNER_PATH);
    await expect(notice(page)).toBeVisible();
    await customize(page).click();
    expect(await checkedStates(page)).toEqual(["true", "false", "true"]);
    // Until the new answer, the old yes still counts for the partner.
    const play = page.locator('a[href*="play.google.com"]:visible').first();
    await expect.poll(async () => (await play.getAttribute("href")) ?? "").toContain("tuggi_click_");
    expect(await play.getAttribute("href")).not.toContain("utm_");
  });

  test("BR-USUARIO-033 8.e: in Brazil the capture runs as before, with no answer at all", async ({ page }) => {
    const captures: Request[] = [];
    page.on("request", (req) => {
      if (new URL(req.url()).pathname === "/api/attribution" && req.method() === "POST") captures.push(req);
    });
    await page.route(`**${ATTRIBUTION_IP_PATH}`, (route) => route.fulfill({ status: 204 }));
    await visit(page, "BR", undefined, PARTNER_PATH);
    await expect(notice(page)).toBeVisible();
    await expect.poll(() => captures.length).toBeGreaterThan(0);
    const answer = await (await captures[0].response())!.json();
    expect(answer.click_id).toMatch(/^[0-9a-f-]{36}$/);
    const play = page.locator('a[href*="play.google.com"]:visible').first();
    await expect.poll(async () => (await play.getAttribute("href")) ?? "").toContain("tuggi_click_");
    expect(await play.getAttribute("href")).toContain("utm_source");
  });
});

test.describe("the way back, from the footer", () => {
  test("BR-USUARIO-033 item 9: the footer reopens the switches in the stored state, focus on the first; one switch off changes only that one", async ({ page }) => {
    await visit(page, "PT", value("granted", "denied", "granted"));
    await expect(notice(page)).toHaveCount(0);

    const footerButton = page.getByRole("button", { name: pt.Footer.cookiePreferences });
    await footerButton.focus();
    await page.keyboard.press("Enter");
    await expect(notice(page)).toBeVisible();
    await expect(customize(page)).toHaveAttribute("aria-expanded", "true");
    expect(await checkedStates(page)).toEqual(["true", "false", "true"]);
    await expect(switches(page).first()).toBeFocused();

    // Esc closes the whole card without saving and gives the focus back.
    await page.keyboard.press("Escape");
    await expect(notice(page)).toHaveCount(0);
    await expect(footerButton).toBeFocused();
    expect(await storedAnswer(page)).toEqual({ attribution: "granted", origin: "denied", audience: "granted" });

    // Withdraw the audience only: the same gesture that gave it.
    await page.keyboard.press("Enter");
    await switches(page).nth(2).press("Space");
    await Promise.all([page.waitForEvent("load"), notice(page).getByRole("button", { name: pt.CookieBanner.save }).click()]);
    expect(await storedAnswer(page)).toEqual({ attribution: "granted", origin: "denied", audience: "denied" });
  });

  test("BR-USUARIO-033 item 9: withdrawing the attribution erases tuggi_attr", async ({ page }) => {
    await page.route(`**${ATTRIBUTION_IP_PATH}`, (route) => route.fulfill({ status: 204 }));
    // A first touch already planted, as the capture plants it: host-only, path /.
    const firstTouch = serializeAttribution({ partner_id: PARTNER_ID, click_id: CLICK_ID, ts: new Date().toISOString() });
    await page.context().addCookies([
      { name: ATTRIBUTION_COOKIE, value: encodeURIComponent(firstTouch), domain: appCookieDomain(), path: "/" },
    ]);
    await visit(page, "PT", value("granted", "granted", "denied"));

    await page.getByRole("button", { name: pt.Footer.cookiePreferences }).click();
    // The whole row is the target, as a thumb finds it.
    await notice(page).getByText(pt.CookieBanner.partnerLabel).click();
    await expect(switches(page).first()).toHaveAttribute("aria-checked", "false");
    await Promise.all([page.waitForEvent("load"), notice(page).getByRole("button", { name: pt.CookieBanner.save }).click()]);
    const answer = parseConsent((await page.context().cookies()).find((c) => c.name === CONSENT_KEY)?.value);
    expect(answer?.answers).toEqual({ attribution: "denied", origin: "granted", audience: "denied" });
    expect((await page.context().cookies()).find((c) => c.name === ATTRIBUTION_COOKIE)).toBeUndefined();
  });
});

test("BR-USUARIO-028 item 1: the policy carries the anchor the notice links to", async ({ page }) => {
  await page.goto("/pt/trust-center/privacy-policy");
  await expect(page.locator("li#cookies")).toContainText("tuggi_cookie_consent");
});
