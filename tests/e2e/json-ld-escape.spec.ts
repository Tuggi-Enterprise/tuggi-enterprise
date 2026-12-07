import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { jsonLdHtml } from "../../src/lib/json-ld";

/**
 * Every JSON-LD block of the site is written by one helper, `jsonLdHtml`
 * (src/lib/json-ld.ts, #1485), which escapes the `<` that `JSON.stringify`
 * leaves raw. A raw `</script>` in a string (a creator's name, a route title)
 * closes the tag and runs the markup after it on www.tuggi.app.
 *
 * The scan parses every .tsx under src/ with the TypeScript compiler and finds
 * each `<script type="application/ld+json">`: its body must be
 * `{ __html: jsonLdHtml(...) }`. A new block written with `JSON.stringify`
 * goes red here before it ships. route-author.spec.ts proves the same thing
 * on a served page, with the hostile name.
 */

const SRC = path.join(__dirname, "..", "..", "src");

function tsxFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return tsxFiles(full);
    return entry.name.endsWith(".tsx") ? [full] : [];
  });
}

interface LdScript {
  where: string;
  html: string;
}

function ldScripts(file: string): LdScript[] {
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: LdScript[] = [];
  const visit = (node: ts.Node) => {
    const opening = ts.isJsxSelfClosingElement(node) ? node : ts.isJsxElement(node) ? node.openingElement : null;
    if (opening && opening.tagName.getText(source) === "script") {
      const attrs = opening.attributes.properties.filter(ts.isJsxAttribute);
      const attr = (name: string) => attrs.find((a) => a.name.getText(source) === name);
      const type = attr("type")?.initializer;
      if (type && ts.isStringLiteral(type) && type.text === "application/ld+json") {
        const { line } = source.getLineAndCharacterOfPosition(opening.getStart(source));
        found.push({
          where: `${path.relative(SRC, file)}:${line + 1}`,
          html: attr("dangerouslySetInnerHTML")?.initializer?.getText(source) ?? "",
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const scripts = tsxFiles(SRC).flatMap(ldScripts);

test.describe("JSON-LD is escaped by one helper (#1485)", () => {
  test("the scan finds the site's JSON-LD blocks", () => {
    // Home, tours, country, state, route, updates, update, drive, coverage, creators, and the two global components.
    expect(scripts.length).toBeGreaterThanOrEqual(13);
  });

  test("every <script type=\"application/ld+json\"> is written by jsonLdHtml", () => {
    const offenders = scripts.filter((s) => !/^\{\s*\{\s*__html:\s*jsonLdHtml\(/.test(s.html)).map((s) => `${s.where} ${s.html}`);
    expect(offenders).toEqual([]);
  });

  test("jsonLdHtml leaves no '<' in the HTML and parses back to the same value", () => {
    const hostile = { name: "</script><svg/onload=alert()>", note: "<!-- a < b -->" };
    const html = jsonLdHtml(hostile);
    expect(html).not.toContain("<");
    expect(JSON.parse(html)).toEqual(hostile);
  });
});
