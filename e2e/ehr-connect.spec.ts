import { expect, test, type Page } from "@playwright/test";
import {
  connectionRow,
  expectNoAxeViolations,
  fixtureControl,
  fixtureRead,
  holdRequest,
  isServerAction,
} from "./helpers";

/**
 * The EHR on the website, against the loopback fixture Edge, reset before
 * each test (its surfaces: `e2e/fixtures/health-data.ts`). Round 21, Stage 2:
 * Connect your EHR as SMART Backend Services (backend ADR-0050, D1) — the key
 * form with the clinic's FHIR address, each refusal in words, and the row
 * named by the clinic's host. Round 22: the EHR a person signs in to
 * (ADR-0054), and since snoopy-backend #309 (ADR-0055) its vendors' rows —
 * each its mark, its label and its state, "Not available yet" with no button
 * — Epic's test system signed in to at once, Epic's card, the address behind
 * "Type the address your EHR team gave you", one EHR per workspace (Replace
 * asked first, in the 409's words), the platform's return, Not now and
 * Cancel, a sign-in the platform reuses, each refusal at the begin and on the
 * way back, Sign in again (no card, no question for the same address) and
 * Replace (only for the values refused, never for values changed while the
 * begin was asked, and only once the connection it names is known); a flow
 * in ICD-10 Code Check v6's shape choosing the EHR's vendor on Set up, signed
 * in to from there and back there, and on Connect integration, signed in to
 * there and saved; and a run an EHR
 * started, said on Activity and its page (ADR-0053). Every word is the
 * spec's (`lib/smart-backend.ts`, `lib/connection-rows.ts`,
 * `lib/run-progress.ts`) or the platform's (the provider's own fields). The
 * health data agreement (C3) is `e2e/health-data.spec.ts`.
 */

test.use({ storageState: process.env.PLAYWRIGHT_AUTH_STORAGE_STATE });
test.skip(
  process.env.E2E_PUBLIC_EDGE_FIXTURE !== "1",
  "requires the local public Edge fixture",
);

test.beforeEach(async () => {
  await fixtureControl("reset");
});

type Health = {
  ehrConnects: { key: string | null; credentials: Record<string, unknown> }[];
  ehrSignIns: {
    credentials: Record<string, unknown>;
    replaceConnectionId?: string;
  }[];
};
const health = async () =>
  (await fixtureRead<{ health: Health }>("counts")).health;

const CONNECTION = "e4e4e4e4-e4e4-4e4e-8e4e-e4e4e4e4e4e4";
const ADDRESS = "https://fhir.clinic.example.test/api/FHIR/R4";
const REPLACE_IT =
  "This workspace is signed in to another EHR address. Replace it?";

/** An EHR vendor's row on Connections, by its id. */
const vendorRow = (page: Page, vendor: string) =>
  connectionRow(page, `ehr-fhir-${vendor}`);

/** Epic's row pressed on Connections: its dialog, open on its card. */
async function openEpic(page: Page) {
  await page.goto("/account/connections");
  await vendorRow(page, "epic")
    .getByRole("button", { name: "Connect Epic" })
    .click();
  const card = page.getByRole("dialog", { name: "Before you sign in" });
  await expect(card).toBeVisible();
  return card;
}

/** On from Epic's card: the sign-in, its address box opened. */
async function epicSignIn(page: Page) {
  const card = page.getByRole("dialog", { name: "Before you sign in" });
  await card.getByRole("button", { name: "Continue" }).click();
  const dialog = page.getByRole("dialog", { name: "Connect Epic" });
  await dialog
    .getByRole("button", { name: "Type the address your EHR team gave you" })
    .click();
  return dialog;
}

/** The sign-in's button, named by its vendor. */
const signInWith = (
  scope: Page | ReturnType<Page["getByRole"]>,
  label: string,
) => scope.getByRole("button", { name: `Sign in with ${label}`, exact: true });

