// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-phone-remove
// Trace hash: sha256:dd657d162ecdcef667534a438824a7befe0edc433107fd275e2af1bafa94ef75
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_NADIA_EMAIL=... WAT_PROFILE_NADIA_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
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
    await page.goto("/");
  });
  await test.step("s2: sign in to manage my phone settings", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_NADIA_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_NADIA_PASSWORD"));
  });
  await test.step("s5: log in", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s6: open my account menu", async () => {
    await page.getByRole("link", { name: "Open PROD4ME", exact: true }).click();
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible(); // s6-visible-1
  });
  await test.step("s7: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s8: open settings to remove my phone", async () => {
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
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
  await test.step("s12", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s13", async () => {
    await page.getByPlaceholder("Remove password", { exact: true }).fill(param("WAT_PROFILE_NADIA_PASSWORD"));
  });
  await test.step("s14: remove my phone number", async () => {
    await page.getByRole("button", { name: "Remove", exact: true }).click();
  });
  await test.step("s15", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
    await expect(page.getByText("Phone removed.", { exact: true })).toBeVisible(); // s15-visible-1
    await expect(page.getByText("No phone added", { exact: true }).nth(1)).toBeVisible(); // s15-visible-2
    await expect(page.getByText("+12025550101", { exact: true }).filter({ visible: true })).toHaveCount(0); // s15-notVisible-3
  });
});
