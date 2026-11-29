/**
 * The fixture Edge's health data surfaces (Round 21, Stage 2), beside
 * `public-edge.ts`, which owns its state and calls `healthRoute` before its
 * own key and run routes: the health data agreement, a workspace's
 * acceptance of it (ADR-0049 amendment 2) and its Documents (backend
 * ADR-0049, C3), and the EHR — a person's sign-in (`smart-launch`, ADR-0054),
 * as the platform offers it now, or a SMART Backend Services provider
 * (`smart-backend`, ADR-0050, D1) — and S1-8b's Approve that a disconnect
 * expired.
 * Each is off until a test's control turns it on,
 * but for the one signed document the organization starts with, so no other
 * test meets them. Made-up text and addresses only: this repository is public.
 */
import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { components as PlatformSchemas } from "../../lib/generated/platform-contracts/platform";
import type { components as ConnectionSchemas } from "../../lib/generated/platform-contracts/connections";

type Platform = PlatformSchemas["schemas"];
type Connections = ConnectionSchemas["schemas"];
type Json = Record<string, unknown>;

const now = "2026-08-12T12:00:00.000Z";

/** The agreement's text, `{Covered Entity}` and `{Effective date}` left to fill, and its hash. */
const AGREEMENT_TEXT =
  "# Business Associate Agreement\n\nThis agreement is between {Covered Entity} and Autom8x, effective {Effective date}.\n\n1. Autom8x uses health data only to run the flows the Covered Entity adds.\n2. Autom8x tells the Covered Entity of any breach it finds.\n";
/** Each version's text: version 2 (published after an acceptance, `agreement-newer-after-accept`) adds a line. */
const agreementText = (version: number) =>
  version === 1
    ? AGREEMENT_TEXT
    : `${AGREEMENT_TEXT}3. Version ${version} adds this line.\n`;
const agreementSha256 = (version: number) =>
  createHash("sha256").update(agreementText(version)).digest("hex");

/** The document the organization starts with: accepted by its owner. */
export const signedDocumentId = "d0c0d0c0-d0c0-4d0c-8d0c-d0c0d0c0d0c0";
const signedDocument = {
  id: signedDocumentId,
  kind: "health-data",
  version: 1,
  signerName: "Fixture Owner",
  signerTitle: "Owner",
  acceptedAt: now,
} satisfies Platform["WorkspaceDocument"];

/** The copy as accepted: the text filled, and its signature section. */
function signedCopy(
  document: Platform["WorkspaceDocument"],
  organization: string,
): Platform["WorkspaceDocumentCopy"] {
  const filled = AGREEMENT_TEXT.replace(
    "{Covered Entity}",
    organization,
  ).replace("{Effective date}", "August 12, 2026");
  return {
    ...document,
    text: `${filled}\n## Signature\n\n${organization}\n${document.signerName}, ${document.signerTitle}\nAuthorized to sign for ${organization}.\nAccepted ${document.acceptedAt}, version ${document.version}, SHA-256 ${agreementSha256(document.version)}.\n`,
  };
}

export const ehrProviderId = "ehr-fhir";
/**
 * The vendors whose key the fixture's platform holds, in the spec's order
 * (backend ADR-0055): Epic's test system, at its one made-up address, and
 * Epic, whose card is the approved words and whose clinic types its own.
 */
const EHR_VENDORS = [
  {
    id: "epic-test",
    label: "Epic (test system)",
    icon: "EpicLogo",
    test: true,
    fhirBaseUrl: "https://fhir.epic.example.test/api/FHIR/R4",
    operations: ["patients.search", "notes.create"],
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
      copy: 'Please download the Epic app "Autom8x Code Check" (client ID fixture-client-id).',
    },
    operations: ["patients.search", "notes.create"],
    events: ["patient-view"],
  },
] satisfies NonNullable<Connections["ConnectionProvider"]["vendors"]>;
/** The live vendors whose key is not held: drawn, not yet available. */
const EHR_UNAVAILABLE = [
  { id: "oracle-health", label: "Oracle Health", icon: "OracleHealthLogo" },
  { id: "eclinicalworks", label: "eClinicalWorks", icon: "EClinicalWorksLogo" },
  { id: "athenahealth", label: "athenahealth", icon: "AthenahealthLogo" },
];
const ehrConnectionId = "e4e4e4e4-e4e4-4e4e-8e4e-e4e4e4e4e4e4";

