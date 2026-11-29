import assert from "node:assert/strict";
import { after, test } from "node:test";
import { BRAND_FILE_SHA256 } from "../lib/brand-logos.ts";
import {
  VENDOR_NOT_AVAILABLE,
  connectionFace,
  connectionName,
  replacedConnection,
  unlistedConnection,
  vendorChoicesOf,
  vendorLabel,
  vendorRowAction,
  vendorRowLine,
  vendorRowState,
} from "../lib/connection-rows.ts";
import { renderToStaticMarkup } from "react-dom/server";
import { owedLines } from "../app/account/flows/vendor-path.ts";
import { loadModules } from "./blocks-harness.mjs";
import {
  STUBS,
  cleanupLoaded,
  code,
  draw,
  read,
  tree,
} from "./round21-stage2-harness.mjs";

/**
 * Round 22's four EHRs on the website (backend PR #309, f387149, and its
 * follow-up #310, b9f75c7, the contract pinned; ADR-0055;
 * the owner's D1–D6 of 2026-11-29): an EHR is its vendors' rows — each its
 * mark, its label and its state, from the providers read's `vendorChoices` —
 * one EHR connection per workspace, Replace asked first, and a connection
 * that names its vendor drawn as that vendor wherever it is named. The
 * sign-in's dialog is `round22-epic-sign-in.test.mjs`, the marks' files
 * `brand-logos.test.mjs`, the presses `e2e/ehr-connect.spec.ts`.
 */

after(cleanupLoaded);

const SPEC = read("lib/generated/snoopy-backend/docs/openapi/connections.yaml");
const TYPES = read("lib/generated/platform-contracts/connections.d.ts");

/** The providers read as #309 answers it today: Epic's test system held, the four live vendors not yet. */
const CHOICES = [
  {
    id: "epic-test",
    label: "Epic (test system)",
    icon: "EpicLogo",
    available: true,
  },
  { id: "epic", label: "Epic", icon: "EpicLogo", available: false },
  {
    id: "oracle-health",
    label: "Oracle Health",
    icon: "OracleHealthLogo",
    available: false,
  },
  {
    id: "eclinicalworks",
    label: "eClinicalWorks",
    icon: "EClinicalWorksLogo",
    available: false,
  },
  {
    id: "athenahealth",
    label: "athenahealth",
    icon: "AthenahealthLogo",
    available: false,
  },
];
const EHR = {
  providerId: "ehr-fhir",
  displayName: "EHR",
  description: "Reads and writes visit notes in your EHR.",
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
      operations: ["patients.search"],
    },
  ],
  vendorChoices: CHOICES,
};
const connected = (vendor, rest = {}) => ({
  id: "c1",
  providerId: "ehr-fhir",
  workspaceId: "w1",
  externalAccount: { displayName: "fhir.epic.example.test" },
  status: "connected",
  requiredScopes: [],
  grantedScopes: [],
  usedByCount: 1,
  ...(vendor ? { vendor } : {}),
  ...rest,
});

test("R22, ADR-0055: the contract pinned (b9f75c7's, #310) has vendorChoices, each vendor's face, and the connection's vendor", () => {
  assert.match(SPEC, /^ {8}vendorChoices:$/mu);
  assert.match(
    TYPES,
    /vendorChoices\?: \{\s*id: string;\s*label: string;\s*icon: string;\s*(?:\/\*\*[\s\S]*?\*\/\s*)?available: boolean;\s*\}\[\];/u,
  );
  for (const field of [
    "icon?: string;",
    "test?: true;",
    "fhirBaseUrl?: string;",
    "card?: {",
  ])
    assert.ok(TYPES.includes(field), field);
  assert.match(SPEC, /^ {8}vendor:\n {10}type: string/mu);
  assert.match(TYPES, /vendor\?: string;/u);
});

