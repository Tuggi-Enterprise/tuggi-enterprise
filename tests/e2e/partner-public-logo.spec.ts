import { test, expect, type APIResponse } from "@playwright/test";

/**
 * `tuggi.app/@nome/logo` (#1574): the approved logo of a partner, which the
 * partner sheet of the app shows when the account has no photo. Same door as
 * `/@nome/photo` (BR-B2B-067 items 2.b and 5): the bytes through this server
 * and nothing of the storage to the visitor, one 404 for every name without a
 * public logo, a 503 while the database does not answer.
 *
 * Fixtures: PUBLIC_LOGO_KEYS and friends in mock-supabase-server.mjs.
 */

/** The client id inside the logo key of the double (LOGO_OWNER_ID in mock-supabase-server.mjs). */
const LOGO_OWNER_ID = "15741574-1574-4574-8574-157415741574";
const STORAGE_LEAKS = ["partner-logos", "/sign/", "token=", "storage", LOGO_OWNER_ID, ".png", "public_logo_key", "PGRST"];

async function expectNoStorageIn(res: APIResponse, label: string): Promise<void> {
  const headers = JSON.stringify(res.headers());
  const body = res.headers()["content-type"]?.startsWith("image/") ? "" : await res.text();
  for (const leak of STORAGE_LEAKS) {
    expect(headers, `${label}: headers carry ${leak}`).not.toContain(leak);
    expect(body, `${label}: body carries ${leak}`).not.toContain(leak);
  }
  expect(res.headers()["location"], label).toBeUndefined();
}

test.describe("#1574 the approved logo of a partner, by the public @", () => {
  test("BR-B2B-067 item 2.b: the logo route serves the approved PNG, cached for minutes, by both spellings of the @", async ({ request }) => {
    for (const path of ["/@e2e-logo-aprovado/logo?v=Ab12_cd-EF34", "/%40e2e-logo-aprovado/logo", "/@@e2e-logo-aprovado/logo"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(200);
      expect(res.headers()["content-type"], path).toBe("image/png");
      expect(res.headers()["cache-control"], path).toBe("public, max-age=300");
      expect(res.headers()["x-content-type-options"], path).toBe("nosniff");
      const bytes = await res.body();
      expect([...bytes.subarray(0, 4)], path).toEqual([0x89, 0x50, 0x4e, 0x47]);
      await expectNoStorageIn(res, path);
    }
  });

  test("BR-B2B-067 item 5: one 404 for every name without a public logo, the same as the photo door's", async ({ request }) => {
    const answers = new Set<string>();
    const names = [
      "nao.existe", // the function answers null
      "E2E-Logo-Aprovado", // another spelling: the function matches the exact @
      "e2e-logo-sumido", // the object could not be read
      "e2e-logo-svg", // the object is not a raster image: an SVG would run script on this origin
      "x".repeat(65), // never worth asking the database
    ];
    for (const name of names) {
      const res = await request.get(`/@${name}/logo`, { maxRedirects: 0 });
      expect(res.status(), name).toBe(404);
      await expectNoStorageIn(res, name);
      answers.add(JSON.stringify([res.headers()["content-type"], res.headers()["cache-control"], await res.text()]));
    }
    const photo = await request.get("/@nao.existe/photo", { maxRedirects: 0 });
    expect(photo.status()).toBe(404);
    answers.add(JSON.stringify([photo.headers()["content-type"], photo.headers()["cache-control"], await photo.text()]));
    expect([...answers]).toHaveLength(1);
  });

  test("BR-B2B-067 item 5: a database that did not answer, or a function not deployed yet, is a 503 with no detail", async ({ request }) => {
    for (const name of ["e2e-logo-instavel", "e2e-logo-sem-funcao"]) {
      const res = await request.get(`/@${name}/logo`, { maxRedirects: 0 });
      expect(res.status(), name).toBe(503);
      expect(res.headers()["cache-control"], name).toBe("no-store");
      expect(await res.text(), name).toBe("Unavailable");
      await expectNoStorageIn(res, name);
    }
  });
});