test("D1, Round 22: a SMART Backend Services EHR is its vendors' rows; a row's Connect opens the key form, its vendor sent unseen beside the FHIR address and its help; its connection, which names no vendor, is its own row with the clinic's host", async ({
  page,
}) => {
  await fixtureControl("ehr-offered?vendors=2&auth=smart-backend");
  await page.goto("/account/connections");
  await vendorRow(page, "epic")
    .getByRole("button", { name: "Connect Epic" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Connect Epic" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await expect(dialog).toContainText("Your EHR team gives you this address.");
  await expectNoAxeViolations(page);
  await dialog.getByLabel("FHIR address").fill(ADDRESS);
  await dialog.getByRole("button", { name: "Verify and connect" }).click();
  await expect(dialog).toHaveCount(0);
  const row = connectionRow(page, "ehr-fhir");
  await expect(row).toContainText("fhir.clinic.example.test");
  await expect(
    row.getByRole("button", { name: "Disconnect EHR" }),
  ).toBeVisible();
  expect(
    (await health()).ehrConnects.map(({ credentials }) => credentials),
  ).toEqual([{ vendor: "epic", fhirBaseUrl: ADDRESS }]);
});

test("D1: each address the EHR's connect will not use is said in its words, in the form, which keeps what was typed", async ({
  page,
}) => {
  await fixtureControl("ehr-offered?vendors=1&auth=smart-backend");
  await page.goto("/account/connections");
  await vendorRow(page, "epic-test")
    .getByRole("button", { name: "Connect Epic (test system)" })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Connect Epic (test system)",
  });
  const address = dialog.getByLabel("FHIR address");
  for (const [typed, said] of [
    [
      "http://fhir.clinic.example.test/api/FHIR/R4",
      "Use the https address your EHR team gave you.",
    ],
    [
      "https://silent.example.test/fhir",
      "That address didn't answer as a FHIR server.",
    ],
    [
      "https://inactive.example.test/fhir",
      "Your EHR hasn't turned on Autom8x yet. Ask your EHR team to activate it.",
    ],
  ]) {
    await address.fill(typed);
    await dialog.getByRole("button", { name: "Verify and connect" }).click();
    await expect(dialog.getByRole("alert")).toHaveText(said);
    await expect(address).toHaveValue(typed);
  }
  expect((await health()).ehrConnects.at(-1)?.credentials.vendor).toBe(
    "epic-test",
  );
  await expect(vendorRow(page, "epic-test")).toContainText("Not connected");
});

// Round 22: the EHR a person signs in to (backend ADR-0054, ADR-0055).

test("R22, ADR-0055: Connections draws the EHR as its vendors' rows — each its mark, its label, its state, a button only where a sign-in can begin; Epic's test system, its address fixed and no card, signs in at once and comes back connected, its row naming the clinic's host", async ({
  page,
}) => {
  await fixtureControl("ehr-offered?vendors=1");
  await page.goto("/account/connections");
  await expect(connectionRow(page, "ehr-fhir")).toHaveCount(0);
  for (const [vendor, label, state, file] of [
    ["epic-test", "Epic (test system)", "Not connected", "epic-logo.svg"],
    ["epic", "Epic", "Not available yet", "epic-logo.svg"],
    [
      "oracle-health",
      "Oracle Health",
      "Not available yet",
      "oracle-health-icon.png",
    ],
    [
      "eclinicalworks",
      "eClinicalWorks",
      "Not available yet",
      "eclinicalworks-icon.png",
    ],
    [
      "athenahealth",
      "athenahealth",
      "Not available yet",
      "athenahealth-icon.png",
    ],
  ]) {
    const row = vendorRow(page, vendor);
    await expect(row).toContainText(`${label}${state}`);
    await expect(row.locator("img[data-mark='image']")).toHaveAttribute(
      "src",
      `/vendors/${file}`,
    );
    await expect(row.getByRole("button")).toHaveCount(
      vendor === "epic-test" ? 1 : 0,
    );
  }
  await expectNoAxeViolations(page);
  await vendorRow(page, "epic-test")
    .getByRole("button", { name: "Connect Epic (test system)" })
    .click();
  await expect(page).toHaveURL(/\/account\/connections\?status=connected$/u);
  await expect(page.locator("main").getByRole("status")).toHaveText(
    "Connection completed successfully.",
  );
  const row = vendorRow(page, "epic-test");
  await expect(row).toContainText("fhir.epic.example.test");
  await expect(
    row.getByRole("button", { name: "Disconnect Epic (test system)" }),
  ).toBeVisible();
  expect((await health()).ehrSignIns).toEqual([
    { credentials: { vendor: "epic-test" } },
  ]);
});

