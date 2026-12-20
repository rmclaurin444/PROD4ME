// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-beat-links
// Trace hash: sha256:3abf0ae1558e88b6832dc64362a204777ed5ec001dd6e173e8efb1f7724b3517
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Desktop Firefox"],
  locale: "es-ES",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

test("ines: Do the main action end to end, and report anything that looks broken or does not respond in Firefox.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.getByRole("link", { name: "View license options and terms →", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.goto("/");
  });
  await test.step("s4", async () => {
    await page.getByRole("link", { name: "from $19", exact: true }).click();
  });
  await test.step("s5", async () => {
    await page.goBack();
  });
  await test.step("s6", async () => {
    await page.getByRole("link", { name: "Rec Beat G5K4", exact: true }).click();
  });
});
