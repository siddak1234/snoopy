import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import ts from "typescript";
import {
  BRAND_FILE_SHA256,
  BRAND_FILE_SOURCES,
  BRAND_MARK_NAMES,
  QUICKBOOKS_SYMBOL,
  brandMark,
} from "../lib/brand-logos.ts";

/**
 * A vendor's mark on the one connection row (Build 21, spec A4; the session's
 * S12; the owner's build 20 items 6–8 and his ~04:15Z: "we will list on apples
 * app store not intuits. so we do not need that"): QuickBooks' round symbol —
 * a square crop of Intuit's preferred logo, its pixels unchanged — and the
 * design's own Google glyph, each at 24; no Intuit button image and no
 * "Disconnect from QuickBooks". Every bundled file is held to its sha256.
 * Round 22 (backend ADR-0055; the owner's D3 and D4 of 2026-11-29): the four
 * EHR vendors' own files, each held to its source, the day it was read and
 * its sha256, the same files the app bundles; and no page draws a connection
 * without its mark (`snoopy-backend/providers/README.md`, "The face").
 */

const root = resolve(import.meta.dirname, "..");
const read = (path) => readFileSync(join(root, path));
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

test("every bundled vendor file is held to its sha256 — the symbol the app bundles, byte for byte — and nothing else is in public/vendors/", () => {
  assert.deepEqual(BRAND_FILE_SHA256, {
    "public/vendors/quickbooks-logo.png":
      "67fcdc67a032a068feeecddecb0cd9f4d12020dddb199a3c155837abef3cc2eb",
    "public/vendors/quickbooks-logo-reversed.png":
      "3837c7d32394cc53f9785d02a307cfa71fa5b602b2be159964e02cdcd735b21e",
    // snoopy-mobile assets/vendors/quickbooks-symbol.png's sha256.
    "public/vendors/quickbooks-symbol.png":
      "616e1f163e195b6267d2ff92735a40db13f83ca04c42af97060b702694ecaf9b",
    // Hugging Face's brand assets' hf-logo-monochrome.svg at dataset revision
    // 233827f4, its LFS oid (the owner's F3, 2026-11-04).
    "public/vendors/hf-logo-monochrome.svg":
      "87ac947dc4f0a9146fcd42aad52b657909bef9860eb284c651a6690e935e0595",
    // Round 22: the four EHR vendors' files, the app's byte for byte.
    "public/vendors/epic-logo.svg":
      "6fe2bf6f52e7088b13213df058522e53390e8e349c103cc797af2913df27a2f3",
    "public/vendors/oracle-health-icon.png":
      "b3ad291d75a80c3514e5b056da003553d9cfee21d136fa310f72a0d69ad029e6",
    "public/vendors/eclinicalworks-icon.png":
      "13e563a2b15be7f53dddc25560e9ec449db304381cb162b4b432febf77520ead",
    "public/vendors/athenahealth-icon.png":
      "54ab26235a196a0ff0efe35ca1102a136ee97555cb6c847bc1e769ed2c4d0c6f",
  });
  for (const [path, expected] of Object.entries(BRAND_FILE_SHA256)) {
    assert.equal(sha256(read(path)), expected, path);
  }
  assert.deepEqual(
    readdirSync(join(root, "public/vendors")).sort(),
    Object.keys(BRAND_FILE_SHA256)
      .map((path) => path.slice("public/vendors/".length))
      .sort(),
  );
});

test("the QuickBooks symbol is the preferred logo's top-left 536 × 536, from the file the record names", () => {
  assert.equal(QUICKBOOKS_SYMBOL.file, "public/vendors/quickbooks-symbol.png");
  assert.equal(QUICKBOOKS_SYMBOL.source, "public/vendors/quickbooks-logo.png");
  assert.equal(
    sha256(read(QUICKBOOKS_SYMBOL.source)),
    QUICKBOOKS_SYMBOL.sourceSha256,
  );
  assert.deepEqual(QUICKBOOKS_SYMBOL.crop, {
    left: 0,
    top: 0,
    width: 536,
    height: 536,
  });
  // Its size, read from the PNG's header; the source's own 2345 × 600.
  const symbol = read(QUICKBOOKS_SYMBOL.file);
  assert.equal(symbol.readUInt32BE(16), 536);
  assert.equal(symbol.readUInt32BE(20), 536);
  const logo = read(QUICKBOOKS_SYMBOL.source);
  assert.equal(logo.readUInt32BE(16), 2345);
  assert.equal(logo.readUInt32BE(20), 600);
});

