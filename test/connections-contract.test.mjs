import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

const SPEC_PATH = resolve(
  import.meta.dirname,
  "..",
  "lib/generated/snoopy-backend",
  "docs/openapi/connections.yaml",
);
const GENERATED_PATH = resolve(
  import.meta.dirname,
  "../lib/generated/platform-contracts/connections.d.ts",
);
const FACADE_PATH = resolve(import.meta.dirname, "../lib/connections.ts");
const ACTIONS_PATH = resolve(
  import.meta.dirname,
  "../app/account/connections/actions.ts",
);
const PANEL_PATH = resolve(
  import.meta.dirname,
  "../app/account/connections/ConnectionsPanel.tsx",
);
const PILL_PATH = resolve(
  import.meta.dirname,
  "../components/dashboard/StatusPill.tsx",
);

const spec = readFileSync(SPEC_PATH, "utf8");
const generated = readFileSync(GENERATED_PATH, "utf8");
const facade = readFileSync(FACADE_PATH, "utf8");
const actions = readFileSync(ACTIONS_PATH, "utf8");
const panel = readFileSync(PANEL_PATH, "utf8");

test("generated connection models and operations are used by the platform facade", () => {
  for (const type of ["ConnectionProvider", "ConnectionStatus", "Connection"]) {
    assert.match(
      facade,
      new RegExp(
        `export type ${type} =\\s*components\\["schemas"\\]\\["${type}"\\]`,
      ),
      `${type} must alias the generated connection schema`,
    );
  }
  for (const [type, operation] of [
    ["ConnectionAuthorizationResponse", "beginConnectionAuthorization"],
    ["ConnectProviderWithKeyRequest", "connectProviderWithKey"],
    ["ConnectProviderWithKeyResponse", "connectProviderWithKey"],
    ["DisconnectConnectionResponse", "disconnectConnection"],
  ]) {
    assert.match(
      facade,
      new RegExp(`export type ${type} =\\s*operations\\["${operation}"\\]`),
      `${type} must alias the generated ${operation} operation`,
    );
  }
});

test("connection mutations consume generated operation response types", () => {
  // The calls live in the facade, where the path is built and every id encoded
  // (register F9); the actions decide what to send and what a refusal means.
  for (const type of [
    "ConnectionAuthorizationResponse",
    "ConnectProviderWithKeyResponse",
    "DisconnectConnectionResponse",
  ]) {
    assert.match(
      facade,
      new RegExp(`platformServerJson<${type}>`),
      `the connections facade must use ${type}`,
    );
  }
  assert.doesNotMatch(actions, /platformServerJson|\/v1\//u);
  assert.match(actions, /const body: ConnectProviderWithKeyRequest =/);
  assert.match(
    facade,
    /\/connections\/\$\{encodeURIComponent\(connectionId\)\}/u,
    "the connection id is encoded where the path is built",
  );
  assert.doesNotMatch(
    facade,
    /platformServerJson<\{\s*(?:authorizationUrl|connection):/,
    "the facade must not recreate generated response shapes",
  );
});

test("the connection UI renders only contract-declared auth modes and credential fields", () => {
  assert.match(
    spec,
    /enum:\s*\[oauth2, api-key, smart-backend, smart-launch\]/,
  );
  assert.match(spec, /credentialFields:/);
  assert.match(
    generated,
    /authType:\s*"oauth2" \| "api-key" \| "smart-backend" \| "smart-launch"/,
  );
  assert.match(generated, /credentialFields\?:/);
});

test("pasted-key retries preserve one client intent and send its key as a header", () => {
  assert.match(
    panel,
    /setConnectionIntentKey\(`connection-\$\{crypto\.randomUUID\(\)\}`\)/,
  );
  assert.match(panel, /name="idempotencyKey"/);
  assert.match(panel, /retryWithSameIntent/);
  // The form's key goes to the facade, which sends it as the header.
  assert.match(
    actions,
    /connectWithKey\(\s*workspaceId,\s*body,\s*idempotencyKey,?\s*\)/u,
  );
  assert.match(
    facade,
    /method: "POST", body: JSON\.stringify\(body\), idempotencyKey \}/u,
  );
  assert.match(actions, /error\.status === 409/);
  assert.match(panel, /Retry verification/);
  assert.doesNotMatch(
    `${actions}\n${facade}`,
    /credentials:\s*\{[^}]*idempotencyKey/su,
    "the idempotency key must never be placed in the credential JSON",
  );
});

test("provider help is rendered from declared credential fields without scope claims", () => {
  // The key form's fields are KeyFields' (Round 21, Stage 2's D1), drawn by the panel.
  const fields = readFileSync(
    resolve(import.meta.dirname, "../app/account/connections/KeyFields.tsx"),
    "utf8",
  );
  assert.match(
    panel,
    /<KeyFields\s+provider=\{selectedProvider\}\s+vendor=\{selectedVendor\?\.id\}\s+\/>/,
  );
  assert.match(fields, /hint=\{field\.help\}/);
  for (const source of [panel, fields])
    assert.doesNotMatch(
      source,
      /Mail-Send-only|live-verified|scopes are verified/iu,
    );
});

test("every connection status has a dashboard tone", () => {
  const statuses =
    /enum:\s*\[(authorizing, connected, reauthorization-required, disconnected)\]/.exec(
      spec,
    );
  assert.ok(statuses, "ConnectionStatus is missing from the public contract");
  const pill = readFileSync(PILL_PATH, "utf8");
  for (const status of statuses[1].split(",").map((entry) => entry.trim())) {
    assert.match(
      pill,
      new RegExp(`"?${status}"?:\\s*"(?:success|warning|error|info|neutral)"`),
      `${status} has no StatusPill tone`,
    );
  }
});
