// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: paul-sign-in
// Trace hash: sha256:40efe31cfd325ba7e3f88497f46366a559843154163fd094dd99a9b7df2afa99
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_PAUL_EMAIL=... WAT_PROFILE_PAUL_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Desktop Safari"],
  locale: "en-US",
  colorScheme: "dark",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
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
  await test.step("s2: keyboard navigate to log in", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s3: keyboard navigate to log in", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s4: keyboard navigate to log in", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s5: keyboard navigate to log in", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s6: keyboard navigate to log in", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s7", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s8: log in", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s9", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s10", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s11", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s12", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s13", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s14", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s15", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s16", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_PAUL_EMAIL"));
  });
  await test.step("s17", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s18", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_PAUL_PASSWORD"));
  });
  await test.step("s19", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s20: submit login", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("Open PROD4ME", { exact: true })).toBeVisible(); // s20-visible-1
  });
});
