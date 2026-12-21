// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: tom-sign-in
// Trace hash: sha256:aeea57a7271b65e9d2accb14dbf06cc78334ab9cdcb0c24b243c3db272040af4
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_SKIP_EMAIL=... WAT_SKIP_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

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

test("tom: Find out what the site offers and how to get in touch, in under two minutes.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: I want to sign in to my artist account", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_SKIP_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByText("Password", { exact: true }).fill(param("WAT_SKIP_PASSWORD"));
  });
  await test.step("s5: Sign in as me", async () => {
    await page.getByLabel("Password", { exact: true }).click();
  });
  await test.step("s6: Sign in as me", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.waitForTimeout(900);
  });
  await test.step("s7", async () => {
    await page.goto("/login");
    await page.waitForTimeout(500);
  });
  await test.step("s8", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_SKIP_EMAIL"));
  });
  await test.step("s9", async () => {
    await page.getByText("Password", { exact: true }).fill(param("WAT_SKIP_PASSWORD"));
  });
  await test.step("s10", async () => {
    await page.getByLabel("Password", { exact: true }).click();
  });
  await test.step("s11: Sign in as me", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.waitForTimeout(900);
    await expect(page.getByText("Refresh feed", { exact: true })).toBeVisible(); // s11-visible-1
    await expect(page.getByText("For You", { exact: true })).toBeVisible(); // s11-visible-2
    await expect(page).toHaveURL(/^[^:]+:\/\/[^/]+\/(#.*)?$/); // s11-url-3
  });
});