test("Round 22: each EHR vendor's file is the vendor's own, from the address recorded on the day it was read — Epic's red logo, then each other's own square icon — unaltered, and Epic's SVG holds no script, no external reference and no event attribute", () => {
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(BRAND_FILE_SOURCES).map(([path, { url, read }]) => [
        path,
        [url, read],
      ]),
    ),
    {
      "public/vendors/epic-logo.svg": [
        "https://fhir.epic.com/Resources/openepic_marketing",
        "2026-11-29",
      ],
      "public/vendors/oracle-health-icon.png": [
        "https://www.oracle.com/asset/web/favicons/favicon-192.png",
        "2026-11-29",
      ],
      "public/vendors/eclinicalworks-icon.png": [
        "https://www.eclinicalworks.com/wp-content/uploads/2024/02/favicon_new.png",
        "2026-11-29",
      ],
      "public/vendors/athenahealth-icon.png": [
        "https://docs.athenahealth.com/athena.png",
        "2026-11-29",
      ],
    },
  );
  for (const [path, { why }] of Object.entries(BRAND_FILE_SOURCES)) {
    assert.ok(Object.hasOwn(BRAND_FILE_SHA256, path), path);
    assert.ok(why.length > 40, `${path} says why it was chosen`);
  }
  // Epic's own rule, quoted where its file is recorded.
  assert.match(
    BRAND_FILE_SOURCES["public/vendors/epic-logo.svg"].why,
    /where all logos are the same size/u,
  );
  const epic = read("public/vendors/epic-logo.svg").toString("utf8");
  assert.match(epic, /viewBox="0 0 304\.01 115\.23"/u);
  assert.match(epic, /fill: #d31e47;/u);
  assert.doesNotMatch(
    epic,
    /<script|<foreignObject|href=|url\(|@import|\son[a-z]+=/iu,
  );
  // Each PNG's size, read from its header: a square icon.
  for (const [path, size] of [
    ["public/vendors/oracle-health-icon.png", 192],
    ["public/vendors/eclinicalworks-icon.png", 32],
    ["public/vendors/athenahealth-icon.png", 32],
  ]) {
    const png = read(path);
    assert.deepEqual(
      [png.readUInt32BE(16), png.readUInt32BE(20)],
      [size, size],
      path,
    );
  }
});

test("Round 22: the four EHR vendors' marks resolve by the names the platform sends, each a checked file, fitted in the row's box; athenahealth's on the white its rules allow; the EHR's own FirstAid is no mark", () => {
  assert.deepEqual(
    [
      "EpicLogo",
      "OracleHealthLogo",
      "EClinicalWorksLogo",
      "AthenahealthLogo",
    ].map((name) => [name, brandMark(name)]),
    [
      [
        "EpicLogo",
        { kind: "image", src: "/vendors/epic-logo.svg", alt: "Epic" },
      ],
      [
        "OracleHealthLogo",
        {
          kind: "image",
          src: "/vendors/oracle-health-icon.png",
          alt: "Oracle Health",
        },
      ],
      [
        "EClinicalWorksLogo",
        {
          kind: "image",
          src: "/vendors/eclinicalworks-icon.png",
          alt: "eClinicalWorks",
        },
      ],
      [
        "AthenahealthLogo",
        {
          kind: "image",
          src: "/vendors/athenahealth-icon.png",
          alt: "athenahealth",
          ground: "white",
        },
      ],
    ],
  );
  for (const name of BRAND_MARK_NAMES) {
    const mark = brandMark(name);
    if (mark.kind === "image")
      assert.ok(Object.hasOwn(BRAND_FILE_SHA256, `public${mark.src}`), name);
  }
  assert.equal(brandMark("FirstAid"), null);
  const row = read("components/dashboard/ConnectionRow.tsx").toString("utf8");
  // Fitted, never stretched or cropped; the white ground a token, both themes.
  assert.match(
    row,
    /"size-6 shrink-0 bg-\[var\(--mark-ground-white\)\] object-contain"/u,
  );
  assert.match(row, /: "size-6 shrink-0 object-contain"/u);
  assert.match(
    read("app/globals.css").toString("utf8"),
    /--mark-ground-white: #ffffff;/u,
  );
});

