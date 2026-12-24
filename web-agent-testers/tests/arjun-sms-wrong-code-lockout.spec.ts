// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-sms-wrong-code-lockout
// Trace hash: sha256:8d97e2c45553fa78236df96c8a472fecfe42b98e627aa37bf2ac907ba9ee98e8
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
  await test.step("s10: open settings to add my phone", async () => {
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
  });
  await test.step("s11", async () => {
    await page.keyboard.press("End");
  });
  await test.step("s12", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s13", async () => {
    await page.getByRole("textbox", { name: "Phone number", exact: true }).fill("+12025550103");
  });
  await test.step("s14", async () => {
    await page.getByPlaceholder("Current password", { exact: true }).nth(2).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s15: request a verification code", async () => {
    await page.getByRole("button", { name: "Add phone number", exact: true }).click();
    await expect(page.getByText("Enter the code sent to +12025550103.", { exact: true })).toBeVisible(); // s15-visible-1
  });
  await test.step("s16: try a wrong code", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("000000");
  });
  await test.step("s17", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
    await expect(page.getByText("Incorrect or expired code", { exact: true })).toBeVisible(); // s17-visible-1
  });
  await test.step("s18", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("000000");
  });
  await test.step("s19", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
  });
  await test.step("s20", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("000000");
  });
  await test.step("s21", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
    await expect(page.getByText("Incorrect or expired code", { exact: true })).toBeVisible(); // s21-visible-1
  });
  await test.step("s22", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("000000");
  });
  await test.step("s23", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
    await expect(page.getByText("Incorrect or expired code", { exact: true })).toBeVisible(); // s23-visible-1
  });
  await test.step("s24", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("000000");
  });
  await test.step("s25", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
    await expect(page.getByText("Incorrect or expired code", { exact: true })).toBeVisible(); // s25-visible-1
  });
  await test.step("s26: try the correct dev code as the 6th attempt", async () => {
    await page.getByRole("textbox", { name: "Phone verification code", exact: true }).fill("433631");
  });
  await test.step("s27", async () => {
    await page.getByRole("button", { name: "Verify phone", exact: true }).click();
    await expect(page.getByText("Too many attempts — request a new code.", { exact: true })).toBeVisible(); // s27-visible-1
  });
});
