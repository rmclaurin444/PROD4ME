// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-dashboard-pricing-delete
// Trace hash: sha256:da4906f3a1b2503f63fffb82ec2bf9d1a19572b97fb23fd64f15faf50be02b81
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_ARJUN_EMAIL=... WAT_PROFILE_ARJUN_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Dialog, type Page } from "@playwright/test";

test.use({
  ...devices["Galaxy S24"],
  locale: "en-IN",
  contrast: "more",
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

test("arjun: Reach the main action of the site as fast as possible and report what slows him down.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/login");
  });
  await test.step("s2: my email", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_ARJUN_EMAIL"));
  });
  await test.step("s3: my password", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s4: log in", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Dashboard", { exact: true })).toBeVisible(); // s4-visible-1
  });
  await test.step("s5: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s6: check my dashboard first", async () => {
    await page.getByRole("button", { name: "9+ Dashboard", exact: true }).click();
  });
  await test.step("s7", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s8", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s9: see what already sold", async () => {
    await page.getByRole("button", { name: "Completed", exact: true }).click();
  });
  await test.step("s10", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s11", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s12: set a proper price on my low price beat", async () => {
    await page.getByRole("button", { name: "Set pricing for arjun owner Beat 3", exact: true }).click();
  });
  await test.step("s13: price it cheap", async () => {
    await page.getByRole("textbox", { name: "Non-exclusive price Free beats carry no PROD4ME fee.", exact: true }).fill("3");
  });
  await test.step("s14", async () => {
    await page.getByRole("textbox", { name: "Non-exclusive price Paid beats start at $5.00. You'll earn $2.64 after the 12% PROD4ME fee.", exact: true }).fill("25");
  });
  await test.step("s15", async () => {
    await page.getByRole("textbox", { name: "Exclusive license price (optional — sells once) Blank means not offered.", exact: true }).fill("100");
  });
  await test.step("s16: save the new prices", async () => {
    await page.getByRole("button", { name: "Save pricing", exact: true }).click();
  });
  await test.step("s17", async () => {
    await page.getByRole("button", { name: "Close", exact: true }).click();
  });
  await test.step("s18: yes delete it", async () => {
    answerNextDialog(page, (dialog) => dialog.accept());
  });
  await test.step("s19: get rid of the sold beat", async () => {
    await page.getByRole("button", { name: "Delete arjun Sold Exclusive Beat", exact: true }).click();
  });
  await test.step("s20", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
    // Known bug s20-visible-1: this check was false when the path was recorded.
    await knownBug("s20-visible-1", async () => {
      await expect(page.getByText("arjun Sold Exclusive Beat", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
  await test.step("s21", async () => {
    await page.goto("/");
  });
  await test.step("s22", async () => {
    await page.getByRole("button", { name: "9+ Dashboard", exact: true }).click();
  });
  await test.step("s23", async () => {
    await page.goto("/?x=1");
  });
  await test.step("s24", async () => {
    await page.getByRole("button", { name: "9+ Dashboard", exact: true }).click();
  });
  await test.step("s25", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s26", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s27", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s28", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s29", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
});
