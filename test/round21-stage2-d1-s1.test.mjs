import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { after, test } from "node:test";
import { connectionLine } from "../lib/connection-rows.ts";
import { outsideOnError } from "../lib/domain-only.ts";
import { approveExpiredBy } from "../lib/run-progress.ts";
import {
  SMART_BACKEND_REFUSALS,
  opensKeyForm,
  smartBackendRefusal,
} from "../lib/smart-backend.ts";
import { visibleWords } from "./blocks-harness.mjs";
import {
  cleanupLoaded,
  code,
  draw,
  load,
  platform,
  platformError,
  read,
  root,
  tree,
} from "./round21-stage2-harness.mjs";

/**
 * Round 21, Stage 2 on the website, D1 and S1 (the client half of backend PR
 * #266, 50a24f7; the same words as the app's): Connect your EHR, and S1-8
 * and S1-11 as the platform sends them now. C3 is
 * `round21-stage2-c3.test.mjs`; D1's e2e half is `e2e/ehr-connect.spec.ts`.
 */

const KEY_FIELDS = "app/account/connections/KeyFields.tsx";

after(cleanupLoaded);

const EHR = {
  providerId: "ehr-fhir",
  displayName: "EHR",
  description:
    "Reads visit notes from your EHR. It never changes your records.",
  icon: "FirstAid",
  scopes: [],
  authType: "smart-backend",
  credentialFields: [
    {
      name: "fhirBaseUrl",
      label: "FHIR address",
      secret: false,
      help: "Your EHR team gives you this address.",
    },
  ],
  vendors: [
    { id: "epic-test", label: "Epic (test system)" },
    { id: "epic", label: "Epic" },
  ],
};

test("D1: the EHR's Connect opens the key form, as a pasted key's does; OAuth and a public service's do not", () => {
  assert.equal(opensKeyForm("api-key"), true);
  assert.equal(opensKeyForm("smart-backend"), true);
  for (const authType of ["oauth2", "none", undefined])
    assert.equal(opensKeyForm(authType), false);
  const panel = code("app/account/connections/ConnectionsPanel.tsx");
  // Round 22: an EHR a person signs in to is its vendors' rows, each its own
  // dialog (`round22-four-ehrs.test.mjs`); a SMART Backend Services EHR's
  // vendor row opens the key form with its vendor.
  assert.match(
    panel,
    /if \(opensKeyForm\(provider\.authType\)\) \{\s*openKeyForm\(provider\);/u,
  );
  assert.match(
    panel,
    /if \(opensKeyForm\(provider\.authType\)\) \{\s*openKeyForm\(provider, vendor\);/u,
  );
});

test("D1, Round 22: the key form's vendor is its row's, sent unseen — no picker — then the FHIR address with its help; a pasted key's form, no vendor", async () => {
  const { KeyFields } = await load(KEY_FIELDS);
  const markup = draw(KeyFields, { provider: EHR, vendor: "epic" });
  assert.deepEqual(visibleWords(markup), [
    "FHIR address",
    "Your EHR team gives you this address.",
  ]);
  const nodes = tree(markup);
  assert.equal(nodes.filter((node) => node.attrs.type === "radio").length, 0);
  assert.equal(
    nodes.filter((node) => node.attrs.role === "radiogroup").length,
    0,
  );
  const hidden = nodes.find((node) => node.attrs.name === "credential:vendor");
  assert.deepEqual([hidden.attrs.type, hidden.attrs.value], ["hidden", "epic"]);
  const address = nodes.find(
    (node) => node.attrs.name === "credential:fhirBaseUrl",
  );
  assert.equal(address.attrs.type, "text");
  // Without a vendor (the sign-in's address box), no vendor field.
  assert.equal(
    tree(draw(KeyFields, { provider: EHR })).filter(
      (node) => node.attrs.name === "credential:vendor",
    ).length,
    0,
  );

  const key = tree(
    draw(KeyFields, {
      provider: {
        ...EHR,
        authType: "api-key",
        vendors: undefined,
        credentialFields: [
          {
            name: "apiKey",
            label: "API key",
            secret: true,
            help: "Fixture value.",
          },
        ],
      },
    }),
  );
  assert.equal(
    key.filter((node) => node.attrs.name === "credential:vendor").length,
    0,
  );
  assert.equal(
    key.find((node) => node.attrs.name === "credential:apiKey").attrs.type,
    "password",
  );
});

test("D1: an address the platform will not use is said by its reason, in the spec's words — all three, which the app adds too (finding 6); any other refusal keeps the platform's", () => {
  assert.deepEqual(SMART_BACKEND_REFUSALS, {
    fhir_address_refused: "Use the https address your EHR team gave you.",
    fhir_not_answering: "That address didn't answer as a FHIR server.",
    ehr_not_activated:
      "Your EHR hasn't turned on Autom8x yet. Ask your EHR team to activate it.",
  });
  for (const [reason, words] of Object.entries(SMART_BACKEND_REFUSALS))
    assert.equal(smartBackendRefusal(400, { reason }), words);
  assert.equal(
    smartBackendRefusal(400, { reason: "credential_invalid" }),
    null,
  );
  assert.equal(
    smartBackendRefusal(409, { reason: "fhir_not_answering" }),
    null,
  );
  assert.equal(smartBackendRefusal(400, undefined), null);
  const actions = code("app/account/connections/actions.ts");
  assert.match(
    actions,
    /error: smartBackendRefusal\(error\.status, error\.details\) \?\? error\.message,/u,
  );
});

test("D1: the EHR's row, connected, names the clinic's host; another key's row with no email says Connected", () => {
  const connection = {
    id: "c1",
    providerId: "ehr-fhir",
    status: "connected",
    externalAccount: { displayName: "fhir.clinic.example.test" },
    usedByCount: 0,
  };
  assert.deepEqual(connectionLine(connection, "smart-backend", "EHR"), {
    text: "fhir.clinic.example.test",
    tone: "muted",
  });
  assert.deepEqual(connectionLine(connection, "api-key", "Fixture"), {
    text: "Connected",
    tone: "muted",
  });
  assert.deepEqual(connectionLine(undefined, "smart-backend", "EHR"), {
    text: "Not connected",
    tone: "muted",
  });
});

/** Every source and record a person reads here: app, components, lib (not its generated copies) and the two documents. */
function sources() {
  const walk = (dir) =>
    readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory())
        return path === join("lib", "generated") ? [] : walk(path);
      return /\.(?:tsx?|mjs|md)$/u.test(entry.name) ? [path] : [];
    });
  return [
    ...walk("app"),
    ...walk("components"),
    ...walk("lib"),
    "docs/ARCHITECTURE.md",
    "README.md",
  ].map((path) => relative(root, resolve(root, path)));
}

