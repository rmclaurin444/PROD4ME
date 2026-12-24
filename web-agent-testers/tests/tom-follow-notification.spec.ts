// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: tom-follow-notification
// Trace hash: sha256:0403003f11074dfb163f5f17abe30ee2ba6a9d0266239a1d50cdc30c3e94f400
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_TOM_EMAIL=... WAT_PROFILE_TOM_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["iPhone SE"],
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

test("tom: Find out what the site offers and how to get in touch, in under two minutes.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: logging into test artist account", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3: open login page", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s4", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_TOM_EMAIL"));
  });
  await test.step("s5", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_TOM_PASSWORD"));
  });
  await test.step("s6: submit login", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s7: find login button under the fold", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s8: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s9: open inbox", async () => {
    await page.getByRole("button", { name: "1 Inbox", exact: true }).click();
  });
  await test.step("s10: open follow notification", async () => {
    await page.getByRole("button", { name: "Aria Stone and 2 others started following you. 2h", exact: true }).click();
    // Known bug s10-visible-1: this check was false when the path was recorded.
    await knownBug("s10-visible-1", async () => {
      await expect(page.getByText("Aria Stone", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
});