test("R22, the owner's D6: a vendor row's state — Not available yet, Not connected, Connected, Needs attention — and its one button, none while not available", () => {
  const [test, epic] = CHOICES;
  assert.equal(VENDOR_NOT_AVAILABLE, "Not available yet");
  assert.equal(vendorRowState(test, undefined), "not-connected");
  assert.equal(vendorRowState(epic, undefined), "unavailable");
  assert.equal(vendorRowState(test, connected("epic-test")), "connected");
  // Another vendor's connection is not this row's.
  assert.equal(vendorRowState(test, connected("epic")), "not-connected");
  assert.equal(
    vendorRowState(
      test,
      connected("epic-test", { status: "reauthorization-required" }),
    ),
    "attention",
  );
  // A connection is never drawn as not available.
  assert.equal(vendorRowState(epic, connected("epic")), "connected");
  assert.deepEqual(vendorRowLine(epic, undefined, "smart-launch"), {
    text: "Not available yet",
    tone: "muted",
  });
  assert.deepEqual(vendorRowLine(test, undefined, "smart-launch"), {
    text: "Not connected",
    tone: "muted",
  });
  assert.deepEqual(
    vendorRowLine(test, connected("epic-test"), "smart-launch"),
    {
      text: "fhir.epic.example.test",
      tone: "muted",
    },
  );
  assert.deepEqual(
    vendorRowLine(
      test,
      connected("epic-test", { status: "reauthorization-required" }),
      "smart-launch",
    ),
    { text: "Needs attention", tone: "warn" },
  );
  assert.equal(vendorRowAction("unavailable", "smart-launch"), null);
  assert.equal(vendorRowAction("not-connected", "smart-launch"), "Connect");
  assert.equal(vendorRowAction("attention", "smart-launch"), "Sign in again");
  assert.equal(vendorRowAction("connected", "smart-launch"), "Disconnect");
});

test("R22, the session's choice: a row whose vendor the platform no longer offers (not in its vendors) has Disconnect alone while its connection is live — never Sign in again, nor Connect", () => {
  const attention = connected("epic", { status: "reauthorization-required" });
  const gone = { offered: false, connection: attention };
  assert.equal(
    vendorRowAction("attention", "smart-launch", gone),
    "Disconnect",
  );
  assert.equal(
    vendorRowAction("connected", "smart-launch", {
      offered: false,
      connection: connected("epic"),
    }),
    "Disconnect",
  );
  // Disconnected at the provider: nothing live to disconnect, nothing to begin.
  assert.equal(
    vendorRowAction("attention", "smart-launch", {
      offered: false,
      connection: connected("epic", {
        status: "disconnected",
        errorCode: "refresh_failed",
      }),
    }),
    null,
  );
  assert.equal(
    vendorRowAction("not-connected", "smart-launch", { offered: false }),
    null,
  );
  // A vendor still offered, as before.
  assert.equal(
    vendorRowAction("attention", "smart-launch", {
      offered: true,
      connection: attention,
    }),
    "Sign in again",
  );
});

test("R22, ADR-0055: the rows are the platform's vendorChoices in its order; from a platform before them, its vendors, each available; none for any other provider", () => {
  assert.deepEqual(vendorChoicesOf(EHR), CHOICES);
  assert.deepEqual(
    vendorChoicesOf({
      vendors: [{ id: "epic-test", label: "Epic (test system)" }],
    }),
    [
      {
        id: "epic-test",
        label: "Epic (test system)",
        icon: "",
        available: true,
      },
    ],
  );
  assert.deepEqual(vendorChoicesOf({ icon: "QuickBooksLogo" }), []);
  assert.deepEqual(vendorChoicesOf(undefined), []);
});

