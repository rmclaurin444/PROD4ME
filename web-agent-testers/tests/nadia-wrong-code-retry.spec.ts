// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-wrong-code-retry
// Trace hash: sha256:0a31cb772399b7d28320284b33290d9a76c870c1801aa127f31f02f0e8670134
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_NADIA_EMAIL=... WAT_PROFILE_NADIA_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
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

test("nadia: Understand what the site offers and its price, then do the main action end to end.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: Sign in so I can test phone verification in Settings", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_NADIA_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_NADIA_PASSWORD"));
  });
  await test.step("s5", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s6: Open my account menu to reach Settings", async () => {
    await page.getByRole("link", { name: "Open PROD4ME", exact: true }).click();
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible(); // s6-visible-1
  });
  await test.step("s7: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s8: Open settings for the phone verification error path", async () => {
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
  await test.step("s12: Enter the alternate reserved test phone number", async () => {
    await page.getByRole("textbox", { name: "Phone number", exact: true }).fill("+12025550111");
  });
  await test.step("s13: Confirm my password to change number", async () => {
    await page.getByPlaceholder("Current password", { exact: true }).nth(2).fill(param("WAT_PROFILE_NADIA_PASSWORD"));
  });
  await test.step("s14: Request a code for the new phone number", async () => {
    await page.getByRole("button", { name: "Change phone number", exact: true }).click();
  });
  await test.step("s15: Deliberately enter the wrong 6-digit code", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("000000");
  });
  await test.step("s16: Submit the wrong code to see the error and retry behaviour", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
  });
  await test.step("s17", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s18", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s19", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s20", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s21", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s22", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    // Known bug s22-visible-1: this check was false when the path was recorded.
    await knownBug("s22-visible-1", async () => {
      await expect(page.getByText("Verify phone", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
  await test.step("s23: Confirm password to request a fresh code after the error", async () => {
    await page.getByPlaceholder("Current password", { exact: true }).nth(2).fill(param("WAT_PROFILE_NADIA_PASSWORD"));
  });
  await test.step("s24: Request a fresh code because no retry code field is shown", async () => {
    await page.getByRole("button", { name: "Change phone number", exact: true }).click();
  });
  await test.step("s25: Enter the fresh dev code after re-requesting it", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("851294");
  });
  await test.step("s26: Verify with the fresh code", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
  });
  await test.step("s27", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s28", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s29", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
    await expect(page.getByText("+12025550111", { exact: true })).toBeVisible(); // s29-visible-1
    await expect(page.getByText("Phone verified.", { exact: true })).toBeVisible(); // s29-visible-2
  });
});