export function healthState() {
  return {
    // The workspace's flows carry health data, and whether its owner has
    // accepted the current agreement, or none is published yet.
    healthData: false,
    agreementAccepted: false,
    agreementUnpublished: false,
    // How many repeats after the acceptance are refused (502), once each.
    repeatsRefused: 0,
    // Builds 37 and 39, wave 2: the workspace's agreement read failing
    // (503), and how many acceptances answer 409 `agreement_changed`.
    agreementReadFailing: false,
    agreementChanges: 0,
    // The version published now, and whether the next acceptance publishes
    // a newer one (version 2) the workspace has not accepted.
    agreementVersion: 1,
    newerOnAccept: false,
    // Every run start, item and turn-on (`public-edge.ts`'s Invoice
    // Processing PATCH to live) sent while the flows carry health data, with
    // its key — a repeat after Accept must carry the refused one's.
    healthRequests: [] as {
      path: "runs" | "items" | "turn-on";
      key: string | null;
      accepted: boolean;
    }[],
    // Every acceptance the platform took, with its key and body.
    acceptances: [] as { key: string | null; body: Json }[],
    documents: [signedDocument] as Platform["WorkspaceDocument"][],
    // The EHR: how many vendors this deployment holds a key for (0: not
    // offered), its kind, the host it is connected to and whether that
    // sign-in needs doing again, every key connect sent and every sign-in
    // begun.
    ehrVendors: 0,
    ehrAuth: "smart-launch" as "smart-launch" | "smart-backend",
    ehrHost: null as string | null,
    // The vendor the connection names (ADR-0055); null, one made before.
    ehrVendor: null as string | null,
    ehrSignInAgain: false,
    ehrConnects: [] as { key: string | null; credentials: Json }[],
    ehrSignIns: [] as { credentials: Json; replaceConnectionId?: string }[],
    // S1-8b: while set, an Approve is refused 409 approval_expired, its
    // approval expired by this provider's disconnect.
    approvalDisconnected: null as string | null,
  };
}
export type HealthState = ReturnType<typeof healthState>;

/** The controls a test turns these on with. A value it cannot use is false (400). */
export function healthControls(
  health: HealthState,
  url: URL,
): Record<string, () => boolean | void> {
  return {
    "/__fixture/health-data": () => {
      health.healthData = true;
    },
    "/__fixture/agreement-repeat-refused-once": () => {
      health.healthData = true;
      health.repeatsRefused = 1;
    },
    "/__fixture/agreement-unpublished": () => {
      health.healthData = true;
      health.agreementUnpublished = true;
    },
    "/__fixture/agreement-accepted": () => {
      health.healthData = true;
      health.agreementAccepted = true;
    },
    "/__fixture/agreement-read-failing": () => {
      health.healthData = true;
      health.agreementReadFailing = true;
    },
    "/__fixture/agreement-newer-after-accept": () => {
      health.healthData = true;
      health.newerOnAccept = true;
    },
    "/__fixture/agreement-changed-once": () => {
      health.healthData = true;
      health.agreementChanges = 1;
    },
    "/__fixture/approval-disconnected": () => {
      health.approvalDisconnected = "quickbooks";
    },
    "/__fixture/documents-none": () => {
      health.documents = [];
    },
    "/__fixture/ehr-offered": () => {
      const vendors = Number(url.searchParams.get("vendors") ?? "2");
      const auth = url.searchParams.get("auth") ?? "smart-launch";
      if (vendors !== 1 && vendors !== 2) return false;
      if (auth !== "smart-launch" && auth !== "smart-backend") return false;
      health.ehrVendors = vendors;
      health.ehrAuth = auth;
    },
    // The EHR signed in to already (backend ADR-0054): Epic, at a clinic's
    // address; `?vendor=none`, a sign-in from before connections named their
    // vendor (ADR-0055).
    "/__fixture/ehr-connected": () => {
      health.ehrVendors = 2;
      health.ehrAuth = "smart-launch";
      health.ehrHost = "fhir.clinic.example.test";
      health.ehrVendor =
        url.searchParams.get("vendor") === "none" ? null : "epic";
    },
    // An EHR sign-in the platform asks to be done again (backend ADR-0054:
    // migration 0015's `no_refresh_token`, or a refresh refused).
    "/__fixture/ehr-sign-in-again": () => {
      health.ehrVendors = 2;
      health.ehrAuth = "smart-launch";
      health.ehrHost = "fhir.clinic.example.test";
      health.ehrVendor = "epic";
      health.ehrSignInAgain = true;
    },
  };
}

