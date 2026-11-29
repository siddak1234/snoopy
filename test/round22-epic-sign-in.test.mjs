import assert from "node:assert/strict";
import { after, test } from "node:test";
import {
  SIGN_IN_AGAIN_LABEL,
  actionLabel,
  connectionAction,
  connectionLine,
} from "../lib/connection-rows.ts";
import { STARTED_FROM_EHR, startedByLine } from "../lib/run-progress.ts";
import {
  CARD_CONTINUE,
  CARD_NOT_NOW,
  EHR_ACCOUNT_MISMATCH,
  EHR_ADDRESS_LINK,
  EHR_SIGN_IN_REFUSALS,
  accountMismatch,
  EHR_SIGN_IN_RETURNS,
  copyForTeam,
  ehrSignInRefusal,
  ehrSignInReturn,
  isSmart,
  numberedSteps,
  opensKeyForm,
  opensSignInForm,
  postedCredentials,
  signInCredentials,
  signInLabel,
  signsInAtOnce,
  smartVendor,
} from "../lib/smart-backend.ts";
import { withCallbackStatus } from "../app/account/connections/pending-connect.ts";
import { visibleWords } from "./blocks-harness.mjs";
import {
  cleanupLoaded,
  code,
  draw,
  load,
  platform,
  platformError,
  read,
  tree,
} from "./round21-stage2-harness.mjs";

/**
 * Round 22 on the website, against snoopy-backend 6cc381f's contract (PR
 * #306 on #305): the EHR a person signs in to (backend ADR-0054, `authType`
 * `smart-launch`) and the run an EHR's hook started (ADR-0053, `startedBy`);
 * since f387149's (PR #309, ADR-0055) each vendor its own row and its own
 * dialog — Replace, its card, the sign-in, the address behind its link —
 * whose begin is the OAuth connect's, carrying `credentials`; every refusal
 * is in the words `snoopy-backend/docs/openapi/connections.yaml` defines
 * once; a sign-in to do again is "Sign in again". The rows, the faces and
 * the marks are `round22-four-ehrs.test.mjs`; the presses run in the fixture
 * suite (`e2e/ehr-connect.spec.ts`); this file holds the sign-in's rules,
 * words and wiring.
 */

after(cleanupLoaded);

const SPEC = read("lib/generated/snoopy-backend/docs/openapi/connections.yaml");
const AUTOMATIONS = read(
  "lib/generated/snoopy-backend/docs/openapi/automations.yaml",
);
const CONNECTIONS_TYPES = read(
  "lib/generated/platform-contracts/connections.d.ts",
);
const AUTOMATIONS_TYPES = read(
  "lib/generated/platform-contracts/automations.d.ts",
);
/** The spec's prose, its folded lines joined, so a sentence is found whole. */
const prose = SPEC.replace(/\s*\n\s*/gu, " ");

const EHR = {
  providerId: "ehr-fhir",
  displayName: "EHR",
  description:
    "Reads and writes visit notes in your EHR, once someone at your clinic signs in.",
  icon: "FirstAid",
  scopes: [],
  authType: "smart-launch",
  credentialFields: [
    {
      name: "fhirBaseUrl",
      label: "FHIR address",
      secret: false,
      help: "Your EHR team gives you this address.",
    },
  ],
  vendors: [
    {
      id: "epic-test",
      label: "Epic (test system)",
      icon: "EpicLogo",
      test: true,
      fhirBaseUrl: "https://fhir.epic.example.test/api/FHIR/R4",
    },
    {
      id: "epic",
      label: "Epic",
      icon: "EpicLogo",
      card: {
        title: "Before you sign in",
        steps: [
          "Your Epic team downloads Autom8x Code Check.",
          "They give Epic access to the people who will sign in.",
          "Sign in with the Epic account your flows should use.",
        ],
        copy: 'Please download the Epic app "Autom8x Code Check" (client ID fixture-client).',
      },
    },
  ],
};
const [EPIC_TEST, EPIC] = EHR.vendors;

