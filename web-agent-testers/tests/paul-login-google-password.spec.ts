// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: paul-login-google-password
// Trace hash: sha256:4d53efe321550439ef1551466439deb459babbdf730e3c31a5b4dda8e222c082
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_SSO_PAUL_EMAIL=... WAT_SSO_PAUL_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Desktop Safari"],
  locale: "en-US",
  colorScheme: "dark",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

/** A value given at replay time, never stored in the test. */
function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
}

test("paul: Reach and finish the main action with the keyboard alone, noting where focus gets lost.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.goto("/login");
  });
  await test.step("s3", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s4", async () => {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Continue with Google", exact: true })).toBeFocused(); // s4-focused-1
  });
  await test.step("s5: Continue with Google", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s6", async () => {
    await page.goBack();
  });
  await test.step("s7", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s8", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s9", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s10", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_SSO_PAUL_EMAIL"));
  });
  await test.step("s11", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s12", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_SSO_PAUL_PASSWORD"));
  });
  await test.step("s13", async () => {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Log in", exact: true })).toBeFocused(); // s13-focused-1
  });
  await test.step("s14: log in with sso_paul password", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible(); // s14-visible-1
  });
});