test("R22, the owner's D6: Epic's card is its dialog's first page — its title, its steps numbered, Copy for your Epic team, Continue and Not now; Continue opens the sign-in, whose address waits behind its link; Sign in with Epic goes through the EHR and back", async ({
  page,
}) => {
  await fixtureControl("ehr-offered?vendors=2");
  const card = await openEpic(page);
  await expect(card.getByRole("listitem")).toHaveText([
    "1. Your Epic team downloads Autom8x Code Check.",
    "2. They give Epic access to the people who will sign in.",
    "3. Sign in with the Epic account your flows should use.",
  ]);
  await expect(card.getByRole("button", { name: "Not now" })).toBeVisible();
  await expectNoAxeViolations(page);
  await card.getByRole("button", { name: "Copy for your Epic team" }).click();
  // On the clipboard, "Copied"; refused by the browser, the words to copy by hand.
  const byHand = card.getByRole("textbox", { name: "Copy for your Epic team" });
  await expect(card.getByText("Copied").or(byHand)).toBeVisible();
  if (await byHand.isVisible())
    await expect(byHand).toHaveValue(
      'Please download the Epic app "Autom8x Code Check" (client ID fixture-client-id).',
    );
  await card.getByRole("button", { name: "Continue" }).click();
  const dialog = page.getByRole("dialog", { name: "Connect Epic" });
  await expect(dialog.getByLabel("FHIR address")).toHaveCount(0);
  await expect(signInWith(dialog, "Epic")).toHaveCount(0);
  await dialog
    .getByRole("button", { name: "Type the address your EHR team gave you" })
    .click();
  await expect(dialog.getByLabel("FHIR address")).toBeFocused();
  await expect(dialog).toContainText("Your EHR team gives you this address.");
  await expectNoAxeViolations(page);
  await dialog.getByLabel("FHIR address").fill(ADDRESS);
  await signInWith(dialog, "Epic").click();
  await expect(page).toHaveURL(/\/account\/connections\?status=connected$/u);
  const row = vendorRow(page, "epic");
  await expect(row).toContainText("fhir.clinic.example.test");
  await expect(
    row.getByRole("button", { name: "Disconnect Epic" }),
  ).toBeVisible();
  expect((await health()).ehrSignIns).toEqual([
    { credentials: { vendor: "epic", fhirBaseUrl: ADDRESS } },
  ]);
  expect((await health()).ehrConnects).toEqual([]);
});

test("R22: each address the sign-in will not begin with is said in its words, in the dialog, which keeps what was typed", async ({
  page,
}) => {
  await fixtureControl("ehr-offered?vendors=2");
  await openEpic(page);
  const dialog = await epicSignIn(page);
  const address = dialog.getByLabel("FHIR address");
  for (const [typed, said] of [
    [
      "http://fhir.clinic.example.test/api/FHIR/R4",
      "Use the https address your EHR team gave you.",
    ],
    [
      "https://silent.example.test/fhir",
      "That address didn't answer as a FHIR server.",
    ],
    [
      "https://unsupported.example.test/fhir",
      "That EHR doesn't offer the sign-in Autom8x uses. Ask your EHR team.",
    ],
  ]) {
    await address.fill(typed);
    await signInWith(dialog, "Epic").click();
    await expect(dialog.getByRole("alert")).toHaveText(said);
    await expect(address).toHaveValue(typed);
  }
  await expect(dialog.getByRole("button", { name: "Replace" })).toHaveCount(0);
  await expect(vendorRow(page, "epic")).toContainText("Not connected");
});

