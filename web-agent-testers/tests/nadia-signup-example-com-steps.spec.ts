// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-signup-example-com-steps
// Trace hash: sha256:79e76a43893d529998eebfa9d6c17428196a12d3a65c99012c55bacd678a9b2c
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

test("nadia: Understand what the site offers and its price, then do the main action end to end.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.getByRole("button", { name: /^Color mode/ }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("link", { name: "Sign up", exact: true }).click();
  });
  await test.step("s4", async () => {
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Nadia Test");
  });
  await test.step("s5", async () => {
    await page.getByRole("textbox", { name: "Username", exact: true }).fill("nadia_test44");
  });
  await test.step("s6", async () => {
    await page.getByText("Email", { exact: true }).fill("nadia.test44@example.com");
  });
  await test.step("s7", async () => {
    await page.getByText("Password", { exact: true }).fill("Sup3rSecret!pass");
  });
  await test.step("s8", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s9", async () => {
    await page.getByLabel("Confirm password", { exact: true }).fill("Sup3rSecret!pass");
  });
  await test.step("s10", async () => {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByText("Choose your role", { exact: true })).toBeVisible(); // s10-visible-1
  });
  await test.step("s11", async () => {
    await page.getByRole("button", { name: "Artist Discover beats, save favorites, link your music.", exact: true }).click();
  });
  await test.step("s12", async () => {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByText("What genres are you into?", { exact: true })).toBeVisible(); // s12-visible-1
  });
});
