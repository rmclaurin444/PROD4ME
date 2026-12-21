// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-beat-links
// Trace hash: sha256:3abf0ae1558e88b6832dc64362a204777ed5ec001dd6e173e8efb1f7724b3517
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

test.use({
  ...devices["Desktop Firefox"],
  locale: "es-ES",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

test("ines: beat links and license links navigate and back works in Firefox.", async ({ page }) => {
  await test.step("Open explore", async () => {
    await page.goto("/");
    await page.locator('h1 a[href^="/beats/"]').first().waitFor({ timeout: 10000 });
  });
  await test.step("Open license options link", async () => {
    await page.getByRole("link", { name: "View license options and terms →", exact: true }).click();
    await page.waitForURL(/\/beats\/[a-z0-9]+/, { timeout: 10000 });
    await expect(page.getByText(/license options/i).first()).toBeVisible();
  });
  await test.step("Back to explore", async () => {
    await page.goto("/");
    await page.locator('h1 a[href^="/beats/"]').first().waitFor({ timeout: 10000 });
  });
  await test.step("Open a beat title link", async () => {
    await page.locator('h1 a[href^="/beats/"]').first().click();
    await page.waitForURL(/\/beats\/[a-z0-9]+/, { timeout: 10000 });
    await page.goBack();
    await expect(page).toHaveURL(/\/explore$|\/$/);
  });
});
