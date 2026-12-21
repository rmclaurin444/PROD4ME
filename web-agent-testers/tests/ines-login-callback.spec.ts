// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-login-callback
// Trace hash: sha256:d388c0ae56c7ee037e2da54fd4a1e109a50008160f474db5059cae84c41ac89d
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
    await page.getByRole("link", { name: "PROD4ME Explore home", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s4", async () => {
    await page.goBack();
  });
});
