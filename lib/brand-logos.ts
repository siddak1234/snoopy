/**
 * A vendor's mark on the one connection row, by the icon name the platform
 * sends (`ConnectionProvider.icon`, and each EHR vendor's `icon`, backend
 * ADR-0055; BUILD-PLAN 25.4.18: a name "a client draws from the vendor's own
 * approved image, bundled with the client, before it falls back to its icon
 * set — still a name, never a URL"). How a connection is drawn has one home,
 * `snoopy-backend/providers/README.md`, "The face"; this file holds only the
 * files and their records.
 *
 * **Build 21 (spec A4; the session's S12).** Every connection is the same row
 * — a 24 × 24 mark, the name beside it, the account's email under it — and our
 * own Connect / Disconnect (the owner's build 20 items 6 and 7, and his
 * ~04:15Z: "we will list on apples app store not intuits. so we do not need
 * that"):
 *
 * - `QuickBooksLogo` — the round QuickBooks symbol, cropped square from
 *   Intuit's preferred logo file the site already bundled, its pixels
 *   unchanged (`QUICKBOOKS_SYMBOL` records the source and the crop; the test
 *   holds both files' sha256). The app's file, byte for byte
 *   (`snoopy-mobile/assets/vendors/quickbooks-symbol.png`). ~~The full logo on the row,
 *   Intuit's "Connect to QuickBooks" button image and "Disconnect from
 *   QuickBooks"~~ until Build 21: Intuit's rules bind apps listed on the
 *   QuickBooks App Store, and Autom8x is not.
 * - `GoogleLogo` — the design's own Google glyph (`components/ui/ProviderGlyph.tsx`),
 *   in the row's text colour (`snoopy-backend/providers/google.json`, the session's S29).
 * - **The four EHR vendors** (Round 22, ADR-0055; the owner's D3 and D4 of
 *   2026-11-29: "we have permission, we are just showing the logo and name",
 *   "see if there are other official logos allowed if not use that but ensure
 *   ui/ux standard"): `EpicLogo`, `OracleHealthLogo`, `EClinicalWorksLogo`,
 *   `AthenahealthLogo` — each vendor's own file, unaltered, fitted inside the
 *   row's 24 × 24 box (never stretched, never cropped). `BRAND_FILE_SOURCES`
 *   records where each came from, the day it was read and why it was chosen;
 *   the vendors' own rules are each one's section 9 in
 *   `snoopy-backend/providers/ehr/<vendor>.md`.
 * - Any other name: the icon set, as before. The EHR provider's own `FirstAid`
 *   is never a vendor's mark: an EHR connection draws its vendor's.
 *
 * No React and no `@/` import here: the unit test loads this file as it is.
 */

export type BrandMark =
  | {
      kind: "image";
      src: string;
      alt: string;
      /**
       * The ground a vendor's rules allow it on, where the page's own may not
       * be one: `white` is drawn behind the mark, in its 24 × 24 box, in both
       * themes (athenahealth's).
       */
      ground?: "white";
    }
  | { kind: "glyph"; provider: "google" | "microsoft" | "apple"; alt: string };

/**
 * Where the QuickBooks symbol came from: the left square of Intuit's preferred
 * logo (2345 × 600), whose round symbol is exactly 536 × 536 at its top-left
 * corner — measured by the app's lane: its green and white pixels span columns
 * and rows 0–535, and the wordmark begins at column 610. The spec named a
 * 600 × 600 box; the symbol's own square keeps it centred in the row's mark.
 */
export const QUICKBOOKS_SYMBOL = {
  file: "public/vendors/quickbooks-symbol.png",
  source: "public/vendors/quickbooks-logo.png",
  sourceSha256:
    "67fcdc67a032a068feeecddecb0cd9f4d12020dddb199a3c155837abef3cc2eb",
  crop: { left: 0, top: 0, width: 536, height: 536 },
} as const;

const BRAND_MARKS: Readonly<Record<string, BrandMark>> = {
  QuickBooksLogo: {
    kind: "image",
    src: "/vendors/quickbooks-symbol.png",
    alt: "QuickBooks",
  },
  GoogleLogo: { kind: "glyph", provider: "google", alt: "Google" },
  EpicLogo: { kind: "image", src: "/vendors/epic-logo.svg", alt: "Epic" },
  OracleHealthLogo: {
    kind: "image",
    src: "/vendors/oracle-health-icon.png",
    alt: "Oracle Health",
  },
  EClinicalWorksLogo: {
    kind: "image",
    src: "/vendors/eclinicalworks-icon.png",
    alt: "eClinicalWorks",
  },
  // athenahealth's brand guidelines: "The brand symbol should only ever be
  // used on white, cream or hero purple backgrounds." The website's dark
  // ground is none of them, so its own white is drawn behind it — the mark's
  // box itself, square, no border: no "holding shape" (the session's choice).
  AthenahealthLogo: {
    kind: "image",
    src: "/vendors/athenahealth-icon.png",
    alt: "athenahealth",
    ground: "white",
  },
};

