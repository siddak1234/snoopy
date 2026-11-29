/**
 * The one connection row (Build 21, spec A4; the owner's build 20 items 6 and
 * 7: "We need one standard format for all connections. Logo then to the right
 * name then below the account email", "Standard format and size for each
 * connection component on the list not random buttons and such"; and his
 * ~04:15Z: "we will list on apples app store not intuits. so we do not need
 * that"): the vendor's mark at 24 · its name · under it the account's email,
 * else its state · on the right one button of ours. The same rules and words
 * as the app's (`snoopy-mobile/lib/view/catalog.ts`,
 * `snoopy-mobile/lib/content/screen-states.ts`).
 *
 * Used by Connections, a flow page's Connections and vendor row, Set up and
 * the vendor page. Pure, and loaded by its unit test as it is: no React and no
 * `@/` import; its contract types arrive by a type-only import.
 *
 * **An EHR is its vendors** (Round 22, backend ADR-0055; the owner,
 * 2026-11-28: "agnostic meant that a user can select any ehr from connections
 * as vendors", "connections should show the ehr systems logo then the
 * name"). A SMART provider is drawn as one row per vendor the platform lists
 * (`vendorChoices`), each its vendor's mark and label, and a connection that
 * names its vendor is drawn as that vendor wherever it is named
 * (`connectionFace`). How a connection is drawn has one home,
 * `snoopy-backend/providers/README.md`, "The face".
 */

import type { components } from "./generated/platform-contracts/connections";

export const CONNECTION_CONNECTED = "Connected";
export const CONNECTION_NOT_CONNECTED = "Not connected";
export const CONNECTION_ATTENTION = "Needs attention";
export const CONNECT_LABEL = "Connect";
export const RECONNECT_LABEL = "Reconnect";
/** An EHR sign-in's Reconnect (backend ADR-0054): its sign-in again. */
export const SIGN_IN_AGAIN_LABEL = "Sign in again";
export const DISCONNECT_LABEL = "Disconnect";
export const DISCONNECTING_LABEL = "Disconnecting…";

/** Only an owner or admin connects or disconnects (the platform's rule). */
export const CONNECTIONS_MANAGED_BY =
  "Only an owner or admin of this workspace can connect or disconnect an account.";

/**
 * Under a member's vendor list, and the words for the platform's 403
 * `integration_requires_admin` on a vendor save: a member sees the
 * integration, never changes it (Build 23's B3; byte-equal to the app's).
 */
export const VENDOR_MEMBER_NOTE =
  "Only an owner or admin can change the integration.";

/** A connection as far as the row reads it (`Connection`, `lib/connections.ts`). */
export type RowConnection = {
  id: string;
  providerId: string;
  status:
    "authorizing" | "connected" | "reauthorization-required" | "disconnected";
  externalAccount: { displayName: string };
  usedByCount: number;
  errorCode?: string;
  /** The company the grant belongs to, read once at connect (backend §12.1 #283). */
  companyName?: string;
  /** The EHR vendor its sign-in completed with (backend ADR-0055); absent before then. */
  vendor?: string;
};

/**
 * A connection the platform retired because the provider would not renew it
 * (backend §12.1 #252): `disconnected`, with the `errorCode` the refresh loop
 * sets when it retires one. One disconnected here carries no `errorCode`.
 */
export function disconnectedAtProvider(
  connection: RowConnection | undefined,
): boolean {
  return connection?.status === "disconnected" && Boolean(connection.errorCode);
}

/** Line 2 of a connection disconnected at the provider. */
export function disconnectedIn(provider: string): string {
  return `Disconnected in ${provider}`;
}

/**
 * The provider's name in the disconnect lines — this row's and a held job's
 * expired approval's (S1-8): QuickBooks is "QuickBooks", where the catalog
 * lists "QuickBooks Online"; any other provider keeps the name the catalog
 * lists. The app's `disconnectedName` (`snoopy-mobile/lib/content/screen-states.ts`).
 */
export function disconnectedName(
  providerId: string,
  listedName: string,
): string {
  return providerId === "quickbooks" ? "QuickBooks" : listedName;
}

