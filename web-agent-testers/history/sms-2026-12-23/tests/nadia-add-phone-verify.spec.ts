// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-add-phone-verify
// Trace hash: sha256:d56c8b5ffa052bdcc1954eac4cfb1679e00bc373a74ac910e52b059dfd2f0f55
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
  await test.step("s8: Open Settings to find phone verification", async () => {
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
  });
  await test.step("s9: Click the phone row to add my phone number", async () => {
    await page.getByText("No phone added", { exact: true }).click();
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
  await test.step("s13: Enter the reserved test phone number", async () => {
    await page.getByRole("textbox", { name: "Phone number", exact: true }).fill("+12025550101");
  });
  await test.step("s14: Confirm my password before adding a phone number", async () => {
    await page.getByPlaceholder("Current password", { exact: true }).nth(2).fill(param("WAT_PROFILE_NADIA_PASSWORD"));
  });
  await test.step("s15: Request a verification code for my phone number", async () => {
    await page.getByRole("button", { name: "Add phone number", exact: true }).click();
  });
  await test.step("s16: Enter the dev verification code shown on screen", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("706407");
  });
  await test.step("s17: Verify my phone number", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
  });
  await test.step("s18", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s19", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s20", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
    await expect(page.getByText("+12025550101", { exact: true })).toBeVisible(); // s20-visible-1
    await expect(page.getByText("Phone verified.", { exact: true })).toBeVisible(); // s20-visible-2
  });
});