test("S1-8, S1-11: the outside sign-in screen and the expired approval wait for no stage — nothing says the platform holds them back", () => {
  for (const path of sources())
    assert.doesNotMatch(
      read(path),
      /before Stage 2|BUILD-PLAN 29\.4\.6/u,
      `${path} still says the platform does not send it before Stage 2`,
    );
});

test("S1-11: the account area's error screen, its session kept, makes ONE read that names the active workspace — its 403 outside_org_domain is the sign-ins to remove; any other answer, or no active workspace (then nothing is read), none", async () => {
  const asked = [];
  const answering = (outcome) => async (path) => {
    asked.push(path);
    if (outcome instanceof Error) throw outcome;
    return outcome;
  };
  const refused = (status, details) =>
    Object.assign(new Error("Forbidden"), { status, details });
  const kept = { user: { activeWorkspaceId: "w 1" } };
  assert.deepEqual(
    await outsideOnError(
      kept,
      answering(
        refused(403, {
          reason: "outside_org_domain",
          providers: ["google", "apple"],
        }),
      ),
    ),
    ["google", "apple"],
  );
  assert.deepEqual(asked, ["/v1/workspaces/w%201/members"]);
  for (const outcome of [
    { members: [] },
    refused(403, { requiredRole: "owner" }),
    refused(503, undefined),
    new Error("no answer"),
  ])
    assert.equal(await outsideOnError(kept, answering(outcome)), null);
  asked.length = 0;
  for (const session of [
    { user: {} },
    null,
    { user: { activeWorkspaceId: 7 } },
  ])
    assert.equal(
      await outsideOnError(session, answering({ members: [] })),
      null,
    );
  assert.deepEqual(asked, []);
  // Only once the session is kept, and the screen drawn in place of the
  // platform's notice, its removal read again through the screen's retry.
  const screen = code("app/account/error.tsx");
  assert.match(
    screen,
    /platformApiJson\("\/v1\/session"\)\.then\(\s*async \(kept\) => \{\s*const refused = await outsideOnError\(kept, \(path\) =>\s*platformApiJson\(path\),?\s*\);/u,
  );
  assert.match(
    screen,
    /if \(outside\) return <OutsideSignIn providers=\{outside\} onRemoved=\{retry\} \/>;\s*[\s\S]*?return <PlatformUnavailable/u,
  );
});

const DECISION = "/v1/workspaces/w1/approvals/a1/decision";
const PROVIDERS = "/v1/connections/providers";
const CONNECTIONS = "/v1/workspaces/w1/connections";
const expiredBy = (providerId) => ({
  reason: "approval_expired",
  expiredBy: { reason: "connection-disconnected", providerId },
});

/** `decideApproval`'s Approve of "a1" against the platform's `answers`. */
async function approve(answers) {
  const { decideApproval } = await load("app/account/flows/actions.ts");
  platform(answers);
  const data = new FormData();
  data.set("approvalId", "a1");
  data.set("decision", "approved");
  data.set("workspaceId", "w1");
  return decideApproval(data);
}

test("S1-8b: only a 409 approval_expired whose expiredBy is a disconnect names a provider; a plain expiry, another reason or status, none", () => {
  assert.equal(approveExpiredBy(409, expiredBy("quickbooks")), "quickbooks");
  assert.equal(approveExpiredBy(409, { reason: "approval_expired" }), null);
  assert.equal(
    approveExpiredBy(409, {
      reason: "approval_expired",
      expiredBy: { reason: "later", providerId: "quickbooks" },
    }),
    null,
  );
  assert.equal(approveExpiredBy(403, expiredBy("quickbooks")), null);
});

test("S1-8b: an Approve a disconnect expired says Stage 1's two lines, the provider named as its row names it, and draws Approvals and the run pages again; a plain expiry keeps the platform's words and draws nothing", async () => {
  const words = (provider) =>
    `Expired · ${provider} was disconnected\nReconnect ${provider}, then start the run again.`;
  const refused = (providerId) =>
    platformError(
      409,
      expiredBy(providerId),
      "The approval expired: its connection was disconnected",
    );
  assert.deepEqual(
    await approve({
      [DECISION]: refused("quickbooks"),
      [PROVIDERS]: {
        providers: [
          { providerId: "quickbooks", displayName: "QuickBooks Online" },
        ],
      },
      [CONNECTIONS]: { connections: [] },
    }),
    { ok: false, error: words("QuickBooks"), state: "approval-expired" },
  );
  assert.deepEqual(globalThis.__asked, [DECISION, PROVIDERS, CONNECTIONS]);
  assert.deepEqual(globalThis.__revalidated, [
    ["/account/approvals"],
    ["/account/runs/[runId]", "page"],
  ]);
  const google = await approve({
    [DECISION]: refused("google-drive"),
    [PROVIDERS]: {
      providers: [{ providerId: "google-drive", displayName: "Google Drive" }],
    },
    [CONNECTIONS]: { connections: [] },
  });
  assert.equal(google.error, words("Google Drive"));
  // Round 22 (backend ADR-0055): an EHR connection that names its vendor is
  // named as that vendor — its connections unread, the provider's name.
  const ehr = {
    [DECISION]: refused("ehr-fhir"),
    [PROVIDERS]: {
      providers: [
        {
          providerId: "ehr-fhir",
          displayName: "EHR",
          vendorChoices: [
            { id: "epic", label: "Epic", icon: "EpicLogo", available: true },
          ],
        },
      ],
    },
  };
  const epic = await approve({
    ...ehr,
    [CONNECTIONS]: {
      connections: [
        {
          id: "c1",
          providerId: "ehr-fhir",
          status: "disconnected",
          vendor: "epic",
        },
      ],
    },
  });
  assert.equal(epic.error, words("Epic"));
  const named = await approve({
    ...ehr,
    [CONNECTIONS]: platformError(503, undefined, "Service Unavailable"),
  });
  assert.equal(named.error, words("EHR"));
  // The names unread: the provider's id, never the platform's sentence.
  const unread = await approve({
    [DECISION]: refused("google-drive"),
    [PROVIDERS]: platformError(503, undefined, "Service Unavailable"),
  });
  assert.equal(unread.error, words("google-drive"));
  const plain = await approve({
    [DECISION]: platformError(
      409,
      { reason: "approval_expired" },
      "The approval has expired",
    ),
  });
  assert.deepEqual(plain, { ok: false, error: "The approval has expired" });
  assert.deepEqual(globalThis.__asked, [DECISION]);
  assert.deepEqual(globalThis.__revalidated, []);
});

test("S1-8b: the pair says the lines in its place with no press, Approvals keeps that row Expired, and the run page offers no decision once a disconnect expired it", () => {
  const decision = code("app/account/approvals/ApprovalDecision.tsx");
  assert.match(
    decision,
    /const over = !result\.ok && result\.state === "approval-expired";\s*if \(over\) setExpired\(result\.error\);/u,
  );
  assert.match(
    decision,
    /if \(expired\)\s*return \(\s*<p\s+role="alert"\s+data-testid="decision-expired"/u,
  );
  assert.match(
    decision,
    /if \(state === "expired"\) \{\s*setOver\(\(current\) => new Set\(current\)\.add\(id\)\);\s*return;\s*\}/u,
  );
  assert.match(decision, /over\.has\(approval\.id\)\s*\? "expired"/u);
  assert.match(
    code("app/account/runs/[runId]/RunLive.tsx"),
    /form\.approvalId && !expired \? \(/u,
  );
});
