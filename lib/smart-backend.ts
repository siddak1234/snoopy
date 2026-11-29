/**
 * Connect your EHR (backend ADR-0050, D1; the owner's item 1 of 2026-11-03:
 * "Our goal is to be agnostic"): a SMART provider. Two kinds, one form:
 *
 * - `smart-backend` (SMART Backend Services, ADR-0050) is connected through
 *   Connections' key form, as a pasted-key provider is, and the platform
 *   signs with its own key for that vendor.
 * - `smart-launch` (SMART App Launch, ADR-0054; the EHR since then) is
 *   connected by signing in: the vendor and the clinic's address go to
 *   `authorize` as `credentials`, and the browser goes to the EHR's own
 *   sign-in page and comes back as an OAuth connect does. One sign-in serves
 *   every flow in the workspace.
 *
 * **The vendor is its row** (Round 22, backend ADR-0055; the owner,
 * 2026-11-28: "agnostic meant that a user can select any ehr from
 * connections as vendors"): each vendor the platform lists is its own row
 * (`vendorChoices`, `lib/connection-rows.ts`), so the vendor a form sends is
 * the row's, never picked in the form. ~~A picker of radios from two or more
 * `vendors`, and the bare "Sign in" until one was picked~~ until Round 22.
 * What every EHR needs is the connection's own step — the clinic's address,
 * asked only of a vendor with no fixed one (`fhirBaseUrl`), behind
 * "Type the address your EHR team gave you" — and what one vendor needs is
 * its card (`card`), the dialog's first page (the owner, 2026-11-28: "if
 * there are items that are required globally from all ehrs then it should
 * be part of its own step saved in connections, if it is locally to a vendor
 * like epic then it should be in its own pop up card"). Nothing secret is
 * typed. A refusal is said in the spec's words, by its reason — the
 * backend's `snoopy-backend/docs/openapi/connections.yaml`, where each is
 * defined once. The same rules and words as the app's.
 *
 * Pure, and loaded by its unit test as it is: no React and no `@/` import.
 */

/** A vendor a sign-in can begin with: the providers read's `vendors` entry (backend ADR-0055). */
export type SmartVendor = {
  id: string;
  label: string;
  icon?: string;
  test?: true;
  /** The one address every clinic of this vendor shares; present, no address is asked. */
  fhirBaseUrl?: string;
  /** What the clinic does before anyone signs in: the dialog's first page. */
  card?: { title: string; steps: string[]; copy: string };
};

/** A provider whose Connect opens the key form: a pasted key's, or a SMART Backend Services EHR's. */
export function opensKeyForm(authType: string | undefined | null): boolean {
  return authType === "api-key" || authType === "smart-backend";
}

/** A provider whose Connect opens the sign-in form: an EHR a person signs in to (ADR-0054). */
export function opensSignInForm(authType: string | undefined | null): boolean {
  return authType === "smart-launch";
}

/** A SMART provider, of either kind: drawn as its vendors' rows. */
export function isSmart(authType: string | undefined | null): boolean {
  return authType === "smart-backend" || opensSignInForm(authType);
}

/**
 * The vendor a row's press begins with: its `vendors` entry, which only a
 * vendor whose key the platform holds has; `undefined` for any other.
 */
export function smartVendor(
  provider: { vendors?: readonly SmartVendor[] },
  vendorId: string,
): SmartVendor | undefined {
  return provider.vendors?.find((vendor) => vendor.id === vendorId);
}

/**
 * What a sign-in sends as `credentials` (backend ADR-0055): the vendor, and
 * the address typed — none for a vendor with a fixed address, which the
 * platform then uses.
 */
export function signInCredentials(
  vendor: Pick<SmartVendor, "id" | "fhirBaseUrl">,
  typed?: string,
): { vendor: string; fhirBaseUrl?: string } {
  const address = vendor.fhirBaseUrl ? "" : (typed ?? "").trim();
  return { vendor: vendor.id, ...(address ? { fhirBaseUrl: address } : {}) };
}

/**
 * A press that signs in at once (the session's reading of the task's step
 * 4): a vendor with a fixed address and no card, nothing to replace — Epic's
 * test system. Any other opens the dialog.
 */
export function signsInAtOnce(
  vendor: Pick<SmartVendor, "fhirBaseUrl" | "card">,
  replaces: string | null,
  skipCard = false,
): boolean {
  return Boolean(vendor.fhirBaseUrl) && (!vendor.card || skipCard) && !replaces;
}

/** The link that opens the address box, for a vendor with no fixed address (the owner's D6). */
export const EHR_ADDRESS_LINK = "Type the address your EHR team gave you";

/** The card's buttons (the owner's D6): Continue goes on to the sign-in, Not now closes. */
export const CARD_CONTINUE = "Continue";
export const CARD_NOT_NOW = "Not now";

/** The card's copy button: "Copy for your Epic team" (D6; another vendor's, the session's pattern). */
export function copyForTeam(label: string): string {
  return `Copy for your ${label} team`;
}

/** A card's steps as the client numbers them: "1. …", "2. …", "3. …" (backend ADR-0055). */
export function numberedSteps(steps: readonly string[]): string[] {
  return steps.map((step, index) => `${index + 1}. ${step}`);
}

