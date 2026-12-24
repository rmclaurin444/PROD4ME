// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-wrong-code-rate-limit
// Trace hash: sha256:5f59d214be7c82f82014f4ca1bc6ec35c9cb0b0940620060cb1dfa3725c3a7f1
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
  await test.step("s15: open settings to change phone and test wrong codes", async () => {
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
  await test.step("s21: change to alternate test number and get a code", async () => {
    await page.getByRole("button", { name: "Change phone number", exact: true }).click();
  });
  await test.step("s22: try wrong code 1", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("000001");
  });
  await test.step("s23", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
  });
  await test.step("s24", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s25", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s26", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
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
  await test.step("s32: re-enter number to get a new code", async () => {
    await page.getByRole("button", { name: "Change phone number", exact: true }).click();
  });
  await test.step("s33: wrong code attempt 2", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("000002");
  });
  await test.step("s34: wrong code attempt 2", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
  });
  await test.step("s35", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s36", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s37", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s38: request code for wrong attempt 3", async () => {
    await page.getByRole("button", { name: "System mode", exact: true }).click();
  });
  await test.step("s39", async () => {
    await page.getByRole("button", { name: "System mode", exact: true }).click();
  });
  await test.step("s40", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s41", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s42", async () => {
    await page.getByPlaceholder("Current password", { exact: true }).nth(2).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s43: request code for wrong attempt 3", async () => {
    await page.getByRole("button", { name: "Change phone number", exact: true }).click();
  });
  await test.step("s44: wrong code attempt 3", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("000003");
  });
  await test.step("s45", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
  });
  await test.step("s46", async () => {
    await page.getByPlaceholder("Current password", { exact: true }).nth(2).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s47: request code for wrong attempt 4", async () => {
    await page.getByRole("button", { name: "Change phone number", exact: true }).click();
  });
  await test.step("s48: wrong code attempt 4", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("000004");
  });
  await test.step("s49", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
  });
  await test.step("s50", async () => {
    await page.getByPlaceholder("Current password", { exact: true }).nth(2).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s51: request code for wrong attempt 5", async () => {
    await page.getByRole("button", { name: "Change phone number", exact: true }).click();
  });
  await test.step("s52: wrong code attempt 5", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("000005");
  });
  await test.step("s53", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
  });
  await test.step("s54", async () => {
    await page.getByPlaceholder("Current password", { exact: true }).nth(2).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s55: request code for wrong attempt 6", async () => {
    await page.getByRole("button", { name: "Change phone number", exact: true }).click();
  });
  await test.step("s56: wrong code attempt 6", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("000006");
  });
  await test.step("s57", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
  });
  await test.step("s58", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s59", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s60", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s61", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s62", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s63", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s64", async () => {
    await page.getByPlaceholder("Current password", { exact: true }).nth(2).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s65: request a new code after too many attempts", async () => {
    await page.getByRole("button", { name: "Change phone number", exact: true }).click();
  });
  await test.step("s66: enter the fresh correct code to see if lockout blocks it", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("677345");
  });
  await test.step("s67", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
  });
  await test.step("s68", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s69", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s70", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
    await expect(page.getByText("Too many attempts — request a new code.", { exact: true })).toBeVisible(); // s70-visible-1
    // Known bug s70-visible-2: this check was false when the path was recorded.
    await knownBug("s70-visible-2", async () => {
      await expect(page.getByText("Phone verified.", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
});
