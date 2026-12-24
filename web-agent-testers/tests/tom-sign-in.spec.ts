// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: tom-sign-in
// Trace hash: sha256:454593e81adf5def9bef7e2964866f6be7c76a3837b0e2c47b6322fd96f0a805
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_TOM_EMAIL=... WAT_PROFILE_TOM_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["iPhone SE"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

/** A value given at replay time, never stored in the test. */
function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
}

test("tom: Find out what the site offers and how to get in touch, in under two minutes.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: logging into test artist account", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3: open login page", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s4", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_TOM_EMAIL"));
  });
  await test.step("s5", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_TOM_PASSWORD"));
  });
  await test.step("s6: submit login", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s7: find login button under the fold", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
});