/** Every bundled file and its sha256. */
export const BRAND_FILE_SHA256 = {
  // https://digitalasset.intuit.com/content/dam/intuit/sa/en_us/quickbooks/brand-design-guidelines/quickbooks-brand-preferred-logo-50-50-black-external.png
  // — the crop's source.
  "public/vendors/quickbooks-logo.png":
    "67fcdc67a032a068feeecddecb0cd9f4d12020dddb199a3c155837abef3cc2eb",
  // …-50-50-white-external.png
  "public/vendors/quickbooks-logo-reversed.png":
    "3837c7d32394cc53f9785d02a307cfa71fa5b602b2be159964e02cdcd735b21e",
  // QUICKBOOKS_SYMBOL's crop of the first, as the app bundles it.
  "public/vendors/quickbooks-symbol.png":
    "616e1f163e195b6267d2ff92735a40db13f83ca04c42af97060b702694ecaf9b",
  // https://huggingface.co/datasets/huggingface/brand-assets/resolve/233827f481bf0f0f413795f1f3cd1b131f77e55a/hf-logo-monochrome.svg
  // — Hugging Face's official monochrome logo, drawn inline by
  // `components/ui/HuggingFaceLogo.tsx`; the app's `assets/vendors/` file, byte
  // for byte.
  "public/vendors/hf-logo-monochrome.svg":
    "87ac947dc4f0a9146fcd42aad52b657909bef9860eb284c651a6690e935e0595",
  "public/vendors/epic-logo.svg":
    "6fe2bf6f52e7088b13213df058522e53390e8e349c103cc797af2913df27a2f3",
  "public/vendors/oracle-health-icon.png":
    "b3ad291d75a80c3514e5b056da003553d9cfee21d136fa310f72a0d69ad029e6",
  "public/vendors/eclinicalworks-icon.png":
    "13e563a2b15be7f53dddc25560e9ec449db304381cb162b4b432febf77520ead",
  "public/vendors/athenahealth-icon.png":
    "54ab26235a196a0ff0efe35ca1102a136ee97555cb6c847bc1e769ed2c4d0c6f",
} as const;

/**
 * Where each EHR vendor's file came from (Round 22, ADR-0055): its address,
 * the day it was read, and why this file — in the order the session set for
 * D4: the vendor's red Epic logo for Epic (its own rule names it); for each
 * other vendor, the square mark its own website serves as its icon, viewed
 * first; else its official logo. Every file is the vendor's bytes, unaltered,
 * and the same file the app bundles. None has a reversed version; each is
 * drawn as it is on both themes, athenahealth's on its white (`ground`).
 */
export const BRAND_FILE_SOURCES = {
  "public/vendors/epic-logo.svg": {
    url: "https://fhir.epic.com/Resources/openepic_marketing",
    read: "2026-11-29",
    why: 'The open.epic press kit\'s "Epic/Epic Logo.svg", the red Epic logo: one fill, no script, no external reference. Epic\'s Marketing Guidelines: "The red Epic logo should only be used in a list of EHRs you integrate with, where all logos are the same size." Epic publishes no square mark and no reversed logo.',
  },
  "public/vendors/oracle-health-icon.png": {
    url: "https://www.oracle.com/asset/web/favicons/favicon-192.png",
    read: "2026-11-29",
    why: "Oracle's own O, the 192 x 192 icon in the favicons folder oracle.com/health serves its icon from: the largest there, its bytes the same to every client.",
  },
  "public/vendors/eclinicalworks-icon.png": {
    url: "https://www.eclinicalworks.com/wp-content/uploads/2024/02/favicon_new.png",
    read: "2026-11-29",
    why: "eClinicalWorks' own icon, the file its website names for its 32, 192 and apple-touch icons: a 32 x 32 square.",
  },
  "public/vendors/athenahealth-icon.png": {
    url: "https://docs.athenahealth.com/athena.png",
    read: "2026-11-29",
    why: 'athenahealth\'s brand symbol, the leaf, as its own developer and marketplace sites serve it for their icon: a 32 x 32 square on a clear ground. Its brand page keeps the symbol for "app icons, favicons".',
  },
} as const;

/**
 * The vendor's mark for an icon name, or null: a brand name resolves before
 * the icon set, and any other name still falls back there. Own keys only, so a
 * provider naming `constructor` has no mark.
 */
export function brandMark(icon: string | null | undefined): BrandMark | null {
  const key = icon?.trim();
  if (!key || !Object.hasOwn(BRAND_MARKS, key)) return null;
  return BRAND_MARKS[key] ?? null;
}

/** The names that draw a vendor's own mark — for tests and diagnostics. */
export const BRAND_MARK_NAMES: readonly string[] = Object.keys(BRAND_MARKS);
