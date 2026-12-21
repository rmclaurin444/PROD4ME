// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: paul-guest-keyboard-browse
// Trace hash: sha256:e62fae0618728d99d817897529912090fcf42ecc65cd28baa2347b9a5635d60e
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
    await page.locator("h1").first().waitFor({ timeout: 10000 });
  });
  await test.step("s2: Move through the page with the keyboard to a tag pill", async () => {
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press("Tab");
      const isTag = await page.evaluate(() => /^#/.test((document.activeElement?.textContent ?? "").trim()));
      if (isTag) break;
    }
    await expect(page.locator("button:focus")).toContainText("#");
  });
  await test.step("s3: Filter with the keyboard", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Back to all beats", exact: true })).toBeVisible();
    await page.waitForTimeout(800);
  });
  await test.step("s4: Filter remains active with the keyboard", async () => {
    await expect(page.getByRole("button", { name: "Back to all beats", exact: true })).toBeVisible();
  });
});
