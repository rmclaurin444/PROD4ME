// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-payouts-stripe-redirect
// Trace hash: sha256:81e65b9e6f3ec2a2d2e0469dd96113c7166d42add692629d78e2bb8eb1d41fca
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_ARJUN_EMAIL=... WAT_PROFILE_ARJUN_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Galaxy S24"],
  locale: "en-IN",
  contrast: "more",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

/** A value given at replay time, never stored in the test. */
function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
}

test("arjun: Reach the main action of the site as fast as possible and report what slows him down.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/login");
  });
  await test.step("s2: my email", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_ARJUN_EMAIL"));
  });
  await test.step("s3: my password", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s4: log in", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Dashboard", { exact: true })).toBeVisible(); // s4-visible-1
  });
  await test.step("s5: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s6", async () => {
    await page.getByRole("button").nth(111).click();
  });
  await test.step("s7: set up payouts", async () => {
    await page.getByRole("button", { name: "Set up payouts", exact: true }).click();
  });
});
