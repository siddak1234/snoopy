"use client";

import { FormInput } from "@/components/ui/FormInput";
import type { OfferedProvider } from "@/lib/connections";

/**
 * The key form's fields (`ConnectionsPanel`'s Connect), and the EHR's
 * sign-in address (`SignInDialog`): a pasted-key provider's
 * `credentialFields`, each required — for the EHR, a SMART provider (backend
 * ADR-0050, D1; ADR-0054), the clinic's FHIR address and its help. Each value
 * is posted as `credential:<name>`; a SMART Backend Services EHR's vendor,
 * the row's (`vendor`, backend ADR-0055), as `credential:vendor`, unseen,
 * which the platform takes beside the address. ~~A picker of the vendors, as
 * radios, from two or more~~ until Round 22: each vendor is its own row.
 */
export function KeyFields({
  provider,
  vendor,
}: {
  provider: OfferedProvider;
  /** The vendor its row stands for, sent unseen; none for any other provider. */
  vendor?: string;
}) {
  return (
    <>
      {vendor ? (
        <input type="hidden" name="credential:vendor" value={vendor} />
      ) : null}
      {provider.credentialFields?.map((field) => (
        <FormInput
          key={field.name}
          id={`credential-${field.name}`}
          name={`credential:${field.name}`}
          type={field.secret ? "password" : "text"}
          label={field.label}
          hint={field.help}
          required
          autoComplete="off"
        />
      ))}
    </>
  );
}
