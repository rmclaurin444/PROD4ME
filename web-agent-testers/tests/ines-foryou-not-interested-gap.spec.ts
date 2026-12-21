// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-foryou-not-interested-gap
// Trace hash: sha256:340746678ff7037fa98c806082471b88000aa3605921dc929291e31d440eface
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_DRILL_EMAIL=... WAT_DRILL_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

test.use({
  ...devices["Desktop Firefox"],
  locale: "es-ES",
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

test("ines: Do the main action end to end, and report anything that looks broken or does not respond in Firefox.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.goto("/login");
    await page.waitForTimeout(500);
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_DRILL_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByText("Password", { exact: true }).fill(param("WAT_DRILL_PASSWORD"));
  });
  await test.step("s5", async () => {
    await page.getByLabel("Password", { exact: true }).click();
  });
  await test.step("s6", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.waitForTimeout(900);
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible(); // s6-visible-1
  });
  await test.step("s7: Open the site, signed in", async () => {
    await page.goto("/");
    await expect(page.getByText("For You", { exact: true })).toBeVisible(); // s7-visible-1
    // Known bug s7-visible-2: this check was false when the path was recorded.
    await knownBug("s7-visible-2", async () => {
      await expect(page.getByText("Not interested", { exact: true })).toBeVisible({ timeout: 2000 });
    });
    // Known bug s7-visible-3: this check was false when the path was recorded.
    await knownBug("s7-visible-3", async () => {
      await expect(page.getByText("Beat menu", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
  await test.step("s8: check the next beat for a not interested option", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
    // Known bug s8-visible-1: this check was false when the path was recorded.
    await knownBug("s8-visible-1", async () => {
      await expect(page.getByText("Not interested", { exact: true })).toBeVisible({ timeout: 2000 });
    });
    await expect(page.getByText("For You", { exact: true })).toBeVisible(); // s8-visible-2
  });
});