/**
 * A connection's state, as the row says it: connected; needing attention —
 * the platform asks for a new sign-in (`reauthorization-required`, backend
 * §12.1 #175), holds an `errorCode`, or was disconnected at the provider
 * (`disconnectedAtProvider`); or not connected — no connection, one
 * disconnected here, or one still authorizing.
 */
export type ConnectionRowState = "connected" | "attention" | "not-connected";

/**
 * A provider's `authType` as the client reads it: the contract's `oauth2`,
 * `api-key`, `smart-backend` (backend ADR-0050) or `smart-launch` (the EHR,
 * a person's sign-in, ADR-0054), or `none` — a
 * public service (platform round 2's B5), which the platform lists in
 * `publicProviders`, never in `providers` (the backend's connections
 * contract), and `keylessProviders` gives `none`.
 */
export type ProviderAuthType =
  components["schemas"]["ConnectionProvider"]["authType"] | "none";

/** A public service as the platform lists it in `publicProviders`. */
export type PublicProvider = components["schemas"]["PublicConnectionProvider"];

/**
 * The platform's `publicProviders` as rows of the one provider list, each
 * `authType` `none` with no scopes, so Connections, Set up, a flow page and
 * its vendor page read a public service through `isKeyless` as connected.
 */
export function keylessProviders(
  publicProviders: readonly PublicProvider[] | undefined,
): (PublicProvider & { scopes: string[]; authType: "none" })[] {
  return (publicProviders ?? []).map(
    ({ providerId, displayName, description, icon }) => ({
      providerId,
      displayName,
      description,
      icon,
      scopes: [],
      authType: "none",
    }),
  );
}

/**
 * A public service (`authType` `none`, platform round 2's B5): it has no
 * connect step, and counts as connected for every workspace — no Connect, no
 * Disconnect, its line "Connected".
 */
export function isKeyless(
  authType: ProviderAuthType | undefined | null,
): boolean {
  return authType === "none";
}

export function connectionState(
  connection: RowConnection | undefined,
  authType?: ProviderAuthType | null,
): ConnectionRowState {
  if (isKeyless(authType)) return "connected";
  if (!connection) return "not-connected";
  if (
    connection.status === "reauthorization-required" ||
    disconnectedAtProvider(connection)
  )
    return "attention";
  if (connection.status === "connected")
    return connection.errorCode ? "attention" : "connected";
  return "not-connected";
}

/**
 * The workspace's connection to a provider, when it holds more than one row
 * for it: a live one first, then one needing a new sign-in, then any.
 */
export function connectionFor<C extends RowConnection>(
  connections: readonly C[],
  providerId: string,
): C | undefined {
  const mine = connections.filter(
    (connection) => connection.providerId === providerId,
  );
  return (
    mine.find((connection) => connection.status === "connected") ??
    mine.find(
      (connection) => connection.status === "reauthorization-required",
    ) ??
    mine[0]
  );
}

/**
 * Line 2 of the row: the account's email when the platform holds one —
 * `externalAccount.displayName` carrying an `@` — else, connected, the
 * company the grant belongs to (`companyName`, backend §12.1 #283: QuickBooks
 * names no email), else the state in a word; the EHR (`authType`
 * `smart-backend` or `smart-launch`, backend ADR-0050, ADR-0054), connected,
 * the clinic's host, which the platform keeps as its account's name;
 * "Needs attention" in the warning colour; a public service (`isKeyless`),
 * "Connected"; one disconnected at the provider, "Disconnected in
 * {provider}" (`disconnectedName`) in the warning colour, its button Reconnect.
 */
export function connectionLine(
  connection: RowConnection | undefined,
  authType?: ProviderAuthType | null,
  provider = "",
): {
  text: string;
  tone: "muted" | "warn";
} {
  if (isKeyless(authType)) return { text: CONNECTION_CONNECTED, tone: "muted" };
  if (connection && disconnectedAtProvider(connection) && provider)
    return {
      text: disconnectedIn(disconnectedName(connection.providerId, provider)),
      tone: "warn",
    };
  const state = connectionState(connection);
  const name = connection?.externalAccount.displayName ?? "";
  if (state !== "not-connected" && name.includes("@"))
    return { text: name, tone: "muted" };
  if (
    state === "connected" &&
    (authType === "smart-backend" || authType === "smart-launch") &&
    name
  )
    return { text: name, tone: "muted" };
  // No email, as QuickBooks sends none: the company the grant belongs to,
  // when the platform read one at connect (§12.1 #283), in "Connected"'s place.
  if (state === "connected" && connection?.companyName)
    return { text: connection.companyName, tone: "muted" };
  if (state === "connected")
    return { text: CONNECTION_CONNECTED, tone: "muted" };
  if (state === "attention")
    return { text: CONNECTION_ATTENTION, tone: "warn" };
  return { text: CONNECTION_NOT_CONNECTED, tone: "muted" };
}

