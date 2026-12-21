// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: paul-guest-keyboard-header-filter
// Trace hash: sha256:31c92879ce5b4379a09be2db335fb5a069b1449dee14665459c92ca3c4d89868
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

test.use({
  ...devices["Desktop Safari"],
  locale: "en-US",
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

test("paul: Reach and finish the main action with the keyboard alone, noting where focus gets lost.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: Find the header links with the keyboard", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s3", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s4", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s5", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s6: Next header link after Feedback should be Log in", async () => {
    await page.keyboard.press("Tab");
    // Known bug s6-focused-1: this check was false when the path was recorded.
    await knownBug("s6-focused-1", async () => {
      await expect(page.getByRole("link", { name: "Log in", exact: true })).toBeFocused({ timeout: 2000 });
    });
  });
  await test.step("s7", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s8", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s9", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s10", async () => {
    await page.keyboard.press("Tab");
    // Known bug s10-focused-1: this check was false when the path was recorded.
    await knownBug("s10-focused-1", async () => {
      await expect(page.getByRole("link", { name: /from \$|FREE/ })).toBeFocused({ timeout: 2000 });
    });
  });
  await test.step("s11", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s12: Filter the feed by the drill tag from the keyboard", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s13: Look for the way to remove the filter with the keyboard", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s14", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s15: Clear the drill filter with the keyboard", async () => {
    await page.keyboard.press("Enter");
    await expect(page.locator("h1").first()).toBeVisible();
  });
});
