// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-browse-and-buy
// Trace hash: sha256:19d00d2957d60f2d27812f98fc891cbad1064ce195788b25415ecbc8b5e89bc2
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

test("nadia: Understand what the site offers and its price, then do the main action end to end.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/explore");
  });
  await test.step("s2: open the beat", async () => {
    await page.getByRole("heading", { name: "Rec Beat G5K4", exact: true }).click();
  });
  await test.step("s3: see price / buy", async () => {
    await page.getByText("from $19", { exact: true }).click();
  });
  await test.step("s4", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s5: no buy option, try sign up", async () => {
    await page.getByText("from $19", { exact: true }).click();
  });
  await test.step("s6: open producer to find a buy option", async () => {
    await page.getByRole("button", { name: "RE rec_producer_1 beat · 0 streams", exact: true }).click();
  });
});
