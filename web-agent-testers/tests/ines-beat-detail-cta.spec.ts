// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-beat-detail-cta
// Trace hash: sha256:aa2086cec2f0767c0674a5a12f2a9d9e4a846e70eaac2da70504f069575ef9d4
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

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
    await page.getByRole("link", { name: "Log in to buy or make an offer", exact: true }).click();
    await expect(page).toHaveURL(/^[^:]+:\/\/[^/]+\/login\?callbackUrl=%2Fbeats%2F[a-z0-9]+(#.*)?$/); // s3-url-1
  });
});