test("R22, one EHR per workspace: another vendor's live connection, or one naming none, is replaced — never this vendor's own, nor one disconnected", () => {
  assert.equal(replacedConnection(undefined, "epic-test"), null);
  assert.equal(replacedConnection(connected("epic-test"), "epic-test"), null);
  assert.equal(replacedConnection(connected("epic"), "epic-test"), "c1");
  assert.equal(replacedConnection(connected(undefined), "epic-test"), "c1");
  assert.equal(
    replacedConnection(
      connected("epic", { status: "reauthorization-required" }),
      "epic-test",
    ),
    "c1",
  );
  assert.equal(
    replacedConnection(
      connected("epic", { status: "disconnected" }),
      "epic-test",
    ),
    null,
  );
  // A live connection no row draws is its own row.
  assert.equal(unlistedConnection(CHOICES, connected(undefined))?.id, "c1");
  assert.equal(
    unlistedConnection(CHOICES, connected("retired-vendor"))?.id,
    "c1",
  );
  assert.equal(unlistedConnection(CHOICES, connected("epic-test")), undefined);
  assert.equal(
    unlistedConnection(
      CHOICES,
      connected(undefined, { status: "disconnected" }),
    ),
    undefined,
  );
});

test("R22, the connected EHR's own name first: a connection naming its vendor is drawn as that vendor's mark and label, ahead of the flow's EHR; one naming none keeps its drawing", () => {
  assert.deepEqual(connectionFace(EHR, connected("epic-test"), "EHR"), {
    name: "Epic (test system)",
    icon: "EpicLogo",
  });
  assert.deepEqual(connectionFace(EHR, connected(undefined), "EHR"), {
    name: "EHR",
    icon: "FirstAid",
  });
  // A vendor the platform no longer lists: as before.
  assert.deepEqual(connectionFace(EHR, connected("gone"), "EHR"), {
    name: "EHR",
    icon: "FirstAid",
  });
  assert.equal(vendorLabel(EHR, connected("athenahealth")), "athenahealth");
  assert.equal(vendorLabel(EHR, undefined), undefined);
  // What a flow is owed, named as its row names it.
  const flow = {
    id: "s1",
    config: { ehr: "ehr-fhir" },
    setup: [{ key: "ehr", control: "connection", defaultValue: "none" }],
    unmetConnections: ["ehr-fhir"],
  };
  const declared = [
    { providerId: "ehr-fhir", displayName: "EHR", optional: true },
  ];
  assert.equal(
    owedLines(
      flow,
      declared,
      [EHR],
      () => false,
      () => "Epic",
    )[0].text,
    "Connect Epic first, or choose None.",
  );
  assert.equal(
    owedLines(
      flow,
      declared,
      [EHR],
      () => false,
      () => undefined,
    )[0].text,
    "Connect EHR first, or choose None.",
  );
});

test('R22: Set up\'s Turn on names an account it is owed as its row names it — an EHR by the vendor its connection names, "Connect Epic first." — and any other by its own name', () => {
  assert.equal(
    connectionName(EHR, [
      connected("epic", { status: "reauthorization-required" }),
    ]),
    "Epic",
  );
  assert.equal(
    connectionName(EHR, [
      connected("epic-test", { status: "disconnected", errorCode: "x" }),
    ]),
    "Epic (test system)",
  );
  // No connection, or one naming no vendor: the provider's own name.
  assert.equal(connectionName(EHR, []), "EHR");
  assert.equal(connectionName(EHR, [connected(undefined)]), "EHR");
  assert.equal(
    connectionName(
      { providerId: "quickbooks", displayName: "QuickBooks Online" },
      [connected("epic")],
    ),
    "QuickBooks Online",
  );
  // Set up's line is drawn so.
  assert.match(
    code("app/account/flows/[subscriptionId]/setup/SetupForm.tsx"),
    /setError\(\s*connectFirst\(\s*owed\s*\.map\(\(provider\) => connectionName\(provider, connections\)\)\s*\.join\(", "\),?\s*\),?\s*\);/u,
  );
});

/**
 * A client part as drawn on the server: its router a stand-in, and Next's
 * image as Node's import of its CommonJS file gives it.
 */