test("R22: a sign-in refused on the way back says why, in the spec's words, on Connections; nothing is connected", async ({
  page,
}) => {
  await fixtureControl("ehr-offered?vendors=2");
  for (const [typed, said] of [
    [
      "https://no-refresh.example.test/fhir",
      "Your EHR team needs to allow a lasting sign-in for Autom8x. Ask them, then sign in again.",
    ],
    [
      "https://token-refused.example.test/fhir",
      "Use the https address your EHR team gave you.",
    ],
    [
      "https://token-silent.example.test/fhir",
      "That address didn't answer as a FHIR server.",
    ],
  ]) {
    await openEpic(page);
    const dialog = await epicSignIn(page);
    await dialog.getByLabel("FHIR address").fill(typed);
    await signInWith(dialog, "Epic").click();
    await expect(page).toHaveURL(
      /\/account\/connections\?status=error&reason=/u,
    );
    await expect(page.locator("main").getByRole("alert")).toHaveText(said);
    await expect(vendorRow(page, "epic")).toContainText("Not connected");
  }
});

/** Epic's row needing its sign-in again, pressed: its sign-in, no card, its address box opened. */
async function openSignInAgain(page: Page) {
  await page.goto("/account/connections");
  const again = vendorRow(page, "epic").getByRole("button", {
    name: "Sign in again to Epic",
  });
  await expect(again).toHaveText("Sign in again");
  await again.click();
  const dialog = page.getByRole("dialog", { name: "Connect Epic" });
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("button", { name: "Type the address your EHR team gave you" })
    .click();
  return dialog;
}

test("R22: a sign-in the platform asks for again says Sign in again, shows no card, and to the same address asks nothing — it is connected again", async ({
  page,
}) => {
  await fixtureControl("ehr-sign-in-again");
  await page.goto("/account/connections");
  const row = vendorRow(page, "epic");
  await expect(row).toContainText("Needs attention");
  await expect(row.getByRole("button", { name: "Reconnect Epic" })).toHaveCount(
    0,
  );
  const dialog = await openSignInAgain(page);
  await expect(
    page.getByRole("dialog", { name: "Before you sign in" }),
  ).toHaveCount(0);
  await expectNoAxeViolations(page);
  await dialog.getByLabel("FHIR address").fill(ADDRESS);
  await signInWith(dialog, "Epic").click();
  await expect(page).toHaveURL(/\/account\/connections\?status=connected$/u);
  await expect(row).toContainText("fhir.clinic.example.test");
  await expect(
    row.getByRole("button", { name: "Disconnect Epic" }),
  ).toBeVisible();
  expect((await health()).ehrSignIns).toEqual([
    { credentials: { vendor: "epic", fhirBaseUrl: ADDRESS } },
  ]);
});

test("R22: another address for the same vendor asks Replace it?, and Replace signs in over the old one; Replace answers only the values refused — a change takes the question back (the session's D3)", async ({
  page,
}) => {
  await fixtureControl("ehr-sign-in-again");
  const dialog = await openSignInAgain(page);
  const address = dialog.getByLabel("FHIR address");
  await address.fill("https://fhir.other.example.test/api/FHIR/R4");
  await signInWith(dialog, "Epic").click();
  await expect(dialog.getByRole("alert")).toHaveText(REPLACE_IT);
  await expect(dialog.getByRole("button", { name: "Replace" })).toBeVisible();
  await address.fill("https://fhir.third.example.test/api/FHIR/R4");
  await expect(dialog.getByRole("button", { name: "Replace" })).toHaveCount(0);
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await signInWith(dialog, "Epic").click();
  await expect(dialog.getByRole("alert")).toHaveText(REPLACE_IT);
  await dialog.getByRole("button", { name: "Replace" }).click();
  await expect(page).toHaveURL(/\/account\/connections\?status=connected$/u);
  await expect(vendorRow(page, "epic")).toContainText(
    "fhir.third.example.test",
  );
  const signIns = (await health()).ehrSignIns;
  expect(signIns).toHaveLength(3);
  expect(signIns[2]).toEqual({
    credentials: {
      vendor: "epic",
      fhirBaseUrl: "https://fhir.third.example.test/api/FHIR/R4",
    },
    replaceConnectionId: CONNECTION,
  });
});

