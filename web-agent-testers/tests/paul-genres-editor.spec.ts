// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: paul-genres-editor
// Trace hash: sha256:0bfc50999b2430f68e384756b7703105fe403a68df5529f11764fc00961531a8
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
  });
  await test.step("s32", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s33", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s34", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s35", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s36", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s37", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s38", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s39", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s40: add house genre from popular suggestion", async () => {
    await page.keyboard.press("Space");
    await expect(page.getByText("4/6 tags · Enter or comma to add", { exact: true })).toBeVisible(); // s40-visible-1
    await expect(page.getByRole("textbox", { name: "Add a tag", exact: true })).toBeFocused(); // s40-focused-2
  });
  await test.step("s41: go to Remove tag house", async () => {
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByRole("button", { name: "Remove tag house", exact: true })).toBeFocused(); // s41-focused-1
  });
  await test.step("s42: remove house genre", async () => {
    await page.keyboard.press("Space");
  });
  await test.step("s43: move to Save genres", async () => {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Save genres", exact: true })).toBeFocused(); // s43-focused-1
  });
  await test.step("s44: Save genres", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Save genres", exact: true })).toBeFocused(); // s44-focused-1
  });
  await test.step("s45: go to Add a tag", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s46", async () => {
    await page.getByRole("textbox", { name: "Add a tag", exact: true }).fill("house");
  });
  await test.step("s47: add house tag", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s48: move to Save genres", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s49: Save genres", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("Genres saved.", { exact: true })).toBeVisible(); // s49-visible-1
    await expect(page.getByRole("button", { name: "Save genres", exact: true })).toBeFocused(); // s49-focused-2
  });
});