async function part(path) {
  const { modules, cleanup } = await loadModules([path], {
    stubs: STUBS,
    mutate: (_, source) =>
      source
        .replace(
          'import { useRouter } from "next/navigation";',
          "const useRouter = () => ({ refresh() {}, push() {}, replace() {} });",
        )
        .replace(
          'import Image from "next/image";',
          'import NextImage from "next/image"; const Image = NextImage.default ?? NextImage;',
        ),
  });
  parts.push(cleanup);
  return modules[path];
}
const parts = [];
after(() => parts.splice(0).forEach((cleanup) => cleanup()));

/** Each row's name, mark and line, and its button's name, as drawn. */
function rowsOf(markup) {
  const nodes = tree(markup);
  return nodes
    .filter(
      (node) =>
        "data-connection-row" in node.attrs || node.attrs.role === "radio",
    )
    .map((row) => {
      const inside = [];
      const walk = (node) => {
        if (node.tag) {
          inside.push(node);
          node.children.forEach(walk);
        }
      };
      row.children.forEach(walk);
      const mark = inside.find((node) => "data-mark" in node.attrs);
      const button = inside.find((node) => node.tag === "button");
      return {
        name: row.attrs["aria-label"] ?? null,
        words: inside
          .filter((node) => node.tag === "span")
          .flatMap((node) =>
            node.children
              .filter((child) => child.text)
              .map((child) => child.text.trim()),
          ),
        mark: mark
          ? [mark.attrs["data-mark"], mark.attrs.src ?? null]
          : ["none", null],
        button: button?.attrs["aria-label"] ?? null,
        checked: row.attrs["aria-checked"] ?? null,
        disabled: "disabled" in row.attrs,
      };
    });
}

/** The bundled file a mark's image draws, or what else it is. */
const file = ([kind, src]) =>
  kind === "image" && Object.hasOwn(BRAND_FILE_SHA256, `public${src}`)
    ? src
    : `${kind}:${src}`;

test("R22: Connections draws the EHR as its five rows, each its vendor's mark from a checked file, its label, its state, and one button only where a sign-in can begin", async () => {
  const { ConnectionsPanel } = await part(
    "app/account/connections/ConnectionsPanel.tsx",
  );
  const props = {
    connections: [],
    providers: [EHR],
    canManage: true,
    callbackStatus: null,
    workspaceId: "w1",
  };
  const rows = rowsOf(draw(ConnectionsPanel, props));
  assert.deepEqual(
    rows.map(({ words, mark, button }) => [words, file(mark), button]),
    [
      [
        ["Epic (test system)", "Not connected"],
        "/vendors/epic-logo.svg",
        "Connect Epic (test system)",
      ],
      [["Epic", "Not available yet"], "/vendors/epic-logo.svg", null],
      [
        ["Oracle Health", "Not available yet"],
        "/vendors/oracle-health-icon.png",
        null,
      ],
      [
        ["eClinicalWorks", "Not available yet"],
        "/vendors/eclinicalworks-icon.png",
        null,
      ],
      [
        ["athenahealth", "Not available yet"],
        "/vendors/athenahealth-icon.png",
        null,
      ],
    ],
  );
  // Connected: the clinic's host, Disconnect named by the vendor; a member, no button.
  const live = rowsOf(
    draw(ConnectionsPanel, { ...props, connections: [connected("epic-test")] }),
  );
  assert.deepEqual(
    [live[0].words, live[0].button],
    [
      ["Epic (test system)", "fhir.epic.example.test"],
      "Disconnect Epic (test system)",
    ],
  );
  assert.ok(
    rowsOf(draw(ConnectionsPanel, { ...props, canManage: false })).every(
      (row) => row.button === null,
    ),
  );
  // A live connection naming no vendor: its own row first, as before, with Disconnect alone.
  const unlisted = rowsOf(
    draw(ConnectionsPanel, { ...props, connections: [connected(undefined)] }),
  );
  assert.equal(unlisted.length, 6);
  assert.deepEqual(
    [unlisted[0].words, unlisted[0].mark[0], unlisted[0].button],
    [["EHR", "fhir.epic.example.test"], "icon", "Disconnect EHR"],
  );
  assert.equal(unlisted[1].button, "Connect Epic (test system)");
});

