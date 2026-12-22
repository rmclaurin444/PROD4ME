// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: amelie-profile-amelie-sign-in
// Trace hash: sha256:560aa1a9f7b22dda2a1b40a2909cbea9bd858cba8669ae68dbe0407159cf63e7
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_AMELIE_EMAIL=... WAT_PROFILE_AMELIE_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Pixel 7"],
  locale: "fr-FR",
  colorScheme: "dark",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

/** A value given at replay time, never stored in the test. */
function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
}

test("amelie: Understand the main offer and compare the options before deciding.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: sign in to test profile", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_AMELIE_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_AMELIE_PASSWORD"));
  });
  await test.step("s5: log into my account", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s6: open my account menu", async () => {
    await page.getByRole("link", { name: "Open PROD4ME", exact: true }).click();
  });
  await test.step("s7: view producer profile", async () => {
    await page.goto("/?user=watt_amelie");
  });
  await test.step("s8: open my profile", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  });
  await test.step("s9", async () => {
    await page.goto("/?user=watt_amelie");
  });
  await test.step("s10: open settings to sign out check", async () => {
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
  });
  await test.step("s11", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s12", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s13", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s14", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect(page.getByText("Sign out", { exact: true }).nth(1)).toBeVisible(); // s14-visible-1
  });
});
