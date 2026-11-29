import { notFound } from "next/navigation";
import {
  emptyWhenUnavailable,
  listApprovals,
  listAutomations,
  readItem,
  readRun,
  readSubscription,
  type Approval,
  type RunDetail,
  type Subscription,
} from "@/lib/automations";
import { connectionFor, vendorLabel } from "@/lib/connection-rows";
import {
  listConnectionProviders,
  listConnections,
  type Connection,
  type OfferedProvider,
} from "@/lib/connections";
import { settingLine, stepTitle } from "@/lib/flow-steps";
import {
  PlatformNotConfiguredError,
  PlatformServerError,
} from "@/lib/platform-server";
import { readsJobApprovals } from "@/lib/run-progress";
import { verdictNamesOf } from "@/lib/run-verdict";
import { roleInWorkspace, type WorkspaceRole } from "@/lib/tenancy";
import type { RunFlow } from "./RunLive";

/**
 * What a run's page and its details page read on the server (Build 21, spec
 * A7; build 28's item 9 split them): the run, by its FULL id, every step from
 * the start and its page body as blocks (backend ADR-0048; `readRun`) — drawn
 * once, then kept live by `RunLive`.
 *
 * The screen renders `steps` — what the automation reported against the steps
 * its manifest declares — and not `events`, which is the platform's own record
 * of state transitions. The run names no flow (`Run.templateId`'s own words: a
 * screen joins the catalog), so its name, steps' titles and groups come from
 * there — a batch run's from its flow's `batch.pipeline` (ADR-0048 amendment
 * 6); its file page's word is its version's file fields (`runFileRows`).
 * A held run's approvals are read too, for step 4 on its steps face, and
 * a run's that waited and went on, for its saved review's count (Round 21's
 * F2; `readsJobApprovals`). The
 * role goes with every run, held or not: the approval form in a run's blocks
 * offers Approve and Deny to a role it names (Build 24, P6; the role read as
 * Approvals reads it, from the workspace list the layout read already), and
 * a run that turns held while its page is open is read again in the browser
 * (`RunLive`) until the form comes.
 *
 * And its flow, as it is now (Build 22, the session's S23): a setting step's
 * line — the integration chosen — and a title by connection ("QuickBooks
 * updated") follow the connection choices the run started with
 * (`RunDetail.connectionChoices`, backend §12.1 #290), over the flow's
 * settings; a run made before they were saved follows the flow's settings, as
 * before. Read by its id, in any status,
 * archived too (backend §12.1 #319; it was the live list, then the archived
 * one, the app's M6); a flow that cannot be read costs those two their words,
 * never the page.
 *
 * A connection is named as its row names it (backend ADR-0055): the EHR
 * vendor the workspace's connection names — "Epic (test system)" — ahead of
 * the flow's own name for it ("EHR"), on the step's line and in an approval's
 * expiry (`providerNames`); the connections and the providers are read
 * alongside the rest, used for a flow that declares one, and a read that
 * fails costs only those words.
 *
 * And, for the run's own page (`withItem`), its job's title when it belongs
 * to one (`run.itemId`): the line under its steps face's flow name (the
 * owner's builds 37 and 39, item 10), one `readItem` that settles alone — a
 * job that cannot be read costs the line, never the page.
 */
export type RunPageData = {
  detail: RunDetail;
  flow: RunFlow;
  approvals: Approval[];
  role: WorkspaceRole | undefined;
  /** Its job's title, read only `withItem`; undefined when none or unread. */
  itemTitle: string | undefined;
};

/** The run's job's title, or `undefined` when it cannot be read. */
async function readItemTitle(
  workspaceId: string,
  itemId: string,
): Promise<string | undefined> {
  try {
    return (await readItem(workspaceId, itemId)).item.title;
  } catch (error) {
    if (
      error instanceof PlatformServerError ||
      error instanceof PlatformNotConfiguredError
    )
      return undefined;
    throw error;
  }
}

/** The workspace's connections and the providers, or none when either cannot be read. */
async function readConnectionFaces(
  workspaceId: string,
): Promise<{ providers: OfferedProvider[]; connections: Connection[] }> {
  try {
    const [providers, connections] = await Promise.all([
      listConnectionProviders(),
      listConnections(workspaceId),
    ]);
    return {
      providers: providers.providers,
      connections: connections.connections,
    };
  } catch (error) {
    if (
      error instanceof PlatformServerError ||
      error instanceof PlatformNotConfiguredError
    )
      return { providers: [], connections: [] };
    throw error;
  }
}