/**
 * The row's one button, for an owner or admin: Connect, Reconnect, or
 * Disconnect — an EHR sign-in's Reconnect (`authType` `smart-launch`, backend
 * ADR-0054) is "Sign in again", since that is what it asks of the person.
 */
export function connectionAction(
  state: ConnectionRowState,
  authType?: ProviderAuthType | null,
): "Connect" | "Reconnect" | "Sign in again" | "Disconnect" {
  if (state === "connected") return DISCONNECT_LABEL;
  if (state === "attention")
    return authType === "smart-launch" ? SIGN_IN_AGAIN_LABEL : RECONNECT_LABEL;
  return CONNECT_LABEL;
}

/**
 * The row's button as a screen reader names it: "Connect EHR", "Sign in again
 * to EHR" — its visible words first, so a person who says them reaches it
 * (WCAG 2.5.3).
 */
export function actionLabel(
  action: ReturnType<typeof connectionAction>,
  name: string,
): string {
  return action === SIGN_IN_AGAIN_LABEL
    ? `${action} to ${name}`
    : `${action} ${name}`;
}

/** Disconnect's question (spec A4). */
export function disconnectTitle(name: string): string {
  return `Disconnect ${name}?`;
}

/** What Disconnect stops, by the live flows the platform counts (`usedByCount`). */
export function disconnectBody(liveFlows: number): string {
  if (liveFlows === 1)
    return "1 live flow uses it. It stops until you connect it again.";
  if (liveFlows > 1)
    return `${liveFlows} live flows use it. They stop until you connect it again.`;
  return "You can connect it again any time.";
}

/** A vendor row's state while the platform holds no key for it (the owner's D6). */
export const VENDOR_NOT_AVAILABLE = "Not available yet";

/** An EHR vendor as its row draws it: the providers read's `vendorChoices` (backend ADR-0055). */
export type VendorChoice = {
  id: string;
  label: string;
  icon: string;
  /** Whether the platform holds its key, so a sign-in can begin. */
  available: boolean;
};

/** A provider as far as its vendors go: a SMART provider lists them. */
type VendorSource = {
  icon?: string | null;
  vendorChoices?: readonly VendorChoice[];
  vendors?: readonly { id: string; label: string; icon?: string }[];
};

/**
 * A SMART provider's rows, in the platform's order (backend ADR-0055): its
 * `vendorChoices` — every live vendor, its key held or not, and each test
 * system whose key is held; from a platform before them, its `vendors`, each
 * available. None for any other provider, which is its own one row.
 */
export function vendorChoicesOf(
  provider: VendorSource | undefined,
): VendorChoice[] {
  if (provider?.vendorChoices) return [...provider.vendorChoices];
  return (provider?.vendors ?? []).map(({ id, label, icon }) => ({
    id,
    label,
    icon: icon ?? "",
    available: true,
  }));
}

/** The vendor a connection names, from its provider's lists; none when it names none they hold. */
function namedVendor(
  provider: VendorSource | undefined,
  connection: Pick<RowConnection, "vendor"> | undefined,
): { label: string; icon?: string } | undefined {
  const id = connection?.vendor;
  if (!id) return undefined;
  return (
    provider?.vendorChoices?.find((choice) => choice.id === id) ??
    provider?.vendors?.find((vendor) => vendor.id === id)
  );
}

/** The label of the EHR vendor a connection names (backend ADR-0055); none when it names none. */
export function vendorLabel(
  provider: VendorSource | undefined,
  connection: Pick<RowConnection, "vendor"> | undefined,
): string | undefined {
  return namedVendor(provider, connection)?.label;
}

