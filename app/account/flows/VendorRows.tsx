"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/ssr/CheckCircle";
import {
  CONNECTION_ROW,
  ConnectionMark,
  ConnectionRowBody,
  NoneMark,
} from "@/components/dashboard/ConnectionRow";
import {
  connectionLine,
  connectionState,
  replacedConnection,
  unlistedConnection,
  vendorChoicesOf,
  vendorRowLine,
  vendorRowState,
  type ProviderAuthType,
  type RowConnection,
  type VendorChoice,
  VENDOR_MEMBER_NOTE,
} from "@/lib/connection-rows";
import type { OfferedProvider } from "@/lib/connections";
import { NONE } from "@/lib/flow-steps";
import {
  accountMismatch,
  signInCredentials,
  signsInAtOnce,
  smartVendor,
  type SmartVendor,
} from "@/lib/smart-backend";
import { SignInDialog } from "@/app/account/connections/SignInDialog";
import { startConnect } from "@/app/account/connections/start-connect";
import { SPACING } from "@/lib/spacing";

/** One vendor a step may use: an optional connection its field names. */
export type VendorOption = {
  providerId: string;
  displayName: string;
  /** The provider's published icon name, which may name its mark. */
  icon: string | null;
  /** Whether it connects through the vendor's consent page, here. */
  connectable: boolean;
  /** The EHR a person signs in to (`smart-launch`, backend ADR-0054): its provider, whose vendors are its rows here. */
  signIn?: OfferedProvider;
  /** The provider's `authType`: `none` is a public service, always connected (platform round 2's B5). */
  authType?: ProviderAuthType;
  /** The workspace's connection to it, or none. */
  connection: RowConnection | null;
};

export const VENDOR_ASK_ADMIN = "Ask an owner or admin to connect it.";
export const VENDOR_NONE_SUB = "Save the details only.";
export const VENDOR_SAVING = "Saving…";

/**
 * One step's vendor choice (backend ADR-0037, ADR-0040; Build 21's A2): a row
 * for each vendor the connection field names, in the manifest's order, then
 * None. Each row is the one connection row (spec A4) — the vendor's mark, its
 * name, the account's email or its state under it — and **the whole row is
 * the control**; a check (24) marks the chosen one, in place of a button.
 * Drawn on Connect integration, where a tap is saved at once, and on Set up, where
 * a tap is the choice its Turn on or Save sends (the owner's AM4: "set up
 * should be made simple. vendor connections can be specific but everything is
 * there"). The app's `snoopy-mobile/components/flows/vendor-choice.tsx` on the website.
 *
 * A tap on a connected vendor or None is the choice (`onChoose`). For an owner
 * or admin, a vendor not connected is connected first through the vendor's
 * sign-in — the browser comes back to `returnTo`, where it is chosen (the
 * owner's build 20 item 2: "If i need to connect then after i click and
 * connection happens then it shoukd take me back"); one that takes a pasted
 * key is connected where its form is, Connections. For a member a vendor not
 * connected is no choice: "Ask an owner or admin to connect it."
 *
 * **The EHR is its vendors' rows** (Round 22, backend ADR-0055; the owner,
 * 2026-11-29: "only use the one selected by the user in the flow"): the EHR
 * a person signs in to (`signIn`, ADR-0054) is one row per vendor the
 * platform lists (`vendorChoices`), each its mark, its label and its state —
 * "Not available yet" is no choice, nor a vendor no longer offered (not in
 * `vendors`) that is not connected — and a live connection that names no
 * listed vendor its own row, as before. The flow holds the EHR's provider:
 * the workspace's one EHR connection, and the check is on its vendor's row.
 * A tap on a vendor not connected signs in at once for a fixed address with
 * nothing to ask (`signsInAtOnce`), else opens its dialog (`SignInDialog`:
 * Replace first while another EHR is live, its card, the sign-in) right
 * here, and the sign-in comes back to `returnTo` the same way, where it is
 * chosen (the session's D4, Round 22).
 *
 * `readOnly` is a member who may not change the flow (Build 23's B3; backend
 * §12.1 #180, the platform refuses a member's change): no row is a choice,
 * None and a connected vendor too, and under the list "Only an owner or admin
 * can change the integration." Connect integration and Set up pass it for a
 * member: only an owner or admin adds or changes a flow. ~~A new flow's Set up
 * a member's to choose (ADR-0043 §2)~~ until Round 21's stage 1.
 */
