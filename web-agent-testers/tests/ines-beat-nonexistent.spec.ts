// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-beat-nonexistent
// Trace hash: sha256:5044519efff37bd02ff04d4c463bc5f9592f9fdab380e46a07f922d9b56039bd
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
    await page.goto("/beats/nonsense");
    await expect(page).toHaveTitle("Beat not found · PROD4ME"); // s2-title-1
  });
  await test.step("s3", async () => {
    await page.getByRole("link", { name: "Back to PROD4ME", exact: true }).click();
  });
});
