"use client";

import {
  useEffect,
  useState,
  useSyncExternalStore,
  useTransition,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/FormError";
import Modal from "@/components/ui/Modal";
import {
  ConnectionMark,
  ConnectionRow,
} from "@/components/dashboard/ConnectionRow";
import {
  CONNECTIONS_MANAGED_BY,
  DISCONNECT_LABEL,
  actionLabel,
  connectionAction,
  connectionFor,
  connectionLine,
  connectionState,
  disconnectBody,
  disconnectTitle,
  isKeyless,
  replacedConnection,
  unlistedConnection,
  vendorChoicesOf,
  vendorRowAction,
  vendorRowLine,
  vendorRowState,
  type VendorChoice,
} from "@/lib/connection-rows";
import type { Connection, OfferedProvider } from "@/lib/connections";
import {
  accountMismatch,
  ehrSignInReturn,
  isSmart,
  opensKeyForm,
  signInCredentials,
  signsInAtOnce,
  smartVendor,
  type SmartVendor,
} from "@/lib/smart-backend";
import { connectProviderWithKey, disconnectConnection } from "./actions";
import { KeyFields } from "./KeyFields";
import { SignInDialog } from "./SignInDialog";
import {
  PENDING_CONNECT,
  takeConnectReturn,
  withCallbackStatus,
} from "./pending-connect";
import { startConnect } from "./start-connect";
import { Group } from "@/components/dashboard/Group";
import { SPACING } from "@/lib/spacing";

function pendingConnect(): string | null {
  try {
    return sessionStorage.getItem(PENDING_CONNECT);
  } catch {
    return null;
  }
}

const noSubscription = () => () => {};

/** A vendor's row, by its provider and its id: its test id and its answer's key. */
function vendorRow(
  provider: { providerId: string },
  choice: { id: string },
): string {
  return `${provider.providerId}-${choice.id}`;
}

/**
 * The connections a page lists, each the one row (Build 21, spec A4; the
 * owner's build 20 items 6 and 7): Connections, and a flow page's Connections
 * — one row for every provider, its mark at 24, its name, the account's email
 * or its state under it, and for an owner or admin one button of ours:
 * Connect, Reconnect or Disconnect. ~~What connecting it lets flows do, "Used
 * by N live flows", Available connections, Intuit's Connect button image,
 * "Disconnect from QuickBooks" and Replace account~~ until Build 21 (the
 * owner's ~04:15Z: "we will list on apples app store not intuits. so we do
 * not need that"); the platform's replace route is used only by an EHR
 * sign-in's Replace, in its dialog (`SignInDialog`, backend ADR-0054).
 *
 * `canManage` is the page's reading of the platform's rule: connecting or
 * disconnecting supersedes the account every flow in the workspace acts
 * through, so it is an owner's or an admin's. A member sees the rows and is
 * told who can change them (register F8); the server refuses them either way.
 *
 * Connect and Reconnect go through the provider at once — Reconnect keeps the
 * account (backend ADR-0019 §4) — and a key provider's opens its key form
 * (`KeyFields`). A connect started on a flow's page (`returnTo`) comes back to
 * it, and a sign-in refused for a reason a person can act on says it in the
 * spec's words (`ehrSignInReturn`), here or on that page. **Disconnect asks
 * first**, saying what it stops: "{n} live flows use it. They stop until you
 * connect it again."
 *
 * **An EHR is its vendors' rows** (Round 22, backend ADR-0055): a SMART
 * provider is one row per vendor the platform lists (`vendorChoices`) — its
 * mark, its label, its state ("Not available yet", "Not connected",
 * "Connected", "Needs attention") and its one button, none while it is not
 * available, and Disconnect alone for a vendor no longer offered — and a
 * live connection that names no listed vendor its own row, as before, with
 * Disconnect. A vendor's Connect signs in at once for a
 * fixed address with nothing to ask (`signsInAtOnce`: Epic's test system);
 * any other opens its dialog (`SignInDialog`): Replace first when another EHR
 * connection is live (one per workspace), its card, then the sign-in. A SMART
 * Backend Services EHR's (ADR-0050) opens the key form, the row's vendor sent
 * unseen. Its Reconnect is "Sign in again", which shows no card.
 */
export function ConnectionsPanel({
  connections,
  providers,
  canManage,
  callbackStatus,
  callbackReason = null,
  workspaceId,
  returnTo,
}: {
  connections: Connection[];
  /** The providers to list, in order: every one on Connections, a flow's own on its page. */
  providers: OfferedProvider[];
  canManage: boolean;
  /** Back from a vendor's sign-in, as the platform's callback said it ended. */
  callbackStatus: "connected" | "error" | null;
  /** A refused EHR sign-in's reason, one with words (`ehrSignInReturn`); else null. */
  callbackReason?: string | null;
  /** The workspace this page shows; every action is refused once it is not active. */
  workspaceId: string;
  /** Where a connect started here comes back to: a flow's page. */
  returnTo?: string;
}) {
  const router = useRouter();
  const [selectedProvider, setSelectedProvider] =
    useState<OfferedProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A connect's answer, under its row (`row`: a provider's id, or a vendor row's).
  const [rowError, setRowError] = useState<{
    row: string;
    message: string;
  } | null>(null);
  const [retryWithSameIntent, setRetryWithSameIntent] = useState(false);
  const [connectionIntentKey, setConnectionIntentKey] = useState<string | null>(
    null,
  );
  const [pending, startTransition] = useTransition();
  // The row a connect was started from: a provider's id, or a vendor's row's.
  const [busyRow, setBusyRow] = useState<string | null>(null);
  // A SMART Backend Services EHR's key form: the vendor its row stands for.
  const [selectedVendor, setSelectedVendor] = useState<SmartVendor | null>(
    null,
  );
  // An EHR vendor's dialog: its provider by id, so a read again brings the
  // connection Replace names.
  const [signingIn, setSigningIn] = useState<{
    providerId: string;
    vendor: SmartVendor;
    replaces: string | null;
    skipCard: boolean;
  } | null>(null);
  // The connection whose disconnect is being confirmed — by its provider,
  // named as its row names it — and its refusal.
  const [disconnecting, setDisconnecting] = useState<{
    provider: OfferedProvider;
    name: string;
  } | null>(null);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Read in the browser only: the server cannot know, so the unfinished-connect
  // banner is drawn once, in its final words, rather than announced as one
  // sentence and changed to another on hydration.
  const returnedFor = useSyncExternalStore(
    noSubscription,
    pendingConnect,
    () => undefined,
  );

  // A connect started on a flow's page goes back there once the vendor's
  // sign-in has landed here, with how it ended (spec A2).
  useEffect(() => {
    if (!callbackStatus) return;
    const back = takeConnectReturn();
    if (back)
      router.replace(withCallbackStatus(back, callbackStatus, callbackReason));
  }, [callbackStatus, callbackReason, router]);

  const close = () => {
    setSelectedProvider(null);
    setSelectedVendor(null);
    setError(null);
    setRetryWithSameIntent(false);
    setConnectionIntentKey(null);
  };

  const connectionOf = (providerId: string) =>
    connectionFor(connections, providerId);

  const already = (name: string, connectedAs: string) => {
    setNotice(
      `${name} is already connected as ${connectedAs}, with everything it needs — there is nothing to authorize.`,
    );
    router.refresh();
  };

  /**
   * A connect begun from a row, its answer under that row: an OAuth
   * provider's, or an EHR vendor's sign-in that begins at once — whose 409
   * says its first sentence and reads the connections again, so the next
   * press asks Replace.
   */
  const authorize = (
    row: string,
    provider: OfferedProvider,
    vendor?: SmartVendor,
  ) => {
    setBusyRow(row);
    startTransition(async () => {
      const started = await startConnect(
        workspaceId,
        provider.providerId,
        returnTo,
        vendor ? { credentials: signInCredentials(vendor) } : undefined,
      );
      if (started.status === "already") {
        setBusyRow(null);
        already(vendor?.label ?? provider.displayName, started.connectedAs);
        return;
      }
      if (started.status === "refused") {
        setBusyRow(null);
        setRowError({
          row,
          message: started.replaceable
            ? accountMismatch(false)
            : started.message,
        });
        if (started.replaceable) router.refresh();
      }
    });
  };

  const opened = () => {
    setError(null);
    setRowError(null);
    setNotice(null);
  };

  /** The key form, its intent new. */
  const openKeyForm = (provider: OfferedProvider, vendor?: SmartVendor) => {
    // This is intentionally browser-memory only: it identifies one explicit
    // connect intent, but neither it nor any credential is persisted.
    setConnectionIntentKey(`connection-${crypto.randomUUID()}`);
    setRetryWithSameIntent(false);
    setSelectedVendor(vendor ?? null);
    setSelectedProvider(provider);
  };

  /** The row's one button. What the last one came back with goes as the next is pressed. */
  const press = (provider: OfferedProvider, name = provider.displayName) => {
    opened();
    const connection = connectionOf(provider.providerId);
    // A live EHR connection no vendor row draws has Disconnect alone.
    if (
      connectionState(connection) === "connected" ||
      (isSmart(provider.authType) && connection)
    ) {
      setDisconnectError(null);
      setDisconnecting({ provider, name });
      return;
    }
    if (opensKeyForm(provider.authType)) {
      openKeyForm(provider);
      return;
    }
    authorize(provider.providerId, provider);
  };

  /** An EHR vendor's row's one button (backend ADR-0055). */
  const pressVendor = (provider: OfferedProvider, choice: VendorChoice) => {
    opened();
    const connection = connectionOf(provider.providerId);
    const state = vendorRowState(choice, connection);
    const vendor = smartVendor(provider, choice.id);
    // Connected, or a vendor no longer offered (`vendorRowAction`): Disconnect.
    if (
      vendorRowAction(state, provider.authType, {
        offered: Boolean(vendor),
        connection,
      }) === DISCONNECT_LABEL
    ) {
      setDisconnectError(null);
      setDisconnecting({ provider, name: choice.label });
      return;
    }
    if (!vendor) return;
    if (opensKeyForm(provider.authType)) {
      openKeyForm(provider, vendor);
      return;
    }
    const replaces = replacedConnection(connection, choice.id);
    const again = state === "attention";
    if (signsInAtOnce(vendor, replaces, again)) {
      authorize(vendorRow(provider, choice), provider, vendor);
      return;
    }
    setSigningIn({
      providerId: provider.providerId,
      vendor,
      replaces,
      skipCard: again,
    });
  };

  const submitKey = (formData: FormData) => {
    setError(null);
    setRetryWithSameIntent(false);
    startTransition(async () => {
      const result = await connectProviderWithKey(formData);
      if (!result.ok) {
        setError(result.error);
        setRetryWithSameIntent(Boolean(result.retryWithSameIntent));
        return;
      }
      close();
      router.refresh();
    });
  };

  const submitKeyForm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    data.set("workspaceId", workspaceId);
    submitKey(data);
  };

  const closeDisconnect = () => {
    if (pending) return;
    setDisconnecting(null);
    setDisconnectError(null);
  };

  const confirmDisconnect = ({ provider }: { provider: OfferedProvider }) => {
    const connection = connectionOf(provider.providerId);
    if (!connection) return;
    setDisconnectError(null);
    startTransition(async () => {
      const result = await disconnectConnection(workspaceId, connection.id);
      if (!result.ok) {
        setDisconnectError(result.error);
        return;
      }
      setDisconnecting(null);
      router.refresh();
    });
  };

  // Still active only when the provider the connect left for has a live
  // connection — never because some other provider does (register F100).
  const stillActive =
    typeof returnedFor === "string" &&
    connections.some(
      (connection) =>
        connection.providerId === returnedFor &&
        connection.status === "connected",
    );

  /** A row's one button: Disconnect in red (it ends the connection every flow here acts through, the owner's build 12, #5); else ours. */
  const rowButton = (
    row: string,
    action: ReturnType<typeof connectionAction>,
    name: string,
    onClick: () => void,
  ) =>
    action === DISCONNECT_LABEL ? (
      <Button
        type="button"
        variant="danger"
        size="sm"
        disabled={pending}
        aria-label={`Disconnect ${name}`}
        onClick={onClick}
      >
        Disconnect
      </Button>
    ) : (
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={pending}
        aria-label={actionLabel(action, name)}
        onClick={onClick}
      >
        {busyRow === row && pending ? "Working…" : action}
      </Button>
    );

  /** A connect's refusal, under its row. */
  const rowRefusal = (row: string) =>
    rowError?.row === row ? (
      <p
        role="alert"
        className={`${SPACING.inner.pb} text-xs text-[var(--error-text)]`}
      >
        {rowError.message}
      </p>
    ) : null;

  /** A provider's one row; an EHR's, its live connection no vendor row draws. */
  const providerRow = (provider: OfferedProvider) => {
    const connection = connectionOf(provider.providerId);
    // A public service (`authType` none) is connected, with no
    // button: nothing to connect or disconnect (platform round 2's B5).
    const keyless = isKeyless(provider.authType);
    const state = connectionState(connection, provider.authType);
    const line = connectionLine(
      connection,
      provider.authType,
      provider.displayName,
    );
    // An EHR's own row is a live connection no vendor row draws: Disconnect
    // alone, since its vendor is not known to sign in to again.
    const action = isSmart(provider.authType)
      ? connection && connection.status !== "disconnected"
        ? DISCONNECT_LABEL
        : null
      : connectionAction(state, provider.authType);
    return (
      <li key={provider.providerId}>
        <ConnectionRow
          testId={`connection-${provider.providerId}`}
          mark={<ConnectionMark icon={provider.icon} />}
          name={provider.displayName}
          line={line.text}
          lineTone={line.tone}
          right={
            !canManage || keyless || !action
              ? null
              : rowButton(
                  provider.providerId,
                  action,
                  provider.displayName,
                  () => press(provider),
                )
          }
        />
        {rowRefusal(provider.providerId)}
      </li>
    );
  };

  const signingInProvider = signingIn
    ? providers.find((provider) => provider.providerId === signingIn.providerId)
    : undefined;

  return (
    <Group>
      {callbackStatus === "connected" ? (
        <p
          role="status"
          className={`${SPACING.group.bottom} text-sm text-[var(--success-text)]`}
        >
          Connection completed successfully.
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className={`${SPACING.group.bottom} text-sm text-[var(--success-text)]`}
        >
          {notice}
        </p>
      ) : null}
      {callbackStatus === "error" && returnedFor !== undefined ? (
        <p
          role="alert"
          className={`${SPACING.group.bottom} text-sm text-[var(--error-text)]`}
        >
          {ehrSignInReturn(callbackReason) ??
            (stillActive
              ? "The new authorization didn't complete, so nothing changed — your existing connection is still active. Try again or contact an owner."
              : "The connection could not be completed. Try again or contact an owner.")}
        </p>
      ) : null}

      {providers.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">
          No connection providers are available in this environment.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-[var(--ring)]">
          {providers.flatMap((provider) => {
            const connection = connectionOf(provider.providerId);
            const choices = isSmart(provider.authType)
              ? vendorChoicesOf(provider)
              : [];
            if (choices.length === 0) return [providerRow(provider)];
            const unlisted = unlistedConnection(choices, connection);
            return [
              ...(unlisted ? [providerRow(provider)] : []),
              ...choices.map((choice) => {
                const row = vendorRow(provider, choice);
                const state = vendorRowState(choice, connection);
                const line = vendorRowLine(
                  choice,
                  connection,
                  provider.authType,
                );
                const action = vendorRowAction(state, provider.authType, {
                  offered: Boolean(smartVendor(provider, choice.id)),
                  connection,
                });
                return (
                  <li key={row}>
                    <ConnectionRow
                      testId={`connection-${row}`}
                      mark={<ConnectionMark icon={choice.icon} />}
                      name={choice.label}
                      line={line.text}
                      lineTone={line.tone}
                      right={
                        canManage && action
                          ? rowButton(row, action, choice.label, () =>
                              pressVendor(provider, choice),
                            )
                          : null
                      }
                    />
                    {rowRefusal(row)}
                  </li>
                );
              }),
            ];
          })}
        </ul>
      )}
      {canManage || providers.length === 0 ? null : (
        <p className={`${SPACING.inner.top} text-sm text-[var(--muted)]`}>
          {CONNECTIONS_MANAGED_BY}
        </p>
      )}

      {disconnecting ? (
        <Modal
          onClose={closeDisconnect}
          bubble
          ariaLabelledBy="disconnect-connection-title"
          ariaDescribedBy="disconnect-connection-description"
          zIndex={100}
          dismissible={!pending}
        >
          <h2
            id="disconnect-connection-title"
            className="text-xl font-semibold text-[var(--text)]"
          >
            {disconnectTitle(disconnecting.name)}
          </h2>
          <p
            id="disconnect-connection-description"
            className={`${SPACING.title.top} text-sm text-[var(--muted)]`}
          >
            {disconnectBody(
              connectionOf(disconnecting.provider.providerId)?.usedByCount ?? 0,
            )}
          </p>
          <FormError message={disconnectError} className={SPACING.inner.top} />
          <div
            className={`${SPACING.group.top} flex flex-wrap ${SPACING.inner.gap}`}
          >
            <Button
              type="button"
              variant="ghost"
              onClick={closeDisconnect}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => confirmDisconnect(disconnecting)}
              disabled={pending}
            >
              {pending ? "Disconnecting…" : "Disconnect"}
            </Button>
          </div>
        </Modal>
      ) : null}

      {selectedProvider ? (
        <Modal
          onClose={close}
          bubble
          ariaLabelledBy="connect-provider-title"
          ariaDescribedBy="connect-provider-description"
          zIndex={100}
        >
          <h2
            id="connect-provider-title"
            className="text-xl font-semibold text-[var(--text)]"
          >
            Connect {selectedVendor?.label ?? selectedProvider.displayName}
          </h2>
          <p
            id="connect-provider-description"
            className={`${SPACING.title.top} text-sm text-[var(--muted)]`}
          >
            Provide the connection details supplied by this provider.
          </p>
          <form
            onSubmit={submitKeyForm}
            className={`${SPACING.group.top} flex flex-col ${SPACING.group.gap}`}
          >
            <input
              type="hidden"
              name="providerId"
              value={selectedProvider.providerId}
            />
            <input
              type="hidden"
              name="idempotencyKey"
              value={connectionIntentKey ?? ""}
            />
            <KeyFields
              provider={selectedProvider}
              vendor={selectedVendor?.id}
            />
            <FormError message={error} />
            {retryWithSameIntent ? (
              <p className="text-xs text-[var(--muted)]">
                This request may still be in progress. Retry with the same
                details or refresh the connection list; a new connection request
                was not created.
              </p>
            ) : null}
            <div className={`flex flex-wrap ${SPACING.inner.gap}`}>
              <Button
                type="button"
                variant="ghost"
                onClick={close}
                disabled={pending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending
                  ? "Verifying…"
                  : retryWithSameIntent
                    ? "Retry verification"
                    : "Verify and connect"}
              </Button>
              {retryWithSameIntent ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={pending}
                  onClick={() => router.refresh()}
                >
                  Refresh connections
                </Button>
              ) : null}
            </div>
          </form>
        </Modal>
      ) : null}

      {signingIn && signingInProvider ? (
        <SignInDialog
          provider={signingInProvider}
          vendor={signingIn.vendor}
          replaces={signingIn.replaces}
          live={connectionOf(signingIn.providerId)?.id}
          skipCard={signingIn.skipCard}
          workspaceId={workspaceId}
          returnTo={returnTo}
          onAlready={(connectedAs) => {
            setSigningIn(null);
            already(signingIn.vendor.label, connectedAs);
          }}
          onClose={() => setSigningIn(null)}
          onReread={() => router.refresh()}
        />
      ) : null}
    </Group>
  );
}
