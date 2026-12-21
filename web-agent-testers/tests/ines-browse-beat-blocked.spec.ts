// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-browse-beat-blocked
// Trace hash: sha256:5e01bf2eef3f2543196427edfe2b12bd73b9aa535481a1730227047e10647747
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

test.use({
  ...devices["Desktop Firefox"],
  locale: "es-ES",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

test("ines: guest opens a beat and sees the login CTA instead of buying.", async ({ page }) => {
  await test.step("Open explore", async () => {
    await page.goto("/explore");
    await page.locator('h1 a[href^="/beats/"]').first().waitFor({ timeout: 10000 });
  });
  await test.step("Open the first beat", async () => {
    await page.locator('h1 a[href^="/beats/"]').first().click();
    await page.waitForURL(/\/beats\/[a-z0-9]+/, { timeout: 10000 });
  });
  await test.step("Guest sees login CTA and no buy button", async () => {
    await expect(page.getByRole("link", { name: "Log in to buy or make an offer", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "BUY NOW", exact: true })).toHaveCount(0);
  });
});
