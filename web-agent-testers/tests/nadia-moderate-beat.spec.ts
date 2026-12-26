// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-moderate-beat
// Trace hash: sha256:95e7521f8cfdbc23303bdcec814de0379977d7d87db3f1fdefcde36530bb295b
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PRODUCER_EMAIL=... WAT_PRODUCER_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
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
  await test.step("s2: Sign in to the admin console", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PRODUCER_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PRODUCER_PASSWORD"));
  });
  await test.step("s5: Sign in with admin producer account", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible(); // s5-visible-1
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: Open admin console to moderate content", async () => {
    await page.goto("/admin");
  });
  await test.step("s8: Find a producer with beats to moderate", async () => {
    await page.getByRole("textbox", { name: "Search users, beats, payments, and feedback", exact: true }).fill("rec_producer_1");
  });
  await test.step("s9: Run global search", async () => {
    await page.getByRole("button", { name: "Search", exact: true }).click();
  });
  await test.step("s10: Open User 360 for producer account", async () => {
    await page.getByRole("button").nth(5).click();
  });
  await test.step("s11: See producer's beats and comments", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s12: See beats section in User 360", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s13: Reach internal reason field", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s14: Provide required reason for moderation", async () => {
    await page.getByRole("textbox", { name: "Internal reason / note (audit only)", exact: true }).fill("Moderation test: hide beat via admin console");
  });
  await test.step("s15: Return to beats list", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s16: Return to beats list", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s17: Remove a beat with reason supplied", async () => {
    await page.getByRole("button", { name: "Remove", exact: true }).nth(2).click();
    await expect(page.getByRole("button", { name: "Restore", exact: true })).toBeVisible(); // s17-visible-1
  });
  await test.step("s18: Restore the removed beat", async () => {
    await page.getByRole("button", { name: "Restore", exact: true }).click();
    await expect(page.getByRole("button", { name: "Remove", exact: true }).nth(2)).toBeVisible(); // s18-visible-1
    await expect(page.getByText("Rec Beat G5K0", { exact: true })).toBeVisible(); // s18-visible-2
  });
});
