// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-browse-and-buy
// Trace hash: sha256:19d00d2957d60f2d27812f98fc891cbad1064ce195788b25415ecbc8b5e89bc2
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

test("nadia: guest browses first beat and is asked to log in to buy.", async ({ page }) => {
  await test.step("Open explore", async () => {
    await page.goto("/explore");
    await page.locator('h1 a[href^="/beats/"]').first().waitFor({ timeout: 10000 });
  });
  await test.step("Open the first beat", async () => {
    await page.locator('h1 a[href^="/beats/"]').first().click();
    await page.waitForURL(/\/beats\/[a-z0-9]+/, { timeout: 10000 });
    await expect(page.getByRole("link", { name: "Log in to buy or make an offer", exact: true })).toBeVisible();
  });
  await test.step("Guest buy CTA leads to login", async () => {
    await page.getByRole("link", { name: "Log in to buy or make an offer", exact: true }).click();
    await expect(page).toHaveURL(/\/login\?callbackUrl=/);
  });
});
