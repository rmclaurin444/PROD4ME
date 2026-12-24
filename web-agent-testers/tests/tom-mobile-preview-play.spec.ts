// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: tom-mobile-preview-play
// Trace hash: sha256:b196811adbc57469e410d944573d8be423a68441f78365025b167fb10767940f
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["iPhone SE"],
  locale: "en-GB",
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

test("tom: Find out what the site offers and how to get in touch, in under two minutes.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: turn sound on to preview the first beat", async () => {
    await page.getByRole("button").nth(4).click();
    // Known bug s2-visible-1: this check was false when the path was recorded.
    await knownBug("s2-visible-1", async () => {
      await expect(page.getByText("Mute beat", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
  await test.step("s3: tap again to actually turn sound on", async () => {
    await page.getByRole("button", { name: "Unmute beat", exact: true }).nth(0).click();
    await expect(page.getByRole("button", { name: "Mute beat", exact: true })).toBeVisible(); // s3-visible-1
    await expect(page.getByText("Preview unavailable", { exact: true }).filter({ visible: true })).toHaveCount(0); // s3-notVisible-2
    // Known bug s3-notVisible-3: this check was false when the path was recorded.
    await knownBug("s3-notVisible-3", async () => {
      await expect(page.getByText("Preview processing", { exact: true }).filter({ visible: true })).toHaveCount(0, { timeout: 2000 });
    });
  });
});