test("R22: a flow's vendor rows draw the EHR's vendors and None — the check on its connection's vendor, a vendor not available no choice — and a member's line says who connects", async () => {
  const { VendorRows } = await part("app/account/flows/VendorRows.tsx");
  const option = {
    providerId: "ehr-fhir",
    displayName: "EHR",
    icon: "FirstAid",
    connectable: false,
    signIn: EHR,
    authType: "smart-launch",
    connection: connected("epic-test"),
  };
  const props = {
    label: "EHR",
    options: [option],
    chosen: "ehr-fhir",
    canManage: true,
    readOnly: false,
    workspaceId: "w1",
    saving: null,
    returnTo: "/account/flows/s1/setup",
    onChoose() {},
  };
  const rows = rowsOf(draw(VendorRows, props));
  assert.deepEqual(
    rows.map(({ name, words, mark, checked, disabled }) => [
      name,
      words.at(-1),
      file(mark),
      checked,
      disabled,
    ]),
    [
      [
        "Epic (test system)",
        "fhir.epic.example.test",
        "/vendors/epic-logo.svg",
        "true",
        false,
      ],
      ["Epic", "Not available yet", "/vendors/epic-logo.svg", "false", true],
      [
        "Oracle Health",
        "Not available yet",
        "/vendors/oracle-health-icon.png",
        "false",
        true,
      ],
      [
        "eClinicalWorks",
        "Not available yet",
        "/vendors/eclinicalworks-icon.png",
        "false",
        true,
      ],
      [
        "athenahealth",
        "Not available yet",
        "/vendors/athenahealth-icon.png",
        "false",
        true,
      ],
      ["None", "Save the details only.", "none:null", "false", false],
    ],
  );
  const member = rowsOf(
    draw(VendorRows, {
      ...props,
      canManage: false,
      chosen: "none",
      options: [{ ...option, connection: null }],
    }),
  );
  assert.deepEqual(
    member[0].words.at(-1),
    "Ask an owner or admin to connect it.",
  );
  assert.equal(member[0].disabled, true);
  assert.deepEqual(member[1].words.at(-1), "Not available yet");
  // A flow saved with the EHR whose connection is gone: no vendor is known,
  // so no row is checked, None neither (the session's choice, a known gap);
  // a vendor that can be signed in to is still a tap.
  const gone = rowsOf(
    draw(VendorRows, { ...props, options: [{ ...option, connection: null }] }),
  );
  assert.ok(gone.every((row) => row.checked === "false"));
  assert.deepEqual(
    [gone[0].name, gone[0].words.at(-1), gone[0].disabled],
    ["Epic (test system)", "Not connected", false],
  );
});