/** The EHR in the provider list, while offered. */
export function ehrProviders(
  health: HealthState,
): Connections["ConnectionProvider"][] {
  if (health.ehrVendors === 0) return [];
  const signIn = health.ehrAuth === "smart-launch";
  return [
    {
      providerId: ehrProviderId,
      displayName: "EHR",
      description: signIn
        ? "Reads and writes visit notes in your EHR, once someone at your clinic signs in."
        : "Reads visit notes from your EHR. It never changes your records.",
      icon: "FirstAid",
      scopes: signIn
        ? [
            "openid",
            "fhirUser",
            "offline_access",
            "user/DocumentReference.read",
          ]
        : ["system/DocumentReference.read"],
      authType: health.ehrAuth,
      credentialFields: [
        {
          name: "fhirBaseUrl",
          label: "FHIR address",
          secret: false,
          help: "Your EHR team gives you this address.",
        },
      ],
      vendors: EHR_VENDORS.slice(0, health.ehrVendors),
      // The rows (ADR-0055): every live vendor, its key held or not, and the
      // test system whose key is held.
      vendorChoices: [
        ...EHR_VENDORS.map(({ id, label, icon }, index) => ({
          id,
          label,
          icon,
          available: index < health.ehrVendors,
        })).filter(({ id, available }) => id !== "epic-test" || available),
        ...EHR_UNAVAILABLE.map((vendor) => ({ ...vendor, available: false })),
      ],
    },
  ];
}

/** The EHR connection, once connected: named by the clinic's host. */
export function ehrConnections(
  health: HealthState,
  workspaceId: string,
): Connections["Connection"][] {
  if (!health.ehrHost) return [];
  return [
    {
      id: ehrConnectionId,
      providerId: ehrProviderId,
      workspaceId,
      externalAccount: { displayName: health.ehrHost },
      status: health.ehrSignInAgain ? "reauthorization-required" : "connected",
      ...(health.ehrSignInAgain ? { errorCode: "no_refresh_token" } : {}),
      ...(health.ehrVendor ? { vendor: health.ehrVendor } : {}),
      requiredScopes: [],
      grantedScopes: [],
      usedByCount: 0,
    },
  ];
}

/**
 * An EHR sign-in's begin (backend ADR-0054), from `public-edge.ts`'s
 * authorize: a vendor it lists and the clinic's FHIR address — the vendor's
 * own when it has one and none is sent (ADR-0055). Each address
 * the platform refuses at begin is refused by its reason; another address
 * over the workspace's sign-in is 409 `account_mismatch` unless it names
 * that connection; the same address, signed in, is reused; any other begins,
 * and the fixture signs in at once — the browser is sent straight to the
 * platform's return, connected, or refused for the reason each made-up
 * address stands for.
 */