/**
 * The form's values, as `KeyFields` posts them — each `credential:<name>`,
 * the vendor as `credential:vendor` — by name, each trimmed.
 */
export function postedCredentials(form: {
  entries(): Iterable<[string, unknown]>;
}): Record<string, string> {
  const credentials: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (!key.startsWith("credential:") || typeof value !== "string") continue;
    credentials[key.slice("credential:".length)] = value.trim();
  }
  return credentials;
}

/**
 * The sign-in's button, named by its vendor from the platform's whole label —
 * "Sign in with Epic", "Sign in with Epic (test system)" — so a clinic sees
 * which system it signs in to (the session's D1, Round 22).
 */
export function signInLabel(label: string): string {
  return `Sign in with ${label}`;
}

/**
 * The connect refusals the platform names for a FHIR address
 * (`connectProviderWithKey`'s 400), in the spec's words — all three, as
 * drawn here; the app adds them too (the session's decision of Round 21,
 * Stage 2's review, finding 6).
 */
export const SMART_BACKEND_REFUSALS: Record<string, string> = {
  fhir_address_refused: "Use the https address your EHR team gave you.",
  fhir_not_answering: "That address didn't answer as a FHIR server.",
  ehr_not_activated:
    "Your EHR hasn't turned on Autom8x yet. Ask your EHR team to activate it.",
};

/** A connect's 400 in words, when its reason is one of those; else `null`. */
export function smartBackendRefusal(
  status: number,
  details: Record<string, unknown> | undefined,
): string | null {
  return said(SMART_BACKEND_REFUSALS, status === 400, details);
}

/**
 * A sign-in's begin refusals (`beginConnectionAuthorization`'s 400 for an
 * EHR sign-in, ADR-0054), in the spec's words: the two addresses the key
 * form's refusals name too, and an EHR without the sign-in.
 */
export const EHR_SIGN_IN_REFUSALS: Record<string, string> = {
  fhir_address_refused: SMART_BACKEND_REFUSALS.fhir_address_refused,
  fhir_not_answering: SMART_BACKEND_REFUSALS.fhir_not_answering,
  ehr_sign_in_unsupported:
    "That EHR doesn't offer the sign-in Autom8x uses. Ask your EHR team.",
};

/** The 409 `account_mismatch`'s first sentence: what is so, without the question. */
const EHR_ACCOUNT_MISMATCH_SAID =
  "This workspace is signed in to another EHR address.";

/**
 * The begin's 409 `account_mismatch`: another address than the one the
 * workspace is signed in to. Nothing was started; its question is answered
 * by Replace, which begins again naming the live connection.
 */
export const EHR_ACCOUNT_MISMATCH = `${EHR_ACCOUNT_MISMATCH_SAID} Replace it?`;

/**
 * The 409's words in the sign-in form: its question only while Replace can
 * answer it — the live connection known to the form — and its first
 * sentence alone while the connections are read again (the session's D3,
 * Round 22).
 */
export function accountMismatch(canReplace: boolean): string {
  return canReplace ? EHR_ACCOUNT_MISMATCH : EHR_ACCOUNT_MISMATCH_SAID;
}

/** The button that answers it (the session's wording, Round 22). */
export const EHR_REPLACE = "Replace";

/**
 * A sign-in's begin refused, in words: a 400 by its reason, or the 409
 * `account_mismatch`, which can be replaced; `null` for any other answer,
 * which keeps the platform's.
 */
export function ehrSignInRefusal(
  status: number,
  details: Record<string, unknown> | undefined,
): { message: string; replaceable: boolean } | null {
  if (status === 409 && details?.reason === "account_mismatch")
    return { message: EHR_ACCOUNT_MISMATCH, replaceable: true };
  const message = said(EHR_SIGN_IN_REFUSALS, status === 400, details);
  return message === null ? null : { message, replaceable: false };
}

/**
 * The reasons a sign-in comes back refused with (the callback's
 * `status=error&reason=`, ADR-0054), in the spec's words — the three a person
 * can act on.
 */
export const EHR_SIGN_IN_RETURNS: Record<string, string> = {
  no_refresh_token:
    "Your EHR team needs to allow a lasting sign-in for Autom8x. Ask them, then sign in again.",
  fhir_address_refused: SMART_BACKEND_REFUSALS.fhir_address_refused,
  fhir_not_answering: SMART_BACKEND_REFUSALS.fhir_not_answering,
};

/**
 * A refused return's words, by its reason; `null` for any other token, or
 * none — and own properties only, so a crafted reason finds nothing.
 */
export function ehrSignInReturn(reason: unknown): string | null {
  return typeof reason === "string" &&
    Object.hasOwn(EHR_SIGN_IN_RETURNS, reason)
    ? EHR_SIGN_IN_RETURNS[reason]
    : null;
}

function said(
  table: Record<string, string>,
  applies: boolean,
  details: Record<string, unknown> | undefined,
): string | null {
  const reason = details?.reason;
  return applies && typeof reason === "string" && Object.hasOwn(table, reason)
    ? table[reason]
    : null;
}
