// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-sso-connected-accounts
// Trace hash: sha256:b1fee3743f1c28fd3754288a767ff8407d4e4cdcf91dcf59cc7d9aaffb301374
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_SSO_NADIA_EMAIL=... WAT_SSO_NADIA_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

/** A value given at replay time, never stored in the test. */
function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
}

test("nadia: Understand what the site offers and its price, then do the main action end to end.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/login");
  });
  await test.step("s2", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_SSO_NADIA_EMAIL"));
  });
  await test.step("s3", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_SSO_NADIA_PASSWORD"));
  });
  await test.step("s4", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible(); // s4-visible-1
  });
  await test.step("s5: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s6: Open settings to check connected accounts", async () => {
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
  });
  await test.step("s7: Disconnect Google to test the disconnect flow", async () => {
    await page.getByRole("button", { name: "Disconnect", exact: true }).click();
    await expect(page.getByText("Google account disconnected.", { exact: true })).toBeVisible(); // s7-visible-1
    await expect(page.getByText("Not connected — use Google to sign in to PROD4ME.", { exact: true })).toBeVisible(); // s7-visible-2
  });
  await test.step("s8: Connect Google account to check OAuth handoff", async () => {
    await page.getByRole("button", { name: "Connect", exact: true }).click();
  });
  await test.step("s9", async () => {
    await page.goBack();
  });
  await test.step("s10", async () => {
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
    await expect(page.getByText("Not connected — use Google to sign in to PROD4ME.", { exact: true })).toBeVisible(); // s10-visible-1
  });
});