export function ehrAuthorize(
  health: HealthState,
  body: Json,
  workspaceId: string,
  answer: (status: number, body: Json) => void,
  problem: (status: number, title: string, details?: Json) => Json,
): void {
  const credentials = body.credentials as Json | undefined;
  const replaceConnectionId =
    typeof body.replaceConnectionId === "string"
      ? body.replaceConnectionId
      : undefined;
  health.ehrSignIns.push({
    credentials: credentials ?? {},
    ...(replaceConnectionId ? { replaceConnectionId } : {}),
  });
  const vendor = EHR_VENDORS.slice(0, health.ehrVendors).find(
    ({ id }) => id === credentials?.vendor,
  );
  const address = String(
    credentials?.fhirBaseUrl ??
      (vendor && "fhirBaseUrl" in vendor ? vendor.fhirBaseUrl : ""),
  );
  // `credentials` on another kind, none on this one, a vendor not listed,
  // or no address for a vendor with none of its own.
  if (health.ehrAuth !== "smart-launch" || !credentials || !vendor || !address)
    return answer(400, {
      ...problem(400, "Bad Request"),
      details: { reason: "credential_invalid" },
    });
  const refusedAtBegin: Record<string, string> = {
    "https://silent.example.test/fhir": "fhir_not_answering",
    "https://unsupported.example.test/fhir": "ehr_sign_in_unsupported",
  };
  const refused = address.startsWith("https://")
    ? refusedAtBegin[address]
    : "fhir_address_refused";
  if (refused)
    return answer(400, {
      ...problem(400, "Bad Request"),
      details: { reason: refused },
    });
  const host = new URL(address).host;
  if (
    replaceConnectionId !== undefined &&
    replaceConnectionId !== ehrConnectionId
  )
    return answer(409, problem(409, "Conflict"));
  if (health.ehrHost && health.ehrHost !== host && !replaceConnectionId)
    return answer(409, {
      ...problem(409, "Conflict"),
      details: { reason: "account_mismatch" },
    });
  if (health.ehrHost === host && !health.ehrSignInAgain && !replaceConnectionId)
    return answer(200, {
      outcome: "reused",
      connection: ehrConnections(health, workspaceId)[0],
    });
  // Refused when the EHR answers, on the way back (the callback's reasons).
  const refusedOnReturn: Record<string, string> = {
    "https://no-refresh.example.test/fhir": "no_refresh_token",
    "https://token-refused.example.test/fhir": "fhir_address_refused",
    "https://token-silent.example.test/fhir": "fhir_not_answering",
  };
  const returned = refusedOnReturn[address];
  if (!returned) {
    health.ehrHost = host;
    health.ehrVendor = vendor.id;
    health.ehrSignInAgain = false;
  }
  answer(200, {
    outcome: "authorization-required",
    authorizationUrl: returned
      ? `http://127.0.0.1:3001/connections?status=error&reason=${returned}`
      : `http://127.0.0.1:3001/connections?status=connected&provider=${ehrProviderId}`,
    expiresAt: "2026-08-12T12:10:00.000Z",
  });
}

/** The 403 a run start, an item or a turn-on answers before the owner accepted. */
export function agreementRefusal(
  health: HealthState,
  problem: (status: number, title: string, details?: Json) => Json,
): Json {
  return {
    ...problem(403, "Forbidden"),
    details: {
      reason: "agreement_required",
      kind: "health-data",
      ...(health.agreementUnpublished
        ? {}
        : { version: health.agreementVersion }),
    },
  };
}

const header = (request: IncomingMessage, name: string) => {
  const value = request.headers[name];
  return (Array.isArray(value) ? value[0] : value) ?? null;
};

/**
 * Answers a request that is one of these surfaces, as the platform would;
 * false for any other, which `public-edge.ts` answers.
 */
