// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-old-code-after-readd
// Trace hash: sha256:9e90818def09096840cb90167c0dbcf7a230a166365eac10ccd8765c6e105279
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
  await test.step("s8: Open Settings to test removing and re-adding my phone", async () => {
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
  await test.step("s12: Confirm password to remove the verified phone", async () => {
    await page.getByPlaceholder("Current password to remove phone", { exact: true }).fill(param("WAT_PROFILE_NADIA_PASSWORD"));
  });
  await test.step("s13: Remove the verified phone number", async () => {
    await page.getByRole("button", { name: "Remove", exact: true }).click();
  });
  await test.step("s14: Re-add the same reserved test number after removing it", async () => {
    await page.getByRole("textbox", { name: "Phone number", exact: true }).fill("+12025550111");
  });
  await test.step("s15: Confirm password to re-add the number", async () => {
    await page.getByPlaceholder("Current password", { exact: true }).nth(2).fill(param("WAT_PROFILE_NADIA_PASSWORD"));
  });
  await test.step("s16: Request a new code for the re-added number", async () => {
    await page.getByRole("button", { name: "Add phone number", exact: true }).click();
  });
  await test.step("s17: Try the old code from before removing the phone to check it was invalidated", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("851294");
  });
  await test.step("s18: Submit the old code against the new verification request", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
  });
  await test.step("s19", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s20", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s21", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
    await expect(page.getByText("Incorrect code", { exact: true })).toBeVisible(); // s21-visible-1
    await expect(page.getByText("Unverified", { exact: true })).toBeVisible(); // s21-visible-2
  });
});
