// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-inbox-notifications
// Trace hash: sha256:021b263d98bbd80c01bd7a394ffcff94e03dbb8cb2ed4aa69a63b15e2501708a
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_NADIA_EMAIL=... WAT_PROFILE_NADIA_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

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
  await test.step("s7: open dashboard", async () => {
    await page.getByRole("button", { name: "Dashboard 3", exact: true }).click();
  });
  await test.step("s8: open inbox notifications", async () => {
    await page.getByRole("button", { name: "Inbox 3", exact: true }).click();
  });
  await test.step("s9: open follow notification", async () => {
    await page.getByRole("button", { name: "Aria Stone and Benji Cole started following you. 1h", exact: true }).click();
    // Known bug s9-visible-1: this check was false when the path was recorded.
    await knownBug("s9-visible-1", async () => {
      await expect(page.getByText("Aria Stone", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
  await test.step("s10", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s11: back to inbox", async () => {
    await page.getByRole("button", { name: "Inbox 3", exact: true }).click();
  });
  await test.step("s12", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s13: open shared beat", async () => {
    await page.getByRole("button", { name: "Aria Stone shared nadia owner Beat 1. 1h", exact: true }).click();
    await expect(page.getByText("Licensed to 1 artist", { exact: true })).toBeVisible(); // s13-visible-1
  });
});