export function VendorRows({
  label,
  options,
  chosen,
  canManage,
  readOnly,
  workspaceId,
  saving,
  returnTo,
  onChoose,
}: {
  /** The group's name, for a screen reader: "Connect integration", or the step's choice on Set up. */
  label: string;
  options: VendorOption[];
  /** The vendor chosen now, or `none`. */
  chosen: string;
  canManage: boolean;
  /** A member who may not change the integration: every row inert, and the line that says so. */
  readOnly: boolean;
  /** The workspace this page shows; a connect is refused once it is not active. */
  workspaceId: string;
  /** The choice being saved: its row says "Saving…" and the rest wait. */
  saving: string | null;
  /** Where a connect started here comes back to. */
  returnTo: string;
  onChoose: (choice: string) => void;
}) {
  const router = useRouter();
  const [connecting, startConnecting] = useTransition();
  const [connectingFor, setConnectingFor] = useState<string | null>(null);
  // A connect's answer, under its row (`row`: a provider's id, or a vendor row's).
  const [rowError, setRowError] = useState<{
    row: string;
    message: string;
  } | null>(null);
  // The EHR vendor whose dialog is open, its provider by id: drawn from the
  // options as read now, so a read again brings the connection Replace names.
  const [signingIn, setSigningIn] = useState<{
    providerId: string;
    vendor: SmartVendor;
    replaces: string | null;
    skipCard: boolean;
  } | null>(null);
  const signingInOption = signingIn
    ? options.find((option) => option.providerId === signingIn.providerId)
    : undefined;
  const anyBusy = saving !== null || connecting;
  // Each row is named by its vendor alone and described by its line — its
  // state, "Saving…", or who connects it — so a screen reader says both.
  const lineIds = useId();
  const lineId = (row: string) => `${lineIds}-${row}`;

  /** A connect begun from a row: an OAuth vendor's, or an EHR vendor's sign-in that begins at once. */
  const connect = (row: string, option: VendorOption, vendor?: SmartVendor) => {
    setConnectingFor(row);
    startConnecting(async () => {
      const started = await startConnect(
        workspaceId,
        option.providerId,
        returnTo,
        vendor ? { credentials: signInCredentials(vendor) } : undefined,
      );
      if (started.status === "already") onChoose(option.providerId);
      if (started.status === "refused") {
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

  const tap = (option: VendorOption | null) => {
    if (anyBusy || readOnly) return;
    setRowError(null);
    if (!option) {
      onChoose(NONE);
      return;
    }
    if (
      connectionState(option.connection ?? undefined, option.authType) ===
      "connected"
    ) {
      onChoose(option.providerId);
      return;
    }
    // An EHR's own row is a connection no vendor row draws: its vendors' rows sign in.
    if (!canManage || option.signIn) return;
    if (!option.connectable) {
      router.push("/account/connections");
      return;
    }
    connect(option.providerId, option);
  };

  /** A tap on an EHR vendor's row (backend ADR-0055). */
  const tapVendor = (
    row: string,
    option: VendorOption & { signIn: OfferedProvider },
    choice: VendorChoice,
  ) => {
    if (anyBusy || readOnly) return;
    setRowError(null);
    const connection = option.connection ?? undefined;
    const state = vendorRowState(choice, connection);
    if (state === "connected") {
      onChoose(option.providerId);
      return;
    }
    const vendor = smartVendor(option.signIn, choice.id);
    if (!canManage || !vendor) return;
    const replaces = replacedConnection(connection, choice.id);
    const again = state === "attention";
    if (signsInAtOnce(vendor, replaces, again)) {
      connect(row, option, vendor);
      return;
    }
    setSigningIn({
      providerId: option.providerId,
      vendor,
      replaces,
      skipCard: again,
    });
  };

  const refusal = (row: string) =>
    rowError?.row === row ? (
      <p
        role="alert"
        className={`${SPACING.rowX.x} ${SPACING.inner.pb} text-xs text-[var(--error-text)]`}
      >
        {rowError.message}
      </p>
    ) : null;

  /** One row, the whole of it the control: its mark, its name, its line, the check. */
  const radio = ({
    row,
    name,
    icon,
    line,
    chosen: isChosen,
    tappable,
    busy,
    onTap,
  }: {
    row: string;
    name: string;
    icon: string | null;
    line: { text: string; tone: "muted" | "warn" };
    chosen: boolean;
    tappable: boolean;
    busy: boolean;
    onTap: () => void;
  }) => (
    <div key={row}>
      <button
        type="button"
        role="radio"
        aria-checked={isChosen}
        aria-label={name}
        aria-describedby={lineId(row)}
        disabled={!tappable || (anyBusy && !busy)}
        aria-disabled={!tappable || undefined}
        onClick={tappable ? onTap : undefined}
        data-testid={`vendor-${row}`}
        className={`${CONNECTION_ROW} rounded-[var(--radius-md)] ${SPACING.rowX.x} transition enabled:cursor-pointer enabled:hover:bg-[var(--surface-hover)]`}
      >
        <ConnectionRowBody
          mark={<ConnectionMark icon={icon} />}
          name={name}
          line={busy ? VENDOR_SAVING : line.text}
          lineTone={busy ? "muted" : line.tone}
          lineId={lineId(row)}
          right={<ChoiceMark chosen={isChosen} />}
        />
      </button>
      {refusal(row)}
    </div>
  );

  /** A vendor's own row, as before: its provider, connected or connected here. */
  const providerRadio = (option: VendorOption) => {
    const connection = option.connection ?? undefined;
    const connected =
      connectionState(connection, option.authType) === "connected";
    return radio({
      row: option.providerId,
      name: option.displayName,
      icon: option.icon,
      line:
        !connected && !canManage
          ? { text: VENDOR_ASK_ADMIN, tone: "muted" }
          : connectionLine(connection, option.authType, option.displayName),
      chosen: chosen === option.providerId,
      // Connected, or connectable by this person — never when read-only.
      tappable: !readOnly && (connected || (canManage && !option.signIn)),
      busy:
        saving === option.providerId ||
        (connecting && connectingFor === option.providerId),
      onTap: () => tap(option),
    });
  };

  /** An EHR vendor's row: its mark, its label, its state; the check while the flow's EHR is its connection. */
  const vendorRadio = (
    option: VendorOption & { signIn: OfferedProvider },
    choice: VendorChoice,
  ) => {
    const row = `${option.providerId}-${choice.id}`;
    const connection = option.connection ?? undefined;
    const state = vendorRowState(choice, connection);
    const own = connection?.vendor === choice.id;
    // A vendor no longer offered (not in `vendors`) begins no sign-in: its
    // connection is Disconnect's alone, on Connections.
    const offered = Boolean(smartVendor(option.signIn, choice.id));
    return radio({
      row,
      name: choice.label,
      icon: choice.icon,
      line:
        state !== "connected" && state !== "unavailable" && !canManage
          ? { text: VENDOR_ASK_ADMIN, tone: "muted" }
          : vendorRowLine(choice, connection, option.authType),
      chosen: chosen === option.providerId && own,
      tappable:
        !readOnly &&
        (state === "connected" ||
          (canManage && state !== "unavailable" && offered)),
      busy:
        (saving === option.providerId && own) ||
        (connecting && connectingFor === row),
      onTap: () => tapVendor(row, option, choice),
    });
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex flex-col divide-y divide-[var(--ring)]"
    >
      {options.flatMap((option) => {
        const signIn = option.signIn;
        const choices = signIn ? vendorChoicesOf(signIn) : [];
        if (!signIn || choices.length === 0) return [providerRadio(option)];
        const ehr = { ...option, signIn };
        return [
          ...(unlistedConnection(choices, option.connection ?? undefined)
            ? [providerRadio(option)]
            : []),
          ...choices.map((choice) => vendorRadio(ehr, choice)),
        ];
      })}
      <button
        type="button"
        role="radio"
        aria-checked={chosen === NONE}
        aria-label="None"
        aria-describedby={lineId(NONE)}
        disabled={readOnly || (anyBusy && saving !== NONE)}
        aria-disabled={readOnly || undefined}
        onClick={readOnly ? undefined : () => tap(null)}
        data-testid="vendor-none"
        className={`${CONNECTION_ROW} rounded-[var(--radius-md)] ${SPACING.rowX.x} transition enabled:cursor-pointer enabled:hover:bg-[var(--surface-hover)]`}
      >
        <ConnectionRowBody
          mark={<NoneMark />}
          name="None"
          line={saving === NONE ? VENDOR_SAVING : VENDOR_NONE_SUB}
          lineId={lineId(NONE)}
          right={<ChoiceMark chosen={chosen === NONE} />}
        />
      </button>
      {readOnly ? (
        <p
          data-testid="vendor-member-note"
          className={`${SPACING.rowX.x} ${SPACING.group.pt} text-xs text-[var(--muted)]`}
        >
          {VENDOR_MEMBER_NOTE}
        </p>
      ) : null}
      {signingIn && signingInOption?.signIn ? (
        <SignInDialog
          provider={signingInOption.signIn}
          vendor={signingIn.vendor}
          replaces={signingIn.replaces}
          live={signingInOption.connection?.id}
          skipCard={signingIn.skipCard}
          workspaceId={workspaceId}
          returnTo={returnTo}
          onAlready={() => {
            setSigningIn(null);
            onChoose(signingIn.providerId);
            router.refresh();
          }}
          onClose={() => setSigningIn(null)}
          onReread={() => router.refresh()}
        />
      ) : null}
    </div>
  );
}

/** The check (24) on the chosen row; the row's own state says it to a screen reader. */
function ChoiceMark({ chosen }: { chosen: boolean }) {
  return (
    <span aria-hidden className="inline-flex size-6 shrink-0">
      {chosen ? (
        <CheckCircleIcon
          size={24}
          weight="fill"
          className="text-[var(--accent-strong)]"
        />
      ) : null}
    </span>
  );
}
