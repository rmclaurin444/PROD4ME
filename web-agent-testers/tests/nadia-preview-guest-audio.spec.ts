// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-preview-guest-audio
// Trace hash: sha256:caef1754ac6e0da02d9eebfbf57303aca3b288e4d796287d648bde57ff989a7a
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

test("nadia: Understand what the site offers and its price, then do the main action end to end.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: I want to hear the beat while browsing as a guest", async () => {
    await page.getByRole("button", { name: "Unmute beat", exact: true }).nth(0).click();
    await expect(page.getByText("Preview unavailable", { exact: true }).filter({ visible: true })).toHaveCount(0); // s2-notVisible-1
    await expect(page.getByRole("button", { name: "Mute beat", exact: true })).toBeVisible(); // s2-visible-2
    await expect(page.getByText("Preview unavailable", { exact: true }).filter({ visible: true })).toHaveCount(0); // s2-notVisible-3
  });
});