test("R22, the session's choice: a vendor no longer offered (not in the providers read's vendors) whose connection needs attention draws Disconnect alone on Connections, and is no choice in a flow's vendor rows", async () => {
  const { ConnectionsPanel } = await part(
    "app/account/connections/ConnectionsPanel.tsx",
  );
  const props = {
    providers: [EHR],
    canManage: true,
    callbackStatus: null,
    workspaceId: "w1",
  };
  const attention = connected("epic", { status: "reauthorization-required" });
  const rows = rowsOf(
    draw(ConnectionsPanel, { ...props, connections: [attention] }),
  );
  assert.equal(rows.length, 5);
  assert.deepEqual(
    [rows[1].words, rows[1].button],
    [["Epic", "Needs attention"], "Disconnect Epic"],
  );
  // Its press is that Disconnect's question, as a connected row's is.
  assert.match(
    code("app/account/connections/ConnectionsPanel.tsx"),
    /const vendor = smartVendor\(provider, choice\.id\);\s*if \(\s*vendorRowAction\(state, provider\.authType, \{\s*offered: Boolean\(vendor\),\s*connection,\s*\}\) === DISCONNECT_LABEL\s*\) \{\s*setDisconnectError\(null\);\s*setDisconnecting\(\{ provider, name: choice\.label \}\);\s*return;\s*\}\s*if \(!vendor\) return;/u,
  );
  // A vendor still offered, needing attention: Sign in again, as before.
  const offered = rowsOf(
    draw(ConnectionsPanel, {
      ...props,
      connections: [
        connected("epic-test", { status: "reauthorization-required" }),
      ],
    }),
  );
  assert.deepEqual(
    [offered[0].words, offered[0].button],
    [
      ["Epic (test system)", "Needs attention"],
      "Sign in again to Epic (test system)",
    ],
  );
  const { VendorRows } = await part("app/account/flows/VendorRows.tsx");
  const flowRows = (connection) =>
    rowsOf(
      draw(VendorRows, {
        label: "EHR",
        options: [
          {
            providerId: "ehr-fhir",
            displayName: "EHR",
            icon: "FirstAid",
            connectable: false,
            signIn: EHR,
            authType: "smart-launch",
            connection,
          },
        ],
        chosen: "ehr-fhir",
        canManage: true,
        readOnly: false,
        workspaceId: "w1",
        saving: null,
        returnTo: "/account/flows/s1/setup",
        onChoose() {},
      }),
    );
  const epic = flowRows(attention)[1];
  assert.deepEqual(
    [epic.name, epic.words.at(-1), epic.disabled],
    ["Epic", "Needs attention", true],
  );
  const test = flowRows(
    connected("epic-test", { status: "reauthorization-required" }),
  )[0];
  assert.deepEqual(
    [test.name, test.words.at(-1), test.disabled],
    ["Epic (test system)", "Needs attention", false],
  );
});

test("R22: a run's page names its connection as its row does — the EHR vendor its connection names — on the step's line and in an expired approval's words", async () => {
  const entry = {
    templateId: "visit-check",
    name: "Visit check",
    requiredConnections: [
      { providerId: "ehr-fhir", displayName: "EHR", optional: true },
    ],
    pipeline: [{ id: "check", title: "Check", group: "check" }],
    groups: [
      { id: "ehr", title: "Connect EHR" },
      { id: "check", title: "Check" },
    ],
  };
  const subscription = {
    id: "s",
    setup: [
      { key: "ehr", control: "connection", group: "ehr", defaultValue: "none" },
    ],
    config: { ehr: "ehr-fhir" },
  };
  const page = async (connections) => {
    const detail = {
      run: {
        id: "r1",
        subscriptionId: "s",
        templateId: "visit-check",
        status: "succeeded",
      },
      steps: [],
    };
    const { modules, cleanup } = await loadModules(
      ["app/account/runs/[runId]/run-page-data.ts"],
      {
        stubs: {
          "@/lib/automations": `export const emptyWhenUnavailable = (read) => read(); export const listApprovals = async () => ({ approvals: [] }); export const listAutomations = async () => ({ automations: [${JSON.stringify(entry)}], categories: [] }); export const readRun = async () => (${JSON.stringify(detail)}); export const readSubscription = async () => (${JSON.stringify(subscription)}); export const readItem = async () => { throw new Error("no item"); };`,
          "@/lib/platform-server": STUBS["@/lib/platform-server"],
          "@/lib/tenancy":
            "export const roleInWorkspace = async () => 'owner';",
          "@/lib/connections": `export const listConnectionProviders = async () => ({ providers: [${JSON.stringify(EHR)}] }); export const listConnections = async () => ({ connections: ${JSON.stringify(connections)} });`,
        },
      },
    );
    try {
      const { flow } = await modules[
        "app/account/runs/[runId]/run-page-data.ts"
      ].readRunPage("w1", "r1");
      return [flow.tracker.settings.ehr, flow.providerNames["ehr-fhir"]];
    } finally {
      cleanup();
    }
  };
  assert.deepEqual(await page([connected("epic-test")]), [
    "Epic (test system)",
    "Epic (test system)",
  ]);
  assert.deepEqual(await page([connected(undefined)]), ["EHR", "EHR"]);
  assert.deepEqual(await page([]), ["EHR", "EHR"]);
  // The flow page and its owed lines read the same face.
  const flowPage = code("app/account/flows/[subscriptionId]/page.tsx");
  assert.match(
    flowPage,
    /const nameOf = \(providerId: string\) => faceOf\(providerId\)\.name;/u,
  );
  assert.match(
    flowPage,
    /connected,\s*\(providerId\) =>\s*vendorLabel\(\s*providerById\.get\(providerId\),\s*connectionFor\(connections\.connections, providerId\),?\s*\),?\s*\);/u,
  );
});

