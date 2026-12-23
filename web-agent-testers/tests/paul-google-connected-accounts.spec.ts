// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: paul-google-connected-accounts
// Trace hash: sha256:5a10b82c0ead2d08819b939e7ae589a2c3e53c685b33f9a96c985091670362e2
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
  await test.step("s15: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s16", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s17", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s18", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s19", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s20", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s21", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s22", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s23", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s24", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s25", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s26", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s27", async () => {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Open settings", exact: true })).toBeFocused(); // s27-focused-1
  });
  await test.step("s28: Open settings", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s29", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s30", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s31", async () => {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Disconnect", exact: true })).toBeFocused(); // s31-focused-1
  });
  await test.step("s32: Disconnect Google", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("Google account disconnected.", { exact: true })).toBeVisible(); // s32-visible-1
    await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeFocused(); // s32-focused-2
  });
  await test.step("s33: Connect Google", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s34", async () => {
    await page.goBack();
  });
});
