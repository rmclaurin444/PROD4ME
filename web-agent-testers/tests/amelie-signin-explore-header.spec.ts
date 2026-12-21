// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: amelie-signin-explore-header
// Trace hash: sha256:4fa1c89ee94343411e608ab8819c256cf85fdcdd5cbfbd51aa46fa84d129b2f6
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

test.use({
  ...devices["Pixel 7"],
  locale: "fr-FR",
  colorScheme: "dark",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

/** A bug written as a test: reported while it is there, without stopping the path; reported again once fixed. */
async function knownBug(id: string, check: () => Promise<void>): Promise<void> {
  try {
    await check();
  } catch {
    test.info().annotations.push({ type: "known bug", description: `${id} is still there` });
    return;
  }
  test.info().annotations.push({ type: "bug fixed", description: `${id} now holds: record it as held in the trace` });
}

test("amelie: Understand the main offer and compare the options before deciding.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: log in to my unverified account from Explore", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill("for-you-unverified-amelie@example.com");
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill("Sup3rSecret!pass");
  });
  await test.step("s5: log in", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.waitForTimeout(900);
  });
  await test.step("s6: reload Explore after login to check header", async () => {
    await page.goto("/explore");
  });
  await test.step("s7: confirm I am still signed in by opening the artist feed", async () => {
    await page.goto("/");
  });
  await test.step("s8: check the Explore header while I am signed in", async () => {
    await page.goto("/explore");
    // Known bug s8-notVisible-1: this check was false when the path was recorded.
    await knownBug("s8-notVisible-1", async () => {
      await expect(page.getByText("Log in", { exact: true }).filter({ visible: true })).toHaveCount(0, { timeout: 2000 });
    });
  });
});