/**
 * The face a connection is drawn with, wherever it is named (backend
 * ADR-0055): the EHR vendor its sign-in names (`vendor`) — that vendor's mark
 * and label, from the providers read — ahead of every other name, the flow's
 * "EHR" included; else the provider's own icon and `name`, as before. A
 * connection made before connections named their vendor keeps that drawing.
 */
export function connectionFace(
  provider: VendorSource | undefined,
  connection: Pick<RowConnection, "vendor"> | undefined,
  name: string,
): { name: string; icon: string | null } {
  const vendor = namedVendor(provider, connection);
  return vendor
    ? { name: vendor.label, icon: vendor.icon ?? null }
    : { name, icon: provider?.icon ?? null };
}

/** A vendor row's state: a connection's, or not available yet. */
export type VendorRowState = ConnectionRowState | "unavailable";

/**
 * One vendor's row (the owner's D6: "Not available yet" · "Not connected" ·
 * "Connected" · "Needs attention"): the workspace's EHR connection's state
 * when it names this vendor; else not connected, or not available yet while
 * the platform holds no key for it. A connection is never drawn as not
 * available.
 */
export function vendorRowState(
  choice: VendorChoice,
  connection: RowConnection | undefined,
): VendorRowState {
  const state = connectionState(
    connection?.vendor === choice.id ? connection : undefined,
  );
  return state === "not-connected" && !choice.available ? "unavailable" : state;
}

/** A vendor row's line: as any connection's (`connectionLine`), or "Not available yet". */
export function vendorRowLine(
  choice: VendorChoice,
  connection: RowConnection | undefined,
  authType?: ProviderAuthType | null,
): { text: string; tone: "muted" | "warn" } {
  if (vendorRowState(choice, connection) === "unavailable")
    return { text: VENDOR_NOT_AVAILABLE, tone: "muted" };
  return connectionLine(
    connection?.vendor === choice.id ? connection : undefined,
    authType,
    choice.label,
  );
}

/**
 * A vendor row's one button, for an owner or admin: none while it is not
 * available. A row whose vendor the platform no longer offers — not in its
 * `vendors` (`offered` false), so no sign-in to it can begin — has Disconnect
 * alone while its connection is live, and else none: never "Sign in again"
 * or Connect (the session's choice, Round 22's review).
 */
export function vendorRowAction(
  state: VendorRowState,
  authType?: ProviderAuthType | null,
  {
    offered = true,
    connection,
  }: { offered?: boolean; connection?: RowConnection } = {},
): ReturnType<typeof connectionAction> | null {
  if (state === "unavailable") return null;
  if (offered) return connectionAction(state, authType);
  return state !== "not-connected" && live(connection)
    ? DISCONNECT_LABEL
    : null;
}

/**
 * A connection's name as its row names it (`connectionFace`), by its
 * provider among the workspace's connections: the EHR vendor its connection
 * names — "Epic" — else the provider's own name. Set up's "Connect {names}
 * first." names each account so.
 */
export function connectionName(
  provider: VendorSource & { providerId: string; displayName: string },
  connections: readonly RowConnection[],
): string {
  return connectionFace(
    provider,
    connectionFor(connections, provider.providerId),
    provider.displayName,
  ).name;
}

/** A connection that still holds its sign-in: any but one disconnected (the platform's rule). */
function live(connection: RowConnection | undefined): boolean {
  return Boolean(connection) && connection?.status !== "disconnected";
}

/**
 * One EHR connection per workspace at a time (backend ADR-0055, ADR-0019):
 * the live connection a sign-in to `vendorId` would replace — another
 * vendor's, or one that names none — whose id Replace sends
 * (`replaceConnectionId`); none when nothing is live, or it is this vendor's.
 */
export function replacedConnection(
  connection: RowConnection | undefined,
  vendorId: string,
): string | null {
  return connection && live(connection) && connection.vendor !== vendorId
    ? connection.id
    : null;
}

/**
 * A live EHR connection no vendor row draws — made before connections named
 * their vendor, or to a vendor the platform no longer lists: drawn as its own
 * row, the provider's, as before, so it can still be seen and disconnected.
 */
export function unlistedConnection<C extends RowConnection>(
  choices: readonly VendorChoice[],
  connection: C | undefined,
): C | undefined {
  return connection &&
    live(connection) &&
    !choices.some((choice) => choice.id === connection.vendor)
    ? connection
    : undefined;
}
