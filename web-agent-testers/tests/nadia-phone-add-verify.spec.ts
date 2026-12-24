// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-phone-add-verify
// Trace hash: sha256:b2f9598919f84003bd93fa88a6fc0997311eaa99741aa1b9a37b2e1d1fadbfe3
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
  await test.step("s2: sign in to manage my phone settings", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_NADIA_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_NADIA_PASSWORD"));
  });
  await test.step("s5: log in", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s6: open my account menu", async () => {
    await page.getByRole("link", { name: "Open PROD4ME", exact: true }).click();
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible(); // s6-visible-1
  });
  await test.step("s7: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s8: open phone settings", async () => {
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
    await page.getByRole("textbox", { name: "Phone number", exact: true }).fill("+12025550101");
  });
  await test.step("s13", async () => {
    await page.getByPlaceholder("Current password", { exact: true }).nth(2).fill(param("WAT_PROFILE_NADIA_PASSWORD"));
  });
  await test.step("s14: request a verification code", async () => {
    await page.getByRole("button", { name: "Add phone number", exact: true }).click();
    await expect(page.getByText("Enter the code sent to +12025550101.", { exact: true })).toBeVisible(); // s14-visible-1
    await expect(page.getByText("Resend code", { exact: true })).toBeVisible(); // s14-visible-2
    await expect(page.getByText("Back", { exact: true })).toBeVisible(); // s14-visible-3
  });
  await test.step("s15", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("000000");
  });
  await test.step("s16: try a wrong code by mistake", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
    await expect(page.getByText("Incorrect or expired code", { exact: true })).toBeVisible(); // s16-visible-1
    await expect(page.getByText("Verify phone", { exact: true })).toBeVisible(); // s16-visible-2
    await expect(page.getByRole("textbox", { name: "Phone verification code", exact: true })).toBeFocused(); // s16-focused-3
  });
  await test.step("s17", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("472803");
  });
  await test.step("s18: enter the code I was given", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
    await expect(page.getByText("Phone verified.", { exact: true })).toBeVisible(); // s18-visible-1
    await expect(page.getByText("+12025550101", { exact: true }).nth(1)).toBeVisible(); // s18-visible-2
    await expect(page.getByText("Change phone number", { exact: true })).toBeVisible(); // s18-visible-3
  });
});
