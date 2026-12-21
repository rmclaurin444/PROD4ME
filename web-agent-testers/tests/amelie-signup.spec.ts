// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: amelie-signup
// Trace hash: sha256:b1731b27fa3e76cb312734f97ec5aa2684e070d84e84ed2f4b771de5ae35c1aa
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

test.use({
  ...devices["Pixel 7"],
  locale: "fr-FR",
  colorScheme: "dark",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

test("amelie: Understand the main offer and compare the options before deciding.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: I want to create an artist account", async () => {
    await page.goto("/signup");
    await page.waitForTimeout(500);
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Amelie Unverified");
  });
  await test.step("s4", async () => {
    await page.getByText("Username", { exact: true }).fill("foryou_amelie_unv");
  });
  await test.step("s5", async () => {
    await page.getByText("Email", { exact: true }).fill("for-you-unverified-amelie@example.com");
  });
  await test.step("s6", async () => {
    await page.getByRole("textbox", { name: "Email", exact: true }).fill("Sup3rSecret!pass");
  });
  await test.step("s7: correct email field", async () => {
    await page.getByRole("textbox", { name: "Email", exact: true }).fill("for-you-unverified-amelie@example.com");
  });
  await test.step("s8: choose a password for the new account", async () => {
    await page.getByLabel("Password", { exact: true }).fill("Sup3rSecret!pass");
  });
  await test.step("s9", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s10", async () => {
    await page.getByLabel("Confirm password", { exact: true }).fill("Sup3rSecret!pass");
  });
  await test.step("s11: continue to next signup step", async () => {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  });
  await test.step("s12: I am an artist", async () => {
    await page.getByRole("button", { name: "Artist Discover beats, save favorites, link your music.", exact: true }).click();
  });
  await test.step("s13: continue with Artist role", async () => {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  });
  await test.step("s14: I like trap beats", async () => {
    await page.getByRole("textbox", { name: "Add a tag", exact: true }).fill("trap");
  });
  await test.step("s15", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s16: create my artist account with trap genre", async () => {
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(page).toHaveURL(/^[^:]+:\/\/[^/]+\/verify-pending(#.*)?$/); // s16-url-1
    await expect(page.getByText("Verify your email", { exact: true }).nth(0)).toBeVisible(); // s16-visible-2
    await expect(page.getByText("Continue browsing without verifying", { exact: true })).toBeVisible(); // s16-visible-3
  });
});
