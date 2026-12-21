// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-feed-basics
// Trace hash: sha256:92ad24dc5a92971c8600a3b9e736768c6fbc58ee887cea667d5df0202907c331
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_TRAP_EMAIL=... WAT_TRAP_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

/** A value given at replay time, never stored in the test. */
function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
}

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

test("nadia: Understand what the site offers and its price, then do the main action end to end.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: I want to sign in to my artist account", async () => {
    await page.goto("/login");
    await page.waitForTimeout(500);
  });
  await test.step("s3: Enter my email", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_TRAP_EMAIL"));
  });
  await test.step("s4: Enter my password", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_TRAP_PASSWORD"));
  });
  await test.step("s5: Log in", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.waitForTimeout(900);
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible(); // s5-visible-1
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: Filter the feed by the #trap tag", async () => {
    await page.getByRole("button", { name: "#trap", exact: true }).click();
  });
  await test.step("s8: Check the next beat in the #trap filter", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s9: Check the next beat in the #trap filter", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s10: Check the next beat in the #trap filter", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s11: Check the next beat in the #trap filter", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
    await expect(page.getByRole("button", { name: "Back to all beats", exact: true })).toBeVisible(); // s11-visible-1
  });
  await test.step("s12: Go back to all beats", async () => {
    await page.getByRole("button", { name: "Back to all beats", exact: true }).click();
  });
  await test.step("s13: Refresh my For You feed", async () => {
    await page.getByRole("button", { name: "Refresh feed", exact: true }).click();
  });
  await test.step("s14: Check the second beat after refreshing", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s15: Open my Following tab", async () => {
    await page.getByRole("button", { name: "Following", exact: true }).click();
    // Known bug s15-notVisible-1: this check was false when the path was recorded.
    await knownBug("s15-notVisible-1", async () => {
      await expect(page.getByText("No new beats from people you follow yet", { exact: true }).filter({ visible: true })).toHaveCount(0, { timeout: 2000 });
    });
  });
  await test.step("s16: Go back to For You to follow another producer", async () => {
    await page.goto("/");
    await page.locator('button[aria-label^="Follow "]').first().waitFor({ timeout: 10000 });
  });
  await test.step("s17: Find another producer to follow", async () => {
    await page.waitForTimeout(100);
  });
  await test.step("s18: Follow dev_producer_19", async () => {
    await page.locator('button[aria-label^="Follow "]').first().click();
  });
  await test.step("s19: Check the Following tab after following another producer", async () => {
    await page.getByRole("button", { name: "Following", exact: true }).click();
  });
});
