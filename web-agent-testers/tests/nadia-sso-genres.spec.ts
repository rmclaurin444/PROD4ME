// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-sso-genres
// Trace hash: sha256:44d806e692ac16cffff0b9c6c15bf4297c44888dcbff37a7840cd52fbf56b48b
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
  await test.step("s6: Open settings to edit my genres", async () => {
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
  });
  await test.step("s7", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s8", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s9", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s10: Add jazz to my genres", async () => {
    await page.getByRole("button", { name: "jazz", exact: true }).click();
  });
  await test.step("s11: Remove lofi from my genres", async () => {
    await page.getByRole("button", { name: "Remove tag lofi", exact: true }).click();
  });
  await test.step("s12: Save my genre changes", async () => {
    await page.getByRole("button", { name: "Save genres", exact: true }).click();
    await expect(page.getByText("Genres saved.", { exact: true })).toBeVisible(); // s12-visible-1
    await expect(page.getByText("Remove tag lofi", { exact: true }).filter({ visible: true })).toHaveCount(0); // s12-notVisible-2
    await expect(page.getByText("#jazz", { exact: true })).toBeVisible(); // s12-visible-3
  });
});