test("R22: the contract pinned keeps smart-launch, authorize's credentials — the address optional since f387149 (ADR-0055) — and a run's startedBy", () => {
  assert.match(SPEC, /enum: \[oauth2, api-key, smart-backend, smart-launch\]/u);
  assert.match(
    CONNECTIONS_TYPES,
    /authType: "oauth2" \| "api-key" \| "smart-backend" \| "smart-launch"/u,
  );
  assert.match(
    CONNECTIONS_TYPES,
    /credentials\?: \{\s*(?:\/\*\*[\s\S]*?\*\/\s*)?vendor: string;\s*(?:\/\*\*[\s\S]*?\*\/\s*)?fhirBaseUrl\?: string;\s*\}/u,
  );
  assert.match(
    AUTOMATIONS_TYPES,
    /startedBy\?: "schedule" \| "webhook" \| "manual" \| "provider-event"/u,
  );
  assert.match(AUTOMATIONS, /startedBy:\n\s+type: string/u);
});

test("R22: an EHR a person signs in to opens a vendor's dialog, not the key form; either SMART kind is drawn as its vendors", () => {
  assert.equal(opensSignInForm("smart-launch"), true);
  assert.equal(opensKeyForm("smart-launch"), false);
  for (const authType of ["oauth2", "api-key", "smart-backend", "none", null])
    assert.equal(opensSignInForm(authType), false);
  for (const authType of ["smart-launch", "smart-backend"])
    assert.equal(isSmart(authType), true);
  for (const authType of ["oauth2", "api-key", "none", undefined])
    assert.equal(isSmart(authType), false);
  assert.equal(smartVendor(EHR, "epic"), EPIC);
  // A vendor whose key is not held has no `vendors` entry: nothing begins.
  assert.equal(smartVendor(EHR, "athenahealth"), undefined);
  const panel = code("app/account/connections/ConnectionsPanel.tsx");
  assert.match(
    panel,
    /\{signingIn && signingInProvider \? \(\s*<SignInDialog/u,
  );
  assert.doesNotMatch(panel, /opensSignInForm/u);
});

test("R22, ADR-0055: a press signs in at once only for a fixed address with no card and nothing to replace; a sign-in done again skips the card", () => {
  assert.equal(signsInAtOnce(EPIC_TEST, null), true);
  assert.equal(signsInAtOnce(EPIC_TEST, "c1"), false);
  assert.equal(signsInAtOnce(EPIC, null), false);
  assert.equal(signsInAtOnce(EPIC, null, true), false);
  const fixedWithCard = { ...EPIC, fhirBaseUrl: "https://x.example.test" };
  assert.equal(signsInAtOnce(fixedWithCard, null), false);
  assert.equal(signsInAtOnce(fixedWithCard, null, true), true);
  // The credentials: the vendor, and the address typed only where none is fixed.
  assert.deepEqual(signInCredentials(EPIC_TEST, "https://typed.example.test"), {
    vendor: "epic-test",
  });
  assert.deepEqual(signInCredentials(EPIC, " https://typed.example.test "), {
    vendor: "epic",
    fhirBaseUrl: "https://typed.example.test",
  });
  assert.deepEqual(signInCredentials(EPIC, "  "), { vendor: "epic" });
  assert.deepEqual(signInCredentials(EPIC), { vendor: "epic" });
});

test("R22: the sign-in button is named by its vendor, from the platform's whole label — never a name of ours, and never the bare Sign in", () => {
  assert.equal(signInLabel("Epic"), "Sign in with Epic");
  assert.equal(
    signInLabel("Epic (test system)"),
    "Sign in with Epic (test system)",
  );
  assert.equal(signInLabel("athenahealth"), "Sign in with athenahealth");
  const form = code("app/account/connections/SignInDialog.tsx");
  assert.doesNotMatch(form, /Epic/u, "no vendor is named in the dialog's code");
  assert.doesNotMatch(form, /"Sign in"/u);
  assert.doesNotMatch(code("lib/smart-backend.ts"), /export const SIGN_IN\b/u);
});

/** The dialog for `vendor`, drawn as its first page. */
async function dialog(props) {
  const { SignInDialog } = await load(
    "app/account/connections/SignInDialog.tsx",
  );
  return draw(SignInDialog, {
    provider: EHR,
    replaces: null,
    workspaceId: "w1",
    onAlready() {},
    onClose() {},
    onReread() {},
    ...props,
  });
}

test("R22, the owner's D6: a vendor's card is its dialog's first page — its title, its steps numbered, Copy for your {label} team, Continue and Not now", async () => {
  assert.deepEqual(numberedSteps(EPIC.card.steps), [
    "1. Your Epic team downloads Autom8x Code Check.",
    "2. They give Epic access to the people who will sign in.",
    "3. Sign in with the Epic account your flows should use.",
  ]);
  assert.equal(copyForTeam("Epic"), "Copy for your Epic team");
  assert.equal(
    copyForTeam("Oracle Health"),
    "Copy for your Oracle Health team",
  );
  assert.deepEqual([CARD_CONTINUE, CARD_NOT_NOW], ["Continue", "Not now"]);
  const card = await dialog({ vendor: EPIC });
  assert.deepEqual(visibleWords(card), [
    "Before you sign in",
    "1. Your Epic team downloads Autom8x Code Check.",
    "2. They give Epic access to the people who will sign in.",
    "3. Sign in with the Epic account your flows should use.",
    "Copy for your Epic team",
    "Not now",
    "Continue",
  ]);
  // The copy is the card's own, never drawn until refused to the clipboard.
  assert.doesNotMatch(card, /fixture-client/u);
  // Done again: no card, the sign-in.
  assert.doesNotMatch(
    await dialog({ vendor: EPIC, skipCard: true }),
    /Before you sign in/u,
  );
});

test("R22, the owner's D6: the sign-in asks the address only behind Type the address your EHR team gave you — no box, no button until it is opened", async () => {
  assert.equal(EHR_ADDRESS_LINK, "Type the address your EHR team gave you");
  const signIn = await dialog({ vendor: EPIC, skipCard: true });
  assert.deepEqual(visibleWords(signIn), [
    "Connect Epic",
    "Type the address your EHR team gave you",
    "Cancel",
  ]);
  const nodes = tree(signIn);
  assert.equal(
    nodes.filter((node) => node.attrs.name === "credential:fhirBaseUrl").length,
    0,
  );
  assert.equal(nodes.filter((node) => node.attrs.type === "submit").length, 0);
  assert.equal(
    nodes.filter((node) => node.attrs.name === "credential:vendor").length,
    0,
    "the vendor is the row's, never a field",
  );
  const form = code("app/account/connections/SignInDialog.tsx");
  assert.match(
    form,
    /\{addressOpen \? \(\s*<KeyFields provider=\{provider\} \/>\s*\) : \(\s*<button\s+type="button"\s+onClick=\{\(\) => setAddressOpen\(true\)\}/u,
  );
  assert.match(
    form,
    /\{addressOpen \? \(\s*<Button type="submit" disabled=\{pending\}>\s*\{pending \? "Working…" : signInLabel\(vendor\.label\)\}/u,
  );
});

test("R22, ADR-0055: another EHR live, the dialog asks Replace first in the 409's words — Cancel or Replace — and Replace names it, on to the card or the sign-in", async () => {
  const replace = await dialog({ vendor: EPIC, replaces: "c1", live: "c1" });
  assert.deepEqual(visibleWords(replace), [
    "Connect Epic",
    EHR_ACCOUNT_MISMATCH,
    "Cancel",
    "Replace",
  ]);
  const form = code("app/account/connections/SignInDialog.tsx");
  assert.match(
    form,
    /useState<Page>\(\s*replaces \? "replace" : card \? "card" : "sign-in",?\s*\)/u,
  );
  assert.match(
    form,
    /const named = live \?\? replaces \?\? undefined;\s*setReplacing\(named\);\s*onward\("replace", named\);/u,
  );
  // On: the card, else the sign-in — begun at once for a fixed address.
  assert.match(
    form,
    /if \(from === "replace" && card\) setPage\("card"\);\s*else if \(vendor\.fhirBaseUrl\) begin\(replaceConnectionId\);\s*else setPage\("sign-in"\);/u,
  );
  assert.match(form, /onClick=\{\(\) => onward\("card", replacing\)\}/u);
  assert.match(form, /begin\(replacing\);/u);
});

test("R22: the begin carries the vendor and any address as credentials, and Replace the live connection; a sign-in leaves for the EHR's page", async () => {
  const { beginConnectionAuthorization } = await load(
    "app/account/connections/actions.ts",
  );
  const path = "/v1/workspaces/w1/connections/authorize";
  platform({
    [path]: {
      outcome: "authorization-required",
      authorizationUrl: "https://ehr.example.test/authorize?state=s",
      expiresAt: "2026-11-25T12:00:00.000Z",
    },
  });
  assert.deepEqual(
    await beginConnectionAuthorization("w1", "ehr-fhir", {
      credentials: {
        vendor: " epic ",
        fhirBaseUrl: " https://fhir.clinic.example.test/r4 ",
      },
    }),
    {
      ok: true,
      authorizationUrl: "https://ehr.example.test/authorize?state=s",
    },
  );
  assert.deepEqual(JSON.parse(globalThis.__sent[0].body), {
    providerId: "ehr-fhir",
    credentials: {
      vendor: "epic",
      fhirBaseUrl: "https://fhir.clinic.example.test/r4",
    },
  });
  await beginConnectionAuthorization("w1", "ehr-fhir", {
    credentials: { vendor: "epic", fhirBaseUrl: "https://x.example.test" },
    replaceConnectionId: "c1",
  });
  assert.equal(JSON.parse(globalThis.__sent[1].body).replaceConnectionId, "c1");
  // An OAuth connect carries neither.
  await beginConnectionAuthorization("w1", "quickbooks");
  assert.deepEqual(JSON.parse(globalThis.__sent[2].body), {
    providerId: "quickbooks",
  });
  // ADR-0055: a vendor with a fixed address sends none.
  await beginConnectionAuthorization("w1", "ehr-fhir", {
    credentials: { vendor: "epic-test" },
  });
  assert.deepEqual(JSON.parse(globalThis.__sent[3].body), {
    providerId: "ehr-fhir",
    credentials: { vendor: "epic-test" },
  });
  await beginConnectionAuthorization("w1", "ehr-fhir", {
    credentials: { vendor: "epic-test", fhirBaseUrl: " " },
  });
  assert.deepEqual(JSON.parse(globalThis.__sent[4].body).credentials, {
    vendor: "epic-test",
  });
  // Nothing is sent without a vendor.
  platform({});
  assert.deepEqual(
    await beginConnectionAuthorization("w1", "ehr-fhir", {
      credentials: { vendor: " ", fhirBaseUrl: "https://x.example.test" },
    }),
    { ok: false, error: "Complete every required credential field" },
  );
  assert.deepEqual(globalThis.__asked, []);
  const starter = code("app/account/connections/start-connect.ts");
  assert.match(
    starter,
    /beginConnectionAuthorization\(\s*workspaceId,\s*providerId,\s*signIn,?\s*\)/u,
  );
  assert.match(
    starter,
    /window\.location\.assign\(result\.authorizationUrl\)/u,
  );
});

test("R22: each begin refusal is the spec's words — 400 by its reason, 409 account_mismatch replaceable — and any other keeps the platform's", async () => {
  for (const words of [
    ...Object.values(EHR_SIGN_IN_REFUSALS),
    EHR_ACCOUNT_MISMATCH,
  ])
    assert.ok(prose.includes(`"${words}"`), `the spec defines "${words}"`);
  assert.deepEqual(Object.keys(EHR_SIGN_IN_REFUSALS), [
    "fhir_address_refused",
    "fhir_not_answering",
    "ehr_sign_in_unsupported",
  ]);
  for (const [reason, message] of Object.entries(EHR_SIGN_IN_REFUSALS))
    assert.deepEqual(ehrSignInRefusal(400, { reason }), {
      message,
      replaceable: false,
    });
  assert.deepEqual(ehrSignInRefusal(409, { reason: "account_mismatch" }), {
    message: EHR_ACCOUNT_MISMATCH,
    replaceable: true,
  });
  for (const [status, details] of [
    [400, { reason: "credential_invalid" }],
    [400, { reason: "account_mismatch" }],
    [409, undefined],
    [409, { reason: "fhir_not_answering" }],
    [400, { reason: "constructor" }],
  ])
    assert.equal(ehrSignInRefusal(status, details), null);

  const { beginConnectionAuthorization } = await load(
    "app/account/connections/actions.ts",
  );
  const path = "/v1/workspaces/w1/connections/authorize";
  const signIn = {
    credentials: { vendor: "epic", fhirBaseUrl: "https://x.example.test" },
  };
  platform({ [path]: platformError(409, { reason: "account_mismatch" }) });
  assert.deepEqual(
    await beginConnectionAuthorization("w1", "ehr-fhir", signIn),
    {
      ok: false,
      error: EHR_ACCOUNT_MISMATCH,
      replaceable: true,
    },
  );
  platform({
    [path]: platformError(400, { reason: "ehr_sign_in_unsupported" }),
  });
  assert.deepEqual(
    await beginConnectionAuthorization("w1", "ehr-fhir", signIn),
    {
      ok: false,
      error: EHR_SIGN_IN_REFUSALS.ehr_sign_in_unsupported,
    },
  );
  platform({
    [path]: platformError(400, { reason: "credential_invalid" }, "Bad Request"),
  });
  assert.deepEqual(
    await beginConnectionAuthorization("w1", "ehr-fhir", signIn),
    {
      ok: false,
      error: "Bad Request",
    },
  );
});

test("R22: the 409 asks Replace it? only while the connection to replace is known; else its first sentence alone, and the connections are read again (the session's D3)", () => {
  assert.equal(accountMismatch(true), EHR_ACCOUNT_MISMATCH);
  assert.equal(
    accountMismatch(false),
    "This workspace is signed in to another EHR address.",
  );
  assert.ok(prose.includes(`("${accountMismatch(false)} Replace it?")`));
  const form = code("app/account/connections/SignInDialog.tsx");
  // Replace sends what the dialog holds now — never what a refused begin sent.
  assert.match(
    form,
    /const begin = \(replaceConnectionId\?: string\) => \{\s*const sent = credentials\(\);/u,
  );
  // A 409 that arrives after the address changed offers no Replace.
  assert.match(
    form,
    /if \(started\.replaceable\) \{[\s\S]*?if \(JSON\.stringify\(credentials\(\)\) !== JSON\.stringify\(sent\)\) return;\s*setMismatch\(true\);\s*if \(!live\) onReread\(\);\s*return;\s*\}/u,
  );
  // Any change to the address takes the question back.
  assert.match(
    form,
    /onChange=\{\(event\) => \{\s*event\.stopPropagation\(\);\s*setMismatch\(false\);/u,
  );
  assert.match(
    form,
    /<FormError message=\{mismatch \? accountMismatch\(Boolean\(live\)\) : error\} \/>/u,
  );
  assert.match(form, /mismatch && live \? \(/u);
  assert.match(form, /onClick=\{\(\) => begin\(live\)\}/u);
  for (const caller of [
    "app/account/connections/ConnectionsPanel.tsx",
    "app/account/flows/VendorRows.tsx",
  ]) {
    const source = code(caller);
    assert.match(source, /onReread=\{\(\) => router\.refresh\(\)\}/u, caller);
    // A press that signs in at once: its 409 is the first sentence, read again.
    assert.match(
      source,
      /started\.replaceable\s*\?\s*accountMismatch\(false\)\s*:\s*started\.message,?\s*\}\);\s*if \(started\.replaceable\) router\.refresh\(\);/u,
      caller,
    );
  }
});

test("R22: a sign-in started from a flow's Set up opens there and comes back there, the EHR chosen — never sent to Connections (the session's D4)", () => {
  const rows = code("app/account/flows/VendorRows.tsx");
  // A vendor's tap: at once, or its dialog, right here.
  assert.match(
    rows,
    /if \(signsInAtOnce\(vendor, replaces, again\)\) \{\s*connect\(row, option, vendor\);\s*return;\s*\}\s*setSigningIn\(\{/u,
  );
  // The option as read now — a read again brings the connection Replace names.
  assert.match(
    rows,
    /const signingInOption = signingIn\s*\? options\.find\(\(option\) => option\.providerId === signingIn\.providerId\)\s*: undefined;/u,
  );
  assert.match(
    rows,
    /<SignInDialog\s+provider=\{signingInOption\.signIn\}\s+vendor=\{signingIn\.vendor\}\s+replaces=\{signingIn\.replaces\}\s+live=\{signingInOption\.connection\?\.id\}[\s\S]*?returnTo=\{returnTo\}/u,
  );
  for (const page of [
    "app/account/flows/[subscriptionId]/setup/page.tsx",
    "app/account/flows/[subscriptionId]/vendor/page.tsx",
  ])
    assert.match(
      code(page),
      /\.\.\.\(provider && opensSignInForm\(provider\.authType\)\s*\? \{ signIn: provider \}\s*: \{\}\)/u,
      page,
    );
  // In a dialog over Set up's own form, its submit is its own.
  assert.match(
    code("app/account/connections/SignInDialog.tsx"),
    /event\.preventDefault\(\);\s*event\.stopPropagation\(\);\s*begin\(replacing\);/u,
  );
});

test("R22: a sign-in refused on the way back is said by its reason in the spec's words; any other token, none", () => {
  for (const words of Object.values(EHR_SIGN_IN_RETURNS))
    assert.ok(prose.includes(`"${words}"`), `the spec defines "${words}"`);
  assert.deepEqual(Object.keys(EHR_SIGN_IN_RETURNS), [
    "no_refresh_token",
    "fhir_address_refused",
    "fhir_not_answering",
  ]);
  for (const [reason, words] of Object.entries(EHR_SIGN_IN_RETURNS))
    assert.equal(ehrSignInReturn(reason), words);
  for (const reason of [
    "access_denied",
    "constructor",
    "toString",
    "",
    null,
    undefined,
    ["no_refresh_token"],
  ])
    assert.equal(ehrSignInReturn(reason), null);
  // The return keeps only a reason with words; the panel says it, and takes
  // it on to the flow page a sign-in started on.
  const landing = code("app/connections/page.tsx");
  assert.match(
    landing,
    /ehrSignInReturn\(reason\) === null \? null : String\(reason\)/u,
  );
  const panel = code("app/account/connections/ConnectionsPanel.tsx");
  assert.match(panel, /\{ehrSignInReturn\(callbackReason\) \?\?/u);
  assert.match(
    panel,
    /router\.replace\(withCallbackStatus\(back, callbackStatus, callbackReason\)\)/u,
  );
  assert.equal(
    withCallbackStatus("/account/flows/x/setup", "error", "no_refresh_token"),
    "/account/flows/x/setup?status=error&reason=no_refresh_token",
  );
  assert.equal(
    withCallbackStatus(
      "/account/flows/x/vendor?field=ehr",
      "connected",
      "no_refresh_token",
    ),
    "/account/flows/x/vendor?field=ehr&status=connected",
  );
  assert.equal(
    withCallbackStatus("/account/flows/x", "error", null),
    "/account/flows/x?status=error",
  );
  assert.match(
    code("app/account/flows/[subscriptionId]/setup/SetupForm.tsx"),
    /\{callbackRefusal \?\?/u,
  );
});

test("R22: an EHR sign-in to do again says Sign in again, its row named for a screen reader; connected, it names the clinic's host", () => {
  assert.equal(
    connectionAction("attention", "smart-launch"),
    SIGN_IN_AGAIN_LABEL,
  );
  assert.equal(SIGN_IN_AGAIN_LABEL, "Sign in again");
  for (const authType of ["oauth2", "api-key", "smart-backend", undefined])
    assert.equal(connectionAction("attention", authType), "Reconnect");
  assert.equal(connectionAction("not-connected", "smart-launch"), "Connect");
  assert.equal(connectionAction("connected", "smart-launch"), "Disconnect");
  assert.equal(actionLabel("Sign in again", "EHR"), "Sign in again to EHR");
  assert.equal(actionLabel("Connect", "EHR"), "Connect EHR");
  assert.equal(actionLabel("Disconnect", "EHR"), "Disconnect EHR");
  // Each name begins with the button's visible words (WCAG 2.5.3).
  for (const action of ["Connect", "Reconnect", "Sign in again", "Disconnect"])
    assert.ok(actionLabel(action, "EHR").startsWith(`${action} `), action);
  const connection = {
    id: "c1",
    providerId: "ehr-fhir",
    status: "connected",
    externalAccount: { displayName: "fhir.clinic.example.test" },
    usedByCount: 0,
  };
  assert.deepEqual(connectionLine(connection, "smart-launch", "EHR"), {
    text: "fhir.clinic.example.test",
    tone: "muted",
  });
  assert.deepEqual(
    connectionLine(
      {
        ...connection,
        status: "reauthorization-required",
        errorCode: "no_refresh_token",
      },
      "smart-launch",
      "EHR",
    ),
    { text: "Needs attention", tone: "warn" },
  );
  const panel = code("app/account/connections/ConnectionsPanel.tsx");
  assert.match(panel, /connectionAction\(state, provider\.authType\)/u);
  assert.match(
    panel,
    /vendorRowAction\(state, provider\.authType, \{\s*offered: Boolean\(smartVendor\(provider, choice\.id\)\),\s*connection,\s*\}\)/u,
  );
  assert.match(panel, /aria-label=\{actionLabel\(action, name\)\}/u);
  assert.equal(actionLabel("Sign in again", "Epic"), "Sign in again to Epic");
});

test("R22: the form's values are read by name, as the key form posts them", () => {
  const form = new FormData();
  form.set("credential:vendor", "epic");
  form.set("credential:fhirBaseUrl", "  https://fhir.clinic.example.test/r4 ");
  form.set("providerId", "ehr-fhir");
  assert.deepEqual(postedCredentials(form), {
    vendor: "epic",
    fhirBaseUrl: "https://fhir.clinic.example.test/r4",
  });
});

test("R22: a run an EHR's hook started says so; a person's, a schedule's, a webhook's or an older run's says nothing new — on Activity's row and the run's page", () => {
  assert.equal(startedByLine("provider-event"), STARTED_FROM_EHR);
  assert.equal(STARTED_FROM_EHR, "Started from your EHR");
  for (const startedBy of ["manual", "schedule", "webhook", undefined])
    assert.equal(startedByLine(startedBy), null);
  assert.match(
    code("app/account/runs/page.tsx"),
    /const started = startedByLine\(run\.startedBy\);/u,
  );
  const live = code("app/account/runs/[runId]/RunLive.tsx");
  assert.match(
    live,
    /const started = startedByLine\(run\.startedBy\);\s*const body = \(\s*<Group>\s*\{started \?/u,
  );
  // The subscription read names only the first way to start: nothing here
  // reads a list of them.
  assert.doesNotMatch(
    [code("app/account/runs/page.tsx"), live, code("lib/run-progress.ts")].join(
      "\n",
    ),
    /\btriggers\b/u,
  );
});
