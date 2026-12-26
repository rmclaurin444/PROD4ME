// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-verify-email-and-admin-boundaries
// Trace hash: sha256:0a590bba4dbf5e95aeca0ffc09813c9ce20117688dd87baccac837cc2f698eec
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
  await test.step("s7: Test support staff verification controls and admin boundaries", async () => {
    await page.goto("/admin");
  });
  await test.step("s8", async () => {
    await page.getByRole("textbox", { name: "Search users, beats, payments, and feedback", exact: true }).fill("test_artist");
  });
  await test.step("s9", async () => {
    await page.getByRole("button", { name: "Search", exact: true }).click();
  });
  await test.step("s10", async () => {
    await page.getByRole("button").nth(3).click();
  });
  await test.step("s11", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s12", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s13", async () => {
    await page.getByRole("textbox", { name: "Evidence note (required for manual email verification)", exact: true }).fill("Ticket #WAT-123, screenshot checked");
  });
  await test.step("s14: Verify email with evidence note", async () => {
    await page.getByRole("button", { name: "Verify email", exact: true }).click();
    await expect(page.getByText("Email was already verified.", { exact: true })).toBeVisible(); // s14-visible-1
  });
  await test.step("s15: Check admin analytics is denied", async () => {
    await page.goto("/admin/analytics");
    await expect(page).toHaveTitle("Page not found · PROD4ME"); // s15-title-1
  });
  await test.step("s16: Check platform settings are denied", async () => {
    await page.goto("/admin/settings");
    await expect(page).toHaveTitle("Page not found · PROD4ME"); // s16-title-1
  });
});