/** The run's flow as the platform holds it now, or `undefined` when it cannot be read or is gone. */
async function readFlow(
  workspaceId: string,
  subscriptionId: string,
): Promise<Subscription | undefined> {
  try {
    return (await readSubscription(workspaceId, subscriptionId)) ?? undefined;
  } catch (error) {
    if (
      error instanceof PlatformServerError ||
      error instanceof PlatformNotConfiguredError
    )
      return undefined;
    throw error;
  }
}

export async function readRunPage(
  workspaceId: string,
  runId: string,
  { withItem = false }: { withItem?: boolean } = {},
): Promise<RunPageData> {
  let detail;
  try {
    detail = await readRun(workspaceId, runId);
  } catch (error) {
    // A run in another workspace answers 404, same as one that does not exist.
    // Rendering the same page for both is what keeps that true here.
    if (error instanceof PlatformServerError && error.status === 404)
      notFound();
    throw error;
  }

  const waited = readsJobApprovals(detail);
  const itemId = withItem ? detail.run.itemId : undefined;
  const [catalog, approvals, subscription, role, itemTitle, connectionFaces] =
    await Promise.all([
      emptyWhenUnavailable(() => listAutomations(workspaceId), {
        automations: [],
        categories: [],
      }),
      waited
        ? emptyWhenUnavailable(() => listApprovals(workspaceId), {
            approvals: [],
          })
        : { approvals: [] },
      readFlow(workspaceId, detail.run.subscriptionId),
      roleInWorkspace(workspaceId),
      itemId ? readItemTitle(workspaceId, itemId) : undefined,
      // Alongside the rest, not after the catalog says the flow needs them.
      readConnectionFaces(workspaceId),
    ]);
  const jobApprovals = approvals.approvals.filter(
    (approval) => approval.runId === detail.run.id,
  );
  const entry = catalog.automations.find(
    (candidate) => candidate.templateId === detail.run.templateId,
  );
  const setup = subscription?.setup ?? entry?.setup ?? [];
  const faces = entry?.requiredConnections.length
    ? connectionFaces
    : { providers: [], connections: [] };
  // The run's own integration (§12.1 #290): its saved choices over the flow's
  // settings now, which a run made before they were saved still reads.
  const config = { ...subscription?.config, ...detail.connectionChoices };
  const providerName = (providerId: string) =>
    vendorLabel(
      faces.providers.find((provider) => provider.providerId === providerId),
      connectionFor(faces.connections, providerId),
    ) ??
    entry?.requiredConnections.find(
      (connection) => connection.providerId === providerId,
    )?.displayName ??
    providerId;
  // The flow's words for the run's files (build 28, item 7: "View resume"):
  // its version's file fields, in order.
  const fileFields = subscription?.runInput
    ?.filter((field) => field.control === "artifact")
    .map((field) => ({ control: field.control, title: field.title }));
  // What the flow calls its verdicts: the score's chip and colour (F1, Q5).
  const verdictNames = verdictNamesOf(subscription);
  const flow: RunFlow = entry
    ? {
        name: entry.name,
        providerNames: Object.fromEntries(
          entry.requiredConnections.map((connection) => [
            connection.providerId,
            providerName(connection.providerId),
          ]),
        ),
        ...(fileFields ? { fileFields } : {}),
        ...(verdictNames ? { verdictNames } : {}),
        pipeline: entry.pipeline.map((step) => ({
          id: step.id,
          title: step.title,
          ...(step.group ? { group: step.group } : {}),
        })),
        // A batch run's own steps (ADR-0048 amendment 6), by name.
        ...(entry.batch
          ? {
              batch: {
                pipeline: entry.batch.pipeline.map((step) => ({
                  id: step.id,
                  title: step.title,
                })),
              },
            }
          : {}),
        ...(entry.groups
          ? {
              groups: entry.groups.map((group) => ({
                id: group.id,
                title: group.title,
                ...(group.platform !== undefined
                  ? { platform: group.platform }
                  : {}),
              })),
            }
          : {}),
        ...(subscription && entry.groups
          ? {
              tracker: {
                titles: Object.fromEntries(
                  entry.groups.map((group) => [
                    group.id,
                    stepTitle(group, setup, config),
                  ]),
                ),
                settings: Object.fromEntries(
                  entry.groups.flatMap((group) => {
                    const line = settingLine(
                      group.id,
                      setup,
                      config,
                      providerName,
                    );
                    return line === null ? [] : [[group.id, line]];
                  }),
                ),
              },
            }
          : {}),
      }
    : null;

  return { detail, flow, approvals: jobApprovals, role, itemTitle };
}
