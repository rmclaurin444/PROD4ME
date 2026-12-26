// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-support-user360-no-admin-controls
// Trace hash: sha256:7dec2caa6250eb4f7d539a12c61723294bad19924a27e9b04c6f4b8d81919c6c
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
  await test.step("s2: I need to sign in as support staff", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_ARJUN_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s5: Sign in as support staff", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: Search for a user to test email verification", async () => {
    await page.goto("/admin");
  });
  await test.step("s8: Find a test user", async () => {
    await page.getByRole("textbox", { name: "Search users, beats, payments, and feedback", exact: true }).fill("test");
  });
  await test.step("s9", async () => {
    await page.getByRole("button", { name: "Search", exact: true }).click();
  });
  await test.step("s10", async () => {
    await page.getByRole("textbox", { name: "Search users, beats, payments, and feedback", exact: true }).fill("a");
  });
  await test.step("s11", async () => {
    await page.getByRole("button", { name: "Search", exact: true }).click();
  });
  await test.step("s12", async () => {
    await page.getByRole("textbox", { name: "Search users, beats, payments, and feedback", exact: true }).fill("");
  });
  await test.step("s13", async () => {
    await page.getByRole("textbox", { name: "Search users, beats, payments, and feedback", exact: true }).fill("e");
  });
  await test.step("s14", async () => {
    await page.getByRole("button", { name: "Search", exact: true }).click();
  });
  await test.step("s15", async () => {
    await page.getByRole("textbox", { name: "Search users, beats, payments, and feedback", exact: true }).fill("rec_producer");
  });
  await test.step("s16", async () => {
    await page.getByRole("button", { name: "Search", exact: true }).click();
  });
  await test.step("s17: Open a producer User 360 to check beats and support-staff controls", async () => {
    await page.getByRole("button").nth(4).click();
  });
  await test.step("s18: Inspect producer actions and beat list", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s19", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s20", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s21", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s22", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s23", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect(page.getByText("Suspend user", { exact: true }).filter({ visible: true })).toHaveCount(0); // s23-notVisible-1
    await expect(page.getByText("Remove beat", { exact: true }).filter({ visible: true })).toHaveCount(0); // s23-notVisible-2
    await expect(page.getByText("Remove comment", { exact: true }).filter({ visible: true })).toHaveCount(0); // s23-notVisible-3
  });
});
