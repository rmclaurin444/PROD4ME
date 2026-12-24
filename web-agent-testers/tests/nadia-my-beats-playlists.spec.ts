// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-my-beats-playlists
// Trace hash: sha256:a1100dbaa5563323c69670ef9d9176619bc0fecd894d1dedf85627014f3713a3
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_NADIA_EMAIL=... WAT_PROFILE_NADIA_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Dialog, type Page } from "@playwright/test";

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

/** A value given at replay time, never stored in the test. */
function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
}

/** A bug written as a test: reported while it is there, without stopping the path; reported again once fixed. */
async function knownBug(id: string, check: () => Promise<void>): Promise<void> {
  try {
    await check();
  } catch {
    test.info().annotations.push({ type: "known bug", description: `${id} is still there` });
    return;
  }
  test.info().annotations.push({ type: "bug fixed", description: `${id} now holds: record it as held in the trace` });
}

/** The answers the tester gave to the dialogs still to come, in order, and what the last dialog said. */
type Dialogs = { answers: ((dialog: Dialog) => Promise<void>)[]; last?: string };
const dialogs = new WeakMap<Page, Dialogs>();

/** Answers the next dialog the page opens (alert, confirm, prompt) as the tester did, after the ones planned before it. */
function answerNextDialog(page: Page, answer: (dialog: Dialog) => Promise<void>): void {
  const planned: Dialogs = dialogs.get(page) ?? { answers: [] };
  dialogs.set(page, planned);
  planned.answers.push(answer);
  if (planned.answers.length > 1) return; // the dialog before it hands over
  const next = (dialog: Dialog): void => {
    planned.last = dialog.message().replace(/[\u200b\u00ad]/g, "").trim().replace(/\s+/g, " ");
    const given = planned.answers.shift() as (dialog: Dialog) => Promise<void>;
    if (planned.answers.length) page.once("dialog", next);
    given(dialog).catch(() => {});
  };
  page.once("dialog", next);
}

/** What the last dialog the page opened said, with spaces and line breaks as single spaces. */
function lastDialog(page: Page): string | undefined {
  return dialogs.get(page)?.last;
}

test("nadia: Understand what the site offers and its price, then do the main action end to end.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: sign in as producer", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_NADIA_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_NADIA_PASSWORD"));
  });
  await test.step("s5: sign in", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Open PROD4ME", { exact: true })).toBeVisible(); // s5-visible-1
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: open dashboard to manage beats", async () => {
    await page.getByRole("button", { name: "Dashboard 9+", exact: true }).click();
  });
  await test.step("s8", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s9", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s10", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s11", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s12: edit low price beat pricing", async () => {
    await page.getByRole("button", { name: "Set pricing for nadia Low Price Beat", exact: true }).click();
  });
  await test.step("s13", async () => {
    await page.getByRole("textbox", { name: "Non-exclusive price Paid beats start at $5.00. You'll earn $2.64 after the 12% PROD4ME fee.", exact: true }).fill("5");
  });
  await test.step("s14", async () => {
    await page.getByRole("textbox", { name: "Exclusive license price (optional — sells once) Blank means not offered.", exact: true }).fill("5");
  });
  await test.step("s15", async () => {
    await page.getByRole("button", { name: "Close", exact: true }).click();
  });
  await test.step("s16: see sold exclusive pricing", async () => {
    await page.getByRole("button", { name: "Set pricing for nadia Sold Exclusive Beat", exact: true }).click();
  });
  await test.step("s17", async () => {
    await page.getByRole("button", { name: "Close", exact: true }).click();
  });
  await test.step("s18", async () => {
    answerNextDialog(page, (dialog) => dialog.accept());
  });
  await test.step("s19: try deleting sold exclusive beat", async () => {
    await page.getByRole("button", { name: "Delete nadia Sold Exclusive Beat", exact: true }).click();
    // Known bug s19-visible-1: this check was false when the path was recorded.
    await knownBug("s19-visible-1", async () => {
      await expect(page.getByText("nadia Sold Exclusive Beat", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
  await test.step("s20: edit playlist", async () => {
    await page.getByRole("button", { name: "Edit playlist nadia owner Test Pack", exact: true }).click();
  });
  await test.step("s21: reorder playlist", async () => {
    await page.getByRole("button", { name: "Move nadia owner Beat 2 up", exact: true }).click();
  });
  await test.step("s22: move back", async () => {
    await page.getByRole("button", { name: "Move nadia owner Beat 2 down", exact: true }).click();
  });
  await test.step("s23", async () => {
    await page.getByRole("textbox", { name: "Title", exact: true }).fill("nadia owner Test Pack 2");
  });
  await test.step("s24: rename playlist", async () => {
    await page.getByRole("button", { name: "Rename", exact: true }).click();
  });
  await test.step("s25", async () => {
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByText("nadia owner Test Pack 2", { exact: true })).toBeVisible(); // s25-visible-1
  });
});
