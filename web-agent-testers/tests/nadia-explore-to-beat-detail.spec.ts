// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-explore-to-beat-detail
// Trace hash: sha256:33b73d5a6186c94ec2ab9885f5fbc37b212965e7ed62b0d292a4bdc0291a0fd5
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

test("nadia: Understand what the site offers and its price, then do the main action end to end.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s3", async () => {
    await page.getByRole("link", { name: "View license options and terms →", exact: true }).click();
  });
  await test.step("s4", async () => {
    await page.getByRole("link", { name: "Log in to buy or make an offer", exact: true }).click();
    await expect(page.getByText("Test mode — no real money is charged. Purchases use Stripe test cards.", { exact: true })).toBeVisible(); // s4-visible-1
  });
});