test("R22: a run's page asks for the connections and the providers alongside its other reads, never after the catalog answers", async () => {
  const entry = {
    templateId: "visit-check",
    name: "Visit check",
    requiredConnections: [
      { providerId: "ehr-fhir", displayName: "EHR", optional: true },
    ],
    pipeline: [],
  };
  const detail = {
    run: {
      id: "r1",
      subscriptionId: "s",
      templateId: "visit-check",
      status: "succeeded",
    },
    steps: [],
  };
  globalThis.__runPageOrder = [];
  const { modules, cleanup } = await loadModules(
    ["app/account/runs/[runId]/run-page-data.ts"],
    {
      stubs: {
        "@/lib/automations": `export const emptyWhenUnavailable = (read) => read(); export const listApprovals = async () => ({ approvals: [] }); export const listAutomations = async () => { await new Promise((done) => setTimeout(done, 5)); globalThis.__runPageOrder.push("catalog answered"); return { automations: [${JSON.stringify(entry)}], categories: [] }; }; export const readRun = async () => (${JSON.stringify(detail)}); export const readSubscription = async () => null; export const readItem = async () => { throw new Error("no item"); };`,
        "@/lib/platform-server": STUBS["@/lib/platform-server"],
        "@/lib/tenancy": "export const roleInWorkspace = async () => 'owner';",
        "@/lib/connections": `export const listConnectionProviders = async () => { globalThis.__runPageOrder.push("providers asked"); return { providers: [${JSON.stringify(EHR)}] }; }; export const listConnections = async () => { globalThis.__runPageOrder.push("connections asked"); return { connections: [${JSON.stringify(connected("epic-test"))}] }; };`,
      },
    },
  );
  try {
    const { flow } = await modules[
      "app/account/runs/[runId]/run-page-data.ts"
    ].readRunPage("w1", "r1");
    assert.deepEqual(globalThis.__runPageOrder, [
      "providers asked",
      "connections asked",
      "catalog answered",
    ]);
    assert.equal(flow.providerNames["ehr-fhir"], "Epic (test system)");
  } finally {
    cleanup();
    delete globalThis.__runPageOrder;
  }
});