test("R22, one EHR per workspace: another vendor's Connect while one is live asks Replace first, in the 409's words — Cancel begins nothing — and Replace signs in to it, naming the live connection", async ({
  page,
}) => {
  await fixtureControl("ehr-connected");
  await page.goto("/account/connections");
  await expect(vendorRow(page, "epic")).toContainText(
    "fhir.clinic.example.test",
  );
  const connect = vendorRow(page, "epic-test").getByRole("button", {
    name: "Connect Epic (test system)",
  });
  await connect.click();
  const dialog = page.getByRole("dialog", {
    name: "Connect Epic (test system)",
  });
  await expect(dialog).toContainText(REPLACE_IT);
  await expectNoAxeViolations(page);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  expect((await health()).ehrSignIns).toEqual([]);
  await connect.click();
  await dialog.getByRole("button", { name: "Replace" }).click();
  await expect(page).toHaveURL(/\/account\/connections\?status=connected$/u);
  await expect(vendorRow(page, "epic-test")).toContainText(
    "fhir.epic.example.test",
  );
  await expect(vendorRow(page, "epic")).toContainText("Not connected");
  expect((await health()).ehrSignIns).toEqual([
    { credentials: { vendor: "epic-test" }, replaceConnectionId: CONNECTION },
  ]);
});

test("R22: a live sign-in from before connections named their vendor is its own row, with Disconnect alone; a vendor's Connect asks Replace first", async ({
  page,
}) => {
  await fixtureControl("ehr-connected?vendor=none");
  await page.goto("/account/connections");
  const row = connectionRow(page, "ehr-fhir");
  await expect(row).toContainText("EHRfhir.clinic.example.test");
  await expect(row.getByRole("button")).toHaveText(["Disconnect"]);
  await expect(vendorRow(page, "epic")).toContainText("Not connected");
  await vendorRow(page, "epic")
    .getByRole("button", { name: "Connect Epic" })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Connect Epic" }),
  ).toContainText(REPLACE_IT);
});

test("R22: a 409 for a sign-in this page did not know of says the first sentence alone, reads the connections again, then asks Replace it? — in the dialog, and under a row that signs in at once (the session's D3)", async ({
  page,
}) => {
  await fixtureControl("ehr-offered?vendors=2");
  await openEpic(page);
  const dialog = await epicSignIn(page);
  // Signed in elsewhere since this page read the connections.
  await fixtureControl("ehr-connected");
  // The read again is held until the words before it are seen.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/account/connections**", async (route) => {
    const request = route.request();
    if (request.method() === "GET" && request.headers()["rsc"] === "1")
      await held;
    await route.continue();
  });
  await dialog
    .getByLabel("FHIR address")
    .fill("https://fhir.other.example.test/api/FHIR/R4");
  await signInWith(dialog, "Epic").click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "This workspace is signed in to another EHR address.",
  );
  await expect(dialog.getByRole("button", { name: "Replace" })).toHaveCount(0);
  release();
  await expect(dialog.getByRole("alert")).toHaveText(REPLACE_IT);
  await dialog.getByRole("button", { name: "Replace" }).click();
  await expect(page).toHaveURL(/\/account\/connections\?status=connected$/u);
  expect(
    (await health()).ehrSignIns.map(
      (signIn) => signIn.replaceConnectionId ?? null,
    ),
  ).toEqual([null, CONNECTION]);

  // At once: Epic's test system pressed after a sign-in elsewhere.
  await page.unroute("**/account/connections**");
  await fixtureControl("reset");
  await fixtureControl("ehr-offered?vendors=1");
  await page.goto("/account/connections");
  await fixtureControl("ehr-connected");
  await vendorRow(page, "epic-test")
    .getByRole("button", { name: "Connect Epic (test system)" })
    .click();
  await expect(
    vendorRow(page, "epic-test").locator("..").getByRole("alert"),
  ).toHaveText("This workspace is signed in to another EHR address.");
  // Read again, the next press asks Replace first.
  await expect(vendorRow(page, "epic")).toContainText(
    "fhir.clinic.example.test",
  );
  await vendorRow(page, "epic-test")
    .getByRole("button", { name: "Connect Epic (test system)" })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Connect Epic (test system)" }),
  ).toContainText(REPLACE_IT);
});

const EHR_FLOW = "/account/flows/c6c6c6c6-c6c6-4c6c-8c6c-c6c6c6c6c6c6";
const EHR_FLOW_SETUP = `${EHR_FLOW}/setup`;

