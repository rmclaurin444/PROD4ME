// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-sign-in
// Trace hash: sha256:8ffde8f83cab2287131652864f53d5a5049f27af847cab4985523790d345caae
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_TRAP_EMAIL=... WAT_TRAP_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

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

test("nadia: Understand what the site offers and its price, then do the main action end to end.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: I want to sign in to my artist account", async () => {
    await page.goto("/login");
    await page.waitForTimeout(500);
  });
  await test.step("s3: Enter my email", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_TRAP_EMAIL"));
  });
  await test.step("s4: Enter my password", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_TRAP_PASSWORD"));
  });
  await test.step("s5: Log in", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.waitForTimeout(900);
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible(); // s5-visible-1
  });
});