/** A flow page as the server draws it, the platform answering `connections` for its EHR. */
async function flowPage(connections) {
  const entry = {
    templateId: "visit-check",
    name: "Visit check",
    version: 6,
    available: true,
    requiredConnections: [
      { providerId: "ehr-fhir", displayName: "EHR", optional: true },
    ],
    pipeline: [
      { id: "start", title: "Start", group: "start" },
      { id: "check", title: "Check", group: "check" },
    ],
    groups: [
      { id: "start", title: "Start" },
      { id: "ehr", title: "Connect EHR" },
      { id: "check", title: "Check" },
    ],
  };
  const subscription = {
    id: "s1",
    templateId: "visit-check",
    templateVersion: 6,
    status: "live",
    setup: [
      { key: "ehr", control: "connection", group: "ehr", defaultValue: "none" },
    ],
    config: { ehr: "ehr-fhir" },
    unmetConnections: [],
    runInput: [],
  };
  const named = (name) => `export function ${name}() { return null; }`;
  const path = "app/account/flows/[subscriptionId]/page.tsx";
  const { modules, cleanup } = await loadModules([path], {
    stubs: {
      ...STUBS,
      "@/lib/app-session": "export const getAppSession = async () => ({});",
      "@/lib/tenancy":
        "export const administers = (role) => role === 'owner' || role === 'admin'; export const listWorkspaceProjects = async () => []; export const resolveActiveWorkspaceId = async () => 'w1'; export const roleInWorkspace = async () => 'owner';",
      "@/lib/automations": `export const emptyWhenUnavailable = (read) => read(); export const listAutomations = async () => ({ automations: [${JSON.stringify(entry)}], categories: [] }); export const listItems = async () => ({ items: [] }); export const readSubscription = async () => (${JSON.stringify(subscription)}); export const readFlowEmailRecipients = async () => { throw new globalThis.__PlatformServerError("Unavailable", 503); }; export const readRunStats = async () => null;`,
      "@/lib/connections": `export const emptyConnectionsWhenUnavailable = (read) => read(); export const listConnectionProviders = async () => ({ providers: [${JSON.stringify(EHR)}] }); export const listConnections = async () => ({ connections: ${JSON.stringify(connections)} });`,
      "../AutomationActions": named("AutomationActions"),
      "../FlowDashboard": named("FlowDashboard"),
      "../FlowItems": named("FlowItems"),
      "../RunStart": named("RunStart"),
      "@/components/blocks/Fallback": named("Fallback"),
      "@/components/dashboard/StatusPill": named("StatusPill"),
      "@/components/dashboard/BackLink": named("BackLink"),
      "@/components/dashboard/SectionCard":
        "export default function SectionCard({ children }) { return children; }",
    },
    mutate: (_, source) =>
      source.replace(
        'import Image from "next/image";',
        'import NextImage from "next/image"; const Image = NextImage.default ?? NextImage;',
      ),
  });
  try {
    const page = await modules[path].default({
      params: Promise.resolve({ subscriptionId: "s1" }),
    });
    const nodes = tree(renderToStaticMarkup(page));
    const row = nodes.find(
      (node) => node.attrs["data-testid"] === "flow-vendor-ehr",
    );
    const inside = [];
    const walk = (node) => {
      if (node.tag) {
        inside.push(node);
        node.children.forEach(walk);
      }
    };
    row.children.forEach(walk);
    const mark = inside.find((node) => "data-mark" in node.attrs);
    return {
      label: row.attrs["aria-label"],
      words: inside
        .filter((node) => node.tag === "span" || node.tag === "p")
        .flatMap((node) =>
          node.children
            .filter((child) => child.text)
            .map((child) => child.text.trim()),
        )
        .filter(Boolean),
      mark: file([mark.attrs["data-mark"], mark.attrs.src ?? null]),
      owed: nodes
        .filter(
          (node) =>
            node.tag === "a" &&
            node.attrs.href === "/account/flows/s1/vendor?field=ehr",
        )
        .flatMap((node) => node.children.map((child) => child.text ?? ""))
        .filter((text) => text.startsWith("Connect")),
    };
  } finally {
    cleanup();
  }
}
test("R22: a flow page's EHR row names its connection's vendor — \"Epic (test system)\", its mark, Connected; its connection gone, the provider's name and Not connected, and Step 1 owes the EHR (the session's choice, a known gap)", async () => {
  assert.deepEqual(await flowPage([connected("epic-test")]), {
    label: "Epic (test system): change the integration",
    words: ["Epic (test system)", "Connected"],
    mark: "/vendors/epic-logo.svg",
    owed: [],
  });
  assert.deepEqual(await flowPage([]), {
    label: "EHR: change the integration",
    words: ["EHR", "Not connected"],
    mark: "icon:null",
    owed: ["Connect EHR first, or choose None."],
  });
});