test("no page draws a connection without its mark: every connection row names one, and an EHR's is its vendor's", () => {
  const MARKS = new Set(["ConnectionMark", "NoneMark", "GlyphMark"]);
  const rows = [];
  for (const path of websiteModules()) {
    // The row's own file passes its caller's props through.
    if (
      !path.endsWith(".tsx") ||
      path === "components/dashboard/ConnectionRow.tsx"
    )
      continue;
    const source = ts.createSourceFile(
      path,
      read(path).toString("utf8"),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    const visit = (node) => {
      if (
        (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
        ["ConnectionRow", "ConnectionRowBody"].includes(node.tagName.getText())
      ) {
        const mark = node.attributes.properties.find(
          (attribute) =>
            ts.isJsxAttribute(attribute) && attribute.name.getText() === "mark",
        );
        let drawn = mark?.initializer?.expression;
        // A choice between marks: each side is one.
        const sides =
          drawn && ts.isConditionalExpression(drawn)
            ? [drawn.whenTrue, drawn.whenFalse]
            : [drawn];
        const named = sides.map((side) => {
          while (side && ts.isParenthesizedExpression(side))
            side = side.expression;
          return side &&
            (ts.isJsxSelfClosingElement(side) || ts.isJsxElement(side))
            ? (ts.isJsxElement(side)
                ? side.openingElement
                : side
              ).tagName.getText()
            : null;
        });
        rows.push(
          `${path}: ${named.every((tag) => MARKS.has(tag)) ? "ok" : named.join("|")}`,
        );
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  assert.ok(rows.length >= 8, `${rows.length} rows found`);
  assert.deepEqual(
    rows.filter((row) => !row.endsWith(": ok")),
    [],
  );
  // An EHR vendor's row draws its vendor's icon, and a named connection its face.
  const code = (path) => read(path).toString("utf8");
  assert.match(
    code("app/account/connections/ConnectionsPanel.tsx"),
    /mark=\{<ConnectionMark icon=\{choice\.icon\} \/>\}\s+name=\{choice\.label\}/u,
  );
  assert.match(
    code("app/account/flows/VendorRows.tsx"),
    /row,\s*name: choice\.label,\s*icon: choice\.icon,/u,
  );
  assert.match(
    code("app/account/flows/[subscriptionId]/page.tsx"),
    /<ConnectionMark icon=\{faceOf\(chosen\)\.icon\} \/>/u,
  );
  for (const page of [
    "app/account/flows/[subscriptionId]/setup/page.tsx",
    "app/account/flows/[subscriptionId]/vendor/page.tsx",
  ])
    assert.match(
      code(page),
      /displayName: face\.name,\s*icon: face\.icon,/u,
      page,
    );
});

test("a mark is resolved by the provider's icon name alone: QuickBooks' symbol, Google's glyph, the four EHR vendors' files, and any other name none", () => {
  assert.deepEqual(BRAND_MARK_NAMES, [
    "QuickBooksLogo",
    "GoogleLogo",
    "EpicLogo",
    "OracleHealthLogo",
    "EClinicalWorksLogo",
    "AthenahealthLogo",
  ]);
  assert.deepEqual(brandMark("QuickBooksLogo"), {
    kind: "image",
    src: "/vendors/quickbooks-symbol.png",
    alt: "QuickBooks",
  });
  assert.deepEqual(brandMark("GoogleLogo"), {
    kind: "glyph",
    provider: "google",
    alt: "Google",
  });
  // The image a row draws is a checked file.
  assert.ok(
    Object.hasOwn(
      BRAND_FILE_SHA256,
      `public${brandMark("QuickBooksLogo").src}`,
    ),
  );
  for (const name of [
    "PlugsConnected",
    "quickbooks",
    "quickbooksLogo",
    "toString",
    "constructor",
    "__proto__",
    "",
    null,
    undefined,
  ]) {
    assert.equal(brandMark(name), null, String(name));
  }
});

test("a row draws a mark at 24 × 24, the vendor's file as it is — never re-encoded — and no Intuit button anywhere", () => {
  const row = read("components/dashboard/ConnectionRow.tsx").toString("utf8");
  assert.match(row, /width=\{24\}\s+height=\{24\}\s+unoptimized/u);
  assert.doesNotMatch(row, /object-cover|object-fill/u);
  assert.match(
    row,
    /<ProviderGlyph provider=\{mark\.provider\} size=\{24\} \/>/u,
  );
  assert.match(row, /export const CONNECTION_ROW =\s*"flex min-h-16 /u);
  // Gone with the owner's ~04:15Z: the button image, its words, its styles.
  const css = read("app/globals.css").toString("utf8");
  assert.doesNotMatch(css, /vendor-connect|vendor-logo/u);
  for (const path of websiteModules()) {
    // Code only: a comment may say what was removed.
    const code = read(path)
      .toString("utf8")
      .replace(/\/\*[\s\S]*?\*\//gu, "")
      .replace(/^\s*\/\/.*$/gmu, "")
      .replace(/\{\/\*[\s\S]*?\*\/\}/gu, "");
    assert.doesNotMatch(
      code,
      /connect-to-quickbooks|Connect to QuickBooks|Disconnect from QuickBooks|VendorConnectButton/u,
      path,
    );
  }
});

/** The website's own modules, parsed, less the generated contracts. */
function websiteModules() {
  const found = [];
  const walk = (directory) => {
    for (const entry of readdirSync(join(root, directory), {
      withFileTypes: true,
    })) {
      const path = `${directory}/${entry.name}`;
      if (entry.isDirectory()) {
        if (path !== "lib/generated") walk(path);
      } else if (/\.tsx?$/u.test(entry.name)) found.push(path);
    }
  };
  for (const directory of ["app", "components", "lib"]) walk(directory);
  return found;
}

test("QuickBooks is never 'QB' or 'QBO' in words a person reads (Intuit's co-branding guidelines, p24)", () => {
  const said = [];
  for (const path of websiteModules()) {
    const source = ts.createSourceFile(
      path,
      read(path).toString("utf8"),
      ts.ScriptTarget.Latest,
      true,
      path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const visit = (node) => {
      if (
        (ts.isStringLiteralLike(node) || ts.isJsxText(node)) &&
        /\bQBO?\b/u.test(node.text)
      )
        said.push(`${path}: ${node.text.trim()}`);
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  assert.deepEqual(said, []);
});
