"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/FormError";
import Modal from "@/components/ui/Modal";
import type { OfferedProvider } from "@/lib/connections";
import { COPIED } from "@/lib/contact-value";
import {
  CARD_CONTINUE,
  CARD_NOT_NOW,
  EHR_ACCOUNT_MISMATCH,
  EHR_ADDRESS_LINK,
  EHR_REPLACE,
  accountMismatch,
  copyForTeam,
  numberedSteps,
  postedCredentials,
  signInCredentials,
  signInLabel,
  type SmartVendor,
} from "@/lib/smart-backend";
import { SPACING } from "@/lib/spacing";
import { KeyFields } from "./KeyFields";
import { startConnect } from "./start-connect";

type Page = "replace" | "card" | "sign-in";

/**
 * An EHR vendor's connect dialog (backend ADR-0054, ADR-0055: `authType`
 * `smart-launch`), opened from the vendor's row — on Connections
 * (`ConnectionsPanel`) and in a flow step's vendor rows (`VendorRows`) — for
 * a press that does not sign in at once (`signsInAtOnce`). Its pages, each
 * shown only when it has something to ask:
 *
 * 1. **Replace** — another EHR connection is live (`replaces`; one per
 *    workspace at a time): "This workspace is signed in to another EHR
 *    address. Replace it?", Cancel or Replace, which names it
 *    (`replaceConnectionId`).
 * 2. **The vendor's card** (`card`, the owner's 2026-11-28: "if it is
 *    locally to a vendor like epic then it should be in its own pop up
 *    card"): its title, its steps numbered, "Copy for your {label} team"
 *    (its `copy`, the client id already filled; "Copied" once on the
 *    clipboard, else the words shown to copy by hand), Continue and Not now.
 *    Skipped for a sign-in done again (`skipCard`, the session's choice).
 * 3. **The sign-in** — a vendor with a fixed address (`fhirBaseUrl`) begins
 *    from the page before, at once; any other shows "Type the address your
 *    EHR team gave you", which opens the address box and "Sign in with
 *    {label}" (`signInLabel`).
 *
 * The begin is the OAuth connect's (`startConnect`), with `credentials`
 * (`signInCredentials`); the browser goes to the EHR's own sign-in page and
 * comes back through the same return (`app/connections/page.tsx`), and on to
 * `returnTo`. A refusal is said here in the spec's words, what was typed
 * kept. A 409 `account_mismatch` — the workspace signed in elsewhere since
 * the page was read, or another address for the same vendor — asks "Replace
 * it?" while the live connection is known (`live`), and Replace begins again
 * with what the dialog holds now, naming it; any change to the address takes
 * the question back. Not known, it says the first sentence alone and the
 * connections are read again (`onReread`), which brings the question (the
 * session's D3, Round 22).
 */
