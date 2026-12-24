// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-sms-cooldown
// Trace hash: sha256:32513e5d0de97b39630d015f4b562a8730ddf14327e2767cbe0205d381a83706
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

test("arjun: Reach the main action of the site as fast as possible and report what slows him down.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: log in", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_ARJUN_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s5: log in", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s6", async () => {
    await page.getByRole("link", { name: "Open PROD4ME", exact: true }).click();
  });
  await test.step("s7: open settings", async () => {
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
  });
  await test.step("s8", async () => {
    await page.keyboard.press("End");
    await expect(page.getByText("Sign out", { exact: true }).nth(1)).toBeVisible(); // s8-visible-1
  });
  await test.step("s9: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s10", async () => {
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
  });
  await test.step("s11", async () => {
    await page.keyboard.press("End");
  });
  await test.step("s12", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s13", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s14: go back to phone form to request another code", async () => {
    await page.getByRole("button", { name: "Back", exact: true }).click();
  });
  await test.step("s15", async () => {
    await page.getByRole("textbox", { name: "Phone number", exact: true }).fill("+12025550103");
  });
  await test.step("s16", async () => {
    await page.getByPlaceholder("Current password", { exact: true }).nth(2).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s17: request a code for the same number in a fresh path", async () => {
    await page.getByRole("button", { name: "Add phone number", exact: true }).click();
  });
  await test.step("s18: reload the app and try the same number again immediately", async () => {
    await page.goto("/");
  });
  await test.step("s19", async () => {
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
  });
  await test.step("s20", async () => {
    await page.keyboard.press("End");
  });
  await test.step("s21", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s22", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s23: back to phone form to re-enter the same number", async () => {
    await page.getByRole("button", { name: "Back", exact: true }).click();
  });
  await test.step("s24", async () => {
    await page.getByRole("textbox", { name: "Phone number", exact: true }).fill("+12025550103");
  });
  await test.step("s25", async () => {
    await page.getByPlaceholder("Current password", { exact: true }).nth(2).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s26: try same number again right away", async () => {
    await page.getByRole("button", { name: "Add phone number", exact: true }).click();
    await expect(page.getByText("Please wait a minute before requesting another code.", { exact: true })).toBeVisible(); // s26-visible-1
    await expect(page.getByText("Enter the code sent to +12025550103.", { exact: true }).filter({ visible: true })).toHaveCount(0); // s26-notVisible-2
  });
});