/** Set up's EHR choice, in its Connections section. */
const setupEhrChoice = (page: Page) =>
  page
    .getByRole("group", { name: "Connections" })
    .getByRole("radiogroup", { name: "EHR" });

test("R22: a flow in v6's shape draws its optional EHR as its vendors' rows and None in its Connections section; connected, Epic is chosen and Save saves it", async ({
  page,
}) => {
  await fixtureControl("ehr-connected");
  await fixtureControl("ehr-flow");
  await page.goto(EHR_FLOW_SETUP);
  const choice = setupEhrChoice(page);
  await expect(choice.getByRole("radio")).toHaveText([
    /Epic \(test system\)Not connected/u,
    /^Epicfhir\.clinic\.example\.test/u,
    /Oracle HealthNot available yet/u,
    /eClinicalWorksNot available yet/u,
    /athenahealthNot available yet/u,
    /None/u,
  ]);
  await expect(choice.getByRole("radio", { name: "None" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(
    choice.getByRole("radio", { name: "Oracle Health" }),
  ).toBeDisabled();
  await expectNoAxeViolations(page);
  const epic = choice.getByRole("radio", { name: "Epic", exact: true });
  await epic.click();
  await expect(epic).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/account\/flows\/c6c6c6c6-[^/]+$/u);
  const { ehrFlowSaves } = await fixtureRead<{
    ehrFlowSaves: Record<string, unknown>[];
  }>("counts");
  expect(ehrFlowSaves).toHaveLength(1);
  expect(ehrFlowSaves[0].ehr).toBe("ehr-fhir");
});

test("R22: in v6's shape, an owner's tap on Epic's test system, not yet signed in to, signs in at once from Set up and comes back to Set up with the EHR chosen, and Save saves it (the session's D4)", async ({
  page,
}) => {
  await fixtureControl("ehr-offered?vendors=1");
  await fixtureControl("ehr-flow");
  await page.goto(EHR_FLOW_SETUP);
  const test = setupEhrChoice(page).getByRole("radio", {
    name: "Epic (test system)",
  });
  await expect(test).toContainText("Not connected");
  await test.click();
  await expect(page).toHaveURL(
    /\/account\/flows\/c6c6c6c6-[^/]+\/setup\?status=connected$/u,
  );
  await expect(page.locator("main").getByRole("status")).toHaveText(
    "Connection completed successfully.",
  );
  await expect(test).toHaveAttribute("aria-checked", "true");
  await expect(test).toContainText("fhir.epic.example.test");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/account\/flows\/c6c6c6c6-[^/]+$/u);
  const { ehrFlowSaves } = await fixtureRead<{
    ehrFlowSaves: Record<string, unknown>[];
  }>("counts");
  expect(ehrFlowSaves).toHaveLength(1);
  expect(ehrFlowSaves[0].ehr).toBe("ehr-fhir");
  expect((await health()).ehrSignIns).toEqual([
    { credentials: { vendor: "epic-test" } },
  ]);
});

test("R22: a sign-in started on Set up and refused on the way back comes back to Set up, saying why in the spec's words; nothing is chosen", async ({
  page,
}) => {
  await fixtureControl("ehr-offered?vendors=2");
  await fixtureControl("ehr-flow");
  await page.goto(EHR_FLOW_SETUP);
  await setupEhrChoice(page)
    .getByRole("radio", { name: "Epic", exact: true })
    .click();
  const dialog = await epicSignIn(page);
  await dialog
    .getByLabel("FHIR address")
    .fill("https://no-refresh.example.test/fhir");
  await signInWith(dialog, "Epic").click();
  await expect(page).toHaveURL(
    /\/account\/flows\/c6c6c6c6-[^/]+\/setup\?status=error&reason=no_refresh_token$/u,
  );
  await expect(page.locator("main").getByRole("alert")).toHaveText(
    "Your EHR team needs to allow a lasting sign-in for Autom8x. Ask them, then sign in again.",
  );
  const choice = setupEhrChoice(page);
  await expect(
    choice.getByRole("radio", { name: "Epic", exact: true }),
  ).toContainText("Not connected");
  await expect(choice.getByRole("radio", { name: "None" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
});

test("R22: on Set up too, a 409 for a sign-in the page did not know of reads the connections again, then asks Replace it?, and Replace comes back to Set up with the EHR chosen", async ({
  page,
}) => {
  await fixtureControl("ehr-offered?vendors=2");
  await fixtureControl("ehr-flow");
  await page.goto(EHR_FLOW_SETUP);
  await setupEhrChoice(page)
    .getByRole("radio", { name: "Epic", exact: true })
    .click();
  const dialog = await epicSignIn(page);
  await fixtureControl("ehr-connected");
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/account/flows/*/setup**", async (route) => {
    const request = route.request();
    if (request.method() === "GET" && request.headers()["rsc"] === "1")
      await held;
    await route.continue();
  });
  await dialog
    .getByLabel("FHIR address")
    .fill("https://fhir.other.example.test/api/FHIR/R4");
  await signInWith(dialog, "Epic").click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "This workspace is signed in to another EHR address.",
  );
  release();
  await expect(dialog.getByRole("alert")).toHaveText(REPLACE_IT);
  await dialog.getByRole("button", { name: "Replace" }).click();
  await expect(page).toHaveURL(
    /\/account\/flows\/c6c6c6c6-[^/]+\/setup\?status=connected$/u,
  );
  await expect(
    setupEhrChoice(page).getByRole("radio", { name: "Epic", exact: true }),
  ).toHaveAttribute("aria-checked", "true");
  expect(
    (await health()).ehrSignIns.map(
      (signIn) => signIn.replaceConnectionId ?? null,
    ),
  ).toEqual([null, CONNECTION]);
});

test("R22: the card's Not now and the sign-in's Cancel close the dialog and begin nothing — on Connections, Epic still not connected, and on Set up, None still chosen", async ({
  page,
}) => {
  await fixtureControl("ehr-offered?vendors=2");
  await fixtureControl("ehr-flow");
  const card = await openEpic(page);
  await card.getByRole("button", { name: "Not now" }).click();
  await expect(card).toHaveCount(0);
  await openEpic(page);
  const dialog = await epicSignIn(page);
  await dialog.getByLabel("FHIR address").fill(ADDRESS);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(vendorRow(page, "epic")).toContainText("Not connected");
  expect((await health()).ehrSignIns).toEqual([]);

  await page.goto(EHR_FLOW_SETUP);
  const choice = setupEhrChoice(page);
  const epic = choice.getByRole("radio", { name: "Epic", exact: true });
  await epic.click();
  const setupDialog = await epicSignIn(page);
  await setupDialog.getByLabel("FHIR address").fill(ADDRESS);
  await setupDialog.getByRole("button", { name: "Cancel" }).click();
  await expect(setupDialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/setup$/u);
  await expect(choice.getByRole("radio", { name: "None" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(epic).toHaveAttribute("aria-checked", "false");
  expect((await health()).ehrSignIns).toEqual([]);
});

test("R22: a sign-in the platform reuses — signed in elsewhere since the page read the connections — closes the dialog and says as whom, by its vendor, on Connections; on Set up it closes the dialog with the EHR chosen", async ({
  page,
}) => {
  await fixtureControl("ehr-offered?vendors=2");
  await openEpic(page);
  const dialog = await epicSignIn(page);
  // Signed in elsewhere, to this address, since this page read the connections.
  await fixtureControl("ehr-connected");
  await dialog.getByLabel("FHIR address").fill(ADDRESS);
  await signInWith(dialog, "Epic").click();
  await expect(page.locator("main").getByRole("status")).toHaveText(
    "Epic is already connected as fhir.clinic.example.test, with everything it needs — there is nothing to authorize.",
  );
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/account\/connections$/u);
  const row = vendorRow(page, "epic");
  await expect(row).toContainText("fhir.clinic.example.test");
  await expect(
    row.getByRole("button", { name: "Disconnect Epic" }),
  ).toBeVisible();
  expect((await health()).ehrSignIns).toEqual([
    { credentials: { vendor: "epic", fhirBaseUrl: ADDRESS } },
  ]);

  // Set up, from the fixture's first state.
  await fixtureControl("reset");
  await fixtureControl("ehr-offered?vendors=2");
  await fixtureControl("ehr-flow");
  await page.goto(EHR_FLOW_SETUP);
  const epic = setupEhrChoice(page).getByRole("radio", {
    name: "Epic",
    exact: true,
  });
  await expect(epic).toContainText("Not connected");
  await epic.click();
  const setupDialog = await epicSignIn(page);
  await fixtureControl("ehr-connected");
  await setupDialog.getByLabel("FHIR address").fill(ADDRESS);
  await signInWith(setupDialog, "Epic").click();
  await expect(setupDialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/setup$/u);
  await expect(epic).toHaveAttribute("aria-checked", "true");
  await expect(epic).toContainText("fhir.clinic.example.test");
  expect((await health()).ehrSignIns).toEqual([
    { credentials: { vendor: "epic", fhirBaseUrl: ADDRESS } },
  ]);
});

test("R22: on Connect integration, an owner's tap on Epic's test system, not yet signed in to, signs in there; back connected, the EHR is saved and the page goes back to the flow", async ({
  page,
}) => {
  await fixtureControl("ehr-offered?vendors=1");
  await fixtureControl("ehr-flow");
  await page.goto(`${EHR_FLOW}/vendor?field=ehr`);
  const test = page
    .getByRole("radiogroup", { name: "Connect integration" })
    .getByRole("radio", { name: "Epic (test system)" });
  await expect(test).toContainText("Not connected");
  await test.click();
  await expect(page).toHaveURL(/\/account\/flows\/c6c6c6c6-[^/]+$/u);
  const { ehrFlowSaves } = await fixtureRead<{
    ehrFlowSaves: Record<string, unknown>[];
  }>("counts");
  expect(ehrFlowSaves).toHaveLength(1);
  expect(ehrFlowSaves[0].ehr).toBe("ehr-fhir");
  expect((await health()).ehrSignIns).toEqual([
    { credentials: { vendor: "epic-test" } },
  ]);
});

test("R22: a 409 for values changed while the begin was asked offers nothing — no Replace, no words — and the dialog keeps what was typed since (the session's D3)", async ({
  page,
}) => {
  await fixtureControl("ehr-sign-in-again");
  const dialog = await openSignInAgain(page);
  const address = dialog.getByLabel("FHIR address");
  const signIn = signInWith(dialog, "Epic");
  await address.fill("https://fhir.other.example.test/api/FHIR/R4");
  // The begin is held until the address has changed under it.
  const begin = await holdRequest(
    page,
    "**/account/connections**",
    isServerAction,
  );
  await signIn.click();
  await begin.arrived;
  await address.fill("https://fhir.third.example.test/api/FHIR/R4");
  begin.release();
  // The begin's answer is in once the button is itself again.
  await expect(signIn).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "Replace" })).toHaveCount(0);
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(address).toHaveValue(
    "https://fhir.third.example.test/api/FHIR/R4",
  );
  expect((await health()).ehrSignIns).toEqual([
    {
      credentials: {
        vendor: "epic",
        fhirBaseUrl: "https://fhir.other.example.test/api/FHIR/R4",
      },
    },
  ]);
});

test("R22: a run an EHR started says so on Activity and on its page, steps or result; a person's start says nothing new", async ({
  page,
}) => {
  await fixtureControl("runs-started-by");
  await page.goto("/account/runs");
  const rows = page.getByTestId("activity-runs").getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(
    page.getByTestId("activity-runs").getByTestId("run-started-by"),
  ).toHaveText(["Started from your EHR", "Started from your EHR"]);
  await expect(
    rows
      .filter({ hasText: "fixture-run-failed" })
      .getByTestId("run-started-by"),
  ).toHaveCount(0);
  await expectNoAxeViolations(page);
  for (const [runId, said] of [
    ["fixture-run-ok", "Started from your EHR"],
    ["fixture-run-running", "Started from your EHR"],
    ["fixture-run-failed", null],
  ] as const) {
    await page.goto(`/account/runs/${runId}`);
    await expect(page.getByTestId("run-details-row")).toBeVisible();
    if (said) await expect(page.getByTestId("run-started-by")).toHaveText(said);
    else await expect(page.getByTestId("run-started-by")).toHaveCount(0);
  }
});