export function SignInDialog({
  provider,
  vendor,
  replaces,
  live,
  skipCard = false,
  workspaceId,
  returnTo,
  onAlready,
  onClose,
  onReread,
}: {
  provider: OfferedProvider;
  /** The vendor its row stands for: its `vendors` entry, the platform holding its key. */
  vendor: SmartVendor;
  /** The live EHR connection that is another vendor's: Replace is asked first, and names it. */
  replaces: string | null;
  /** The workspace's connection to this provider, which a 409's Replace names; none, no Replace. */
  live?: string;
  /** A sign-in done again: the card is not shown again. */
  skipCard?: boolean;
  /** The workspace this page shows; the begin is refused once it is not active. */
  workspaceId: string;
  /** Where a sign-in started here comes back to: a flow's page, or its Set up. */
  returnTo?: string;
  /** The platform reused the live sign-in, as whom. */
  onAlready: (connectedAs: string) => void;
  onClose: () => void;
  /** Read the workspace's connections again: a 409 named one this page does not know. */
  onReread: () => void;
}) {
  const card = skipCard ? undefined : vendor.card;
  const [page, setPage] = useState<Page>(
    replaces ? "replace" : card ? "card" : "sign-in",
  );
  // The live connection the person said to replace, on the first page.
  const [replacing, setReplacing] = useState<string | undefined>(undefined);
  const [addressOpen, setAddressOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The 409 `account_mismatch`, for what the dialog holds now.
  const [mismatch, setMismatch] = useState(false);
  // The card's copy: on the clipboard, or refused and shown to copy by hand.
  const [copied, setCopied] = useState<"yes" | "by-hand" | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const byHand = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();

  // The address box, once opened, takes the focus its link had.
  useEffect(() => {
    if (addressOpen)
      form.current
        ?.querySelector<HTMLInputElement>("input[name^='credential:']")
        ?.focus();
  }, [addressOpen]);
  useEffect(() => {
    if (copied === "by-hand") byHand.current?.select();
  }, [copied]);

  /** What the dialog would send now: the vendor, and the address typed. */
  const credentials = () =>
    signInCredentials(
      vendor,
      form.current
        ? postedCredentials(new FormData(form.current)).fhirBaseUrl
        : undefined,
    );

  /** Begins with what the dialog holds now; Replace names the live connection. */
  const begin = (replaceConnectionId?: string) => {
    const sent = credentials();
    setError(null);
    setMismatch(false);
    startTransition(async () => {
      const started = await startConnect(
        workspaceId,
        provider.providerId,
        returnTo,
        {
          credentials: sent,
          ...(replaceConnectionId ? { replaceConnectionId } : {}),
        },
      );
      if (started.status === "already") onAlready(started.connectedAs);
      if (started.status !== "refused") return;
      if (started.replaceable) {
        // The address changed while the begin was asked: Replace answers the
        // values refused, so a 409 for values the dialog no longer holds
        // offers nothing (the session's D3).
        if (JSON.stringify(credentials()) !== JSON.stringify(sent)) return;
        setMismatch(true);
        if (!live) onReread();
        return;
      }
      setError(started.message);
    });
  };

  /** On from the Replace page or the card: the card, else the sign-in — at once for a fixed address. */
  const onward = (from: Page, replaceConnectionId?: string) => {
    if (from === "replace" && card) setPage("card");
    else if (vendor.fhirBaseUrl) begin(replaceConnectionId);
    else setPage("sign-in");
  };

  const copy = async () => {
    if (!card) return;
    try {
      await navigator.clipboard.writeText(card.copy);
      setCopied("yes");
    } catch {
      setCopied("by-hand");
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Drawn in a dialog over Set up's own form: this submit is this form's alone.
    event.stopPropagation();
    begin(replacing);
  };

  const refusal = (
    <FormError message={mismatch ? accountMismatch(Boolean(live)) : error} />
  );
  // A 409's Replace, while the connection it names is known.
  const replaceAgain =
    mismatch && live ? (
      <Button
        type="button"
        variant="secondary"
        disabled={pending}
        onClick={() => begin(live)}
      >
        {EHR_REPLACE}
      </Button>
    ) : null;
  const cancel = (words: string) => (
    <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
      {words}
    </Button>
  );
  const buttons = `${SPACING.group.top} flex flex-wrap ${SPACING.inner.gap}`;

  return (
    <Modal
      onClose={onClose}
      bubble
      ariaLabelledBy={titleId}
      zIndex={100}
      dismissible={!pending}
    >
      <h2 id={titleId} className="text-xl font-semibold text-[var(--text)]">
        {page === "card" && card ? card.title : `Connect ${vendor.label}`}
      </h2>
      {page === "replace" ? (
        <>
          <p className={`${SPACING.title.top} text-sm text-[var(--muted)]`}>
            {EHR_ACCOUNT_MISMATCH}
          </p>
          <div className={SPACING.inner.top}>{refusal}</div>
          <div className={buttons}>
            {cancel("Cancel")}
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => {
                const named = live ?? replaces ?? undefined;
                setReplacing(named);
                onward("replace", named);
              }}
            >
              {pending ? "Working…" : EHR_REPLACE}
            </Button>
          </div>
        </>
      ) : page === "card" && card ? (
        <>
          <ol
            data-testid="vendor-card-steps"
            className={`${SPACING.title.top} flex flex-col ${SPACING.inner.gap} text-sm text-[var(--text)]`}
          >
            {numberedSteps(card.steps).map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <div
            className={`${SPACING.group.top} flex flex-wrap items-center ${SPACING.inner.gap}`}
          >
            <Button type="button" variant="secondary" size="sm" onClick={copy}>
              {copyForTeam(vendor.label)}
            </Button>
            <p role="status" className="text-xs text-[var(--muted)]">
              {copied === "yes" ? COPIED : ""}
            </p>
          </div>
          {copied === "by-hand" ? (
            <textarea
              ref={byHand}
              readOnly
              value={card.copy}
              aria-label={copyForTeam(vendor.label)}
              rows={5}
              className={`${SPACING.inner.top} w-full rounded-[var(--radius-md)] border border-[var(--color-divider)] bg-[var(--color-surface)] ${SPACING.rowX.x} ${SPACING.inner.py} text-sm text-[var(--text)]`}
            />
          ) : null}
          <div className={SPACING.inner.top}>{refusal}</div>
          <div className={buttons}>
            {cancel(CARD_NOT_NOW)}
            {replaceAgain}
            <Button
              type="button"
              disabled={pending}
              onClick={() => onward("card", replacing)}
            >
              {pending ? "Working…" : CARD_CONTINUE}
            </Button>
          </div>
        </>
      ) : (
        <form
          ref={form}
          onSubmit={submit}
          onChange={(event) => {
            event.stopPropagation();
            // Replace answers the values refused, never others.
            setMismatch(false);
          }}
          className={`${SPACING.group.top} flex flex-col ${SPACING.group.gap}`}
        >
          {addressOpen ? (
            <KeyFields provider={provider} />
          ) : (
            <button
              type="button"
              onClick={() => setAddressOpen(true)}
              className="self-start text-left text-sm text-[var(--link)] underline underline-offset-2"
            >
              {EHR_ADDRESS_LINK}
            </button>
          )}
          {refusal}
          <div className={`flex flex-wrap ${SPACING.inner.gap}`}>
            {cancel("Cancel")}
            {replaceAgain}
            {addressOpen ? (
              <Button type="submit" disabled={pending}>
                {pending ? "Working…" : signInLabel(vendor.label)}
              </Button>
            ) : null}
          </div>
        </form>
      )}
    </Modal>
  );
}
