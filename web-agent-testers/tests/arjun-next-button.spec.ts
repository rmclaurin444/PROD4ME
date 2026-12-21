// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-next-button
// Trace hash: sha256:71e8ab10d8739dd7d579798c262dbab8089df3362f8337bbb2dc8e684186c011
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

test.use({
  ...devices["Galaxy S24"],
  locale: "en-IN",
  contrast: "more",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

test("arjun: Reach the main action of the site as fast as possible and report what slows him down.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s3", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
});
