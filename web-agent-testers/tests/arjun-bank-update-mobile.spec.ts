// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-bank-update-mobile
// Trace hash: sha256:fe711c62e608488e3cb40d13f6328409629566e6b640260e98d2cafd6939a5e3
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_REC_PRODUCER_EMAIL=... WAT_REC_PRODUCER_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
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
  await test.step("s2: Log in with the test producer account", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_REC_PRODUCER_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_REC_PRODUCER_PASSWORD"));
  });
  await test.step("s5: Log in", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s6: Go to dashboard to update payout bank account", async () => {
    await page.goto("/?view=dashboard");
  });
  await test.step("s7: Change my payout bank account", async () => {
    await page.getByRole("button", { name: "Update details", exact: true }).click();
  });
  await test.step("s8", async () => {
    await page.goBack();
  });
  await test.step("s9", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s10: Change bank account", async () => {
    await page.getByRole("button", { name: "Change bank account", exact: true }).click();
  });
});