export async function healthRoute(input: {
  health: HealthState;
  method: string;
  pathname: string;
  workspaceId: string;
  organizationName: string;
  session: string | null;
  request: IncomingMessage;
  response: ServerResponse;
  respond: (response: ServerResponse, status: number, answer: Json) => void;
  problem: (status: number, title: string, details?: Json) => Json;
  requestJson: (request: IncomingMessage) => Promise<Json>;
}): Promise<boolean> {
  const { health, method, pathname, request, response, respond, problem } =
    input;
  const scope = `/v1/workspaces/${input.workspaceId}`;

  // A run start or an item (whose run it starts) while the flows carry
  // health data: refused 403 `agreement_required` until the owner accepts,
  // nothing made — a member's item excepted, which the Edge refuses first as
  // a member's. Once accepted, recorded and answered by the fixture's own
  // routes. An add is not refused (ADR-0049 amendment 2): its turn-on is,
  // in `public-edge.ts` (`agreementRefusal`).
  const item = new RegExp(`^${scope}/subscriptions/[^/]+/items$`, "u").test(
    pathname,
  );
  const start = method === "POST" && (pathname === `${scope}/runs` || item);
  if (start && health.healthData && !(item && input.session === "member")) {
    health.healthRequests.push({
      path: item ? "items" : "runs",
      key: header(request, "idempotency-key"),
      accepted: health.agreementAccepted,
    });
    if (health.agreementAccepted && health.repeatsRefused === 0) return false;
    if (health.agreementAccepted) {
      health.repeatsRefused -= 1;
      respond(response, 502, problem(502, "Bad Gateway"));
      return true;
    }
    respond(response, 403, agreementRefusal(health, problem));
    return true;
  }

  // What Set up's "Contract and accept" reads (ADR-0049 amendment 2): owner
  // or admin, a member 403; the current version, null while unpublished, and
  // the workspace's acceptance of it.
  if (method === "GET" && pathname === `${scope}/agreements/health-data`) {
    if (input.session === "member") {
      respond(response, 403, {
        ...problem(403, "Forbidden"),
        details: { requiredRole: "admin" },
      });
      return true;
    }
    if (health.agreementReadFailing) {
      respond(response, 503, problem(503, "Service Unavailable"));
      return true;
    }
    respond(response, 200, {
      kind: "health-data",
      current: health.agreementUnpublished
        ? null
        : {
            version: health.agreementVersion,
            sha256: agreementSha256(health.agreementVersion),
          },
      acceptance:
        health.agreementAccepted && !health.agreementUnpublished
          ? (health.documents.find(
              (document) => document.version === health.agreementVersion,
            ) ?? null)
          : null,
    } satisfies Platform["WorkspaceHealthDataAgreement"]);
    return true;
  }

  // S1-8b: an Approve — the one press a test makes while this is on — after
  // the connection its held run was built on was disconnected.
  if (
    method === "POST" &&
    health.approvalDisconnected &&
    new RegExp(`^${scope}/approvals/[^/]+/decision$`, "u").test(pathname)
  ) {
    respond(response, 409, {
      ...problem(409, "The approval expired: its connection was disconnected"),
      details: {
        reason: "approval_expired",
        expiredBy: {
          reason: "connection-disconnected",
          providerId: health.approvalDisconnected,
        },
      },
    });
    return true;
  }

  if (method === "GET" && pathname === "/v1/agreements/health-data") {
    if (health.agreementUnpublished) {
      respond(response, 503, {
        ...problem(503, "Service Unavailable"),
        details: { reason: "agreement_not_published" },
      });
      return true;
    }
    respond(response, 200, {
      version: health.agreementVersion,
      text: agreementText(health.agreementVersion),
      sha256: agreementSha256(health.agreementVersion),
    } satisfies Platform["HealthDataAgreement"]);
    return true;
  }

  // The owner accepts: owner only, the text it read, and that it may sign.
  if (method === "POST" && pathname === `${scope}/agreements`) {
    if (input.session !== "owner") {
      respond(response, 403, {
        ...problem(403, "Forbidden"),
        details: { requiredRole: "owner" },
      });
      return true;
    }
    const body = await input.requestJson(request);
    const named = (key: string) =>
      typeof body[key] === "string" &&
      (body[key] as string).length >= 1 &&
      (body[key] as string).length <= 120;
    if (
      Object.keys(body).sort().join() !==
        "authorized,kind,sha256,signerName,signerTitle,version" ||
      body.kind !== "health-data" ||
      body.authorized !== true ||
      !named("signerName") ||
      !named("signerTitle")
    ) {
      respond(response, 400, problem(400, "Bad Request"));
      return true;
    }
    // A text changed since it was read: once per `agreement-changed-once`.
    const changed = health.agreementChanges > 0;
    if (changed) health.agreementChanges -= 1;
    if (
      changed ||
      body.version !== health.agreementVersion ||
      body.sha256 !== agreementSha256(health.agreementVersion)
    ) {
      respond(response, 409, {
        ...problem(409, "Conflict"),
        details: { reason: "agreement_changed" },
      });
      return true;
    }
    const document = {
      id: `d0c0d0c0-d0c0-4d0c-8d0c-${String(health.documents.length).padStart(12, "0")}`,
      kind: "health-data",
      version: health.agreementVersion,
      signerName: body.signerName as string,
      signerTitle: body.signerTitle as string,
      acceptedAt: now,
    } satisfies Platform["WorkspaceDocument"];
    health.acceptances.push({
      key: header(request, "idempotency-key"),
      body,
    });
    health.agreementAccepted = true;
    health.documents = [document, ...health.documents];
    // A newer version published just after: the workspace's acceptance is
    // of the one before, and a turn-on is refused until it signs again.
    if (health.newerOnAccept) {
      health.newerOnAccept = false;
      health.agreementVersion = 2;
      health.agreementAccepted = false;
    }
    respond(response, 201, { document });
    return true;
  }

  if (method === "GET" && pathname === `${scope}/documents`) {
    respond(response, 200, {
      documents: health.documents,
    } satisfies Platform["WorkspaceDocumentListResponse"]);
    return true;
  }
  const one = new RegExp(`^${scope}/documents/([^/]+)$`, "u").exec(pathname);
  if (method === "GET" && one) {
    const document = health.documents.find((entry) => entry.id === one[1]);
    // An id that is not a UUID is refused before it is looked up.
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu.test(one[1]))
      respond(response, 400, {
        ...problem(400, "Bad Request"),
        details: { field: "documentId" },
      });
    else if (!document) respond(response, 404, problem(404, "Not Found"));
    else
      respond(response, 200, {
        document: signedCopy(document, input.organizationName),
      });
    return true;
  }

  // The EHR's connect: a vendor it lists and the clinic's FHIR address, no
  // secret; each address the platform refuses by its reason.
  if (method === "POST" && pathname === `${scope}/connections/key`) {
    const body = await input.requestJson(request);
    if (body.providerId !== ehrProviderId) return false;
    const credentials = (body.credentials ?? {}) as Json;
    health.ehrConnects.push({
      key: header(request, "idempotency-key"),
      credentials,
    });
    const vendor = credentials.vendor;
    const address = String(credentials.fhirBaseUrl ?? "");
    if (
      health.ehrVendors === 0 ||
      health.ehrAuth !== "smart-backend" ||
      !EHR_VENDORS.slice(0, health.ehrVendors).some(({ id }) => id === vendor)
    ) {
      respond(response, 400, problem(400, "Bad Request"));
      return true;
    }
    const refusedFor: Record<string, string> = {
      "https://silent.example.test/fhir": "fhir_not_answering",
      "https://inactive.example.test/fhir": "ehr_not_activated",
    };
    const reason = address.startsWith("https://")
      ? refusedFor[address]
      : "fhir_address_refused";
    if (reason) {
      respond(response, 400, {
        ...problem(400, "Bad Request"),
        details: { reason },
      });
      return true;
    }
    health.ehrHost = new URL(address).host;
    respond(response, 201, {
      connection: ehrConnections(health, input.workspaceId)[0],
    });
    return true;
  }
  return false;
}
