// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-code-screen-recovery
// Trace hash: sha256:0b2806625663a2b8dde8a6e4980d980d3d5231366b29ae4f69bf104551ce557b
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_ARJUN_EMAIL=... WAT_PROFILE_ARJUN_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Galaxy S24"],
  locale: "en-IN",
  contrast: "more",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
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

test("arjun: Reach the main action of the site as fast as possible and report what slows him down.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: log in to check phone settings", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_ARJUN_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s5: sign in", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s6: go to phone settings", async () => {
    await page.goto("/settings");
  });
  await test.step("s7", async () => {
    await page.getByRole("link", { name: "Back to PROD4ME", exact: true }).click();
  });
  await test.step("s8: open settings", async () => {
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
  });
  await test.step("s9", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s10", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s11", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s12", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s13", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible(); // s13-visible-1
  });
  await test.step("s14: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s15: open settings to check code screen recovery options", async () => {
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
  });
  await test.step("s16", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s17", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s18", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s19", async () => {
    await page.getByRole("textbox", { name: "Phone number", exact: true }).fill("+12025550113");
  });
  await test.step("s20", async () => {
    await page.getByPlaceholder("Current password", { exact: true }).nth(2).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s21: request code to inspect recovery options", async () => {
    await page.getByRole("button", { name: "Change phone number", exact: true }).click();
  });
  await test.step("s22", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s23", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s24", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s25: close settings to test re-opening the code screen", async () => {
    await page.getByRole("button", { name: "Close settings", exact: true }).click();
  });
  await test.step("s26: reopen settings to see if the code step is still there", async () => {
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
  });
  await test.step("s27", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s28", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s29", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s30", async () => {
    await page.getByRole("textbox", { name: "Phone number", exact: true }).fill("+12025550113");
  });
  await test.step("s31", async () => {
    await page.getByPlaceholder("Current password", { exact: true }).nth(2).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s32: request another code to check for resend or back controls", async () => {
    await page.getByRole("button", { name: "Change phone number", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Phone verification code", exact: true })).toBeVisible(); // s32-visible-1
    // Known bug s32-visible-2: this check was false when the path was recorded.
    await knownBug("s32-visible-2", async () => {
      await expect(page.getByText("Resend code", { exact: true })).toBeVisible({ timeout: 2000 });
    });
    // Known bug s32-visible-3: this check was false when the path was recorded.
    await knownBug("s32-visible-3", async () => {
      await expect(page.getByText("Back", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
});
