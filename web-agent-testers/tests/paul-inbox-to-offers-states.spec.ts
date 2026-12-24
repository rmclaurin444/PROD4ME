// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: paul-inbox-to-offers-states
// Trace hash: sha256:e17402c9c7c211fc1884770e6e8c0a9a8af14c3d28fcdaf62e55b7b513f8c192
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
  await test.step("s21: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s22: reach inbox", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s23: reach inbox", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s24: reach inbox", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s25: reach inbox", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s26: reach inbox", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s27: reach inbox", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s28: reach inbox", async () => {
    await page.keyboard.press("Tab");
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
  await test.step("s40", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s41", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s42", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s43", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s44", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s45", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s46", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s47", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s48", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s49", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s50", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s51", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s52", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s53", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s54", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s55", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s56", async () => {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Inbox 5", exact: true })).toBeFocused(); // s56-focused-1
  });
  await test.step("s57: open inbox", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s58: navigate inbox", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s59: navigate inbox", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s60: navigate inbox", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s61: navigate inbox", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s62: navigate inbox", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s63: navigate inbox", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s64: navigate inbox", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s65: navigate inbox", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s66: navigate inbox", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s67: navigate inbox", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s68", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s69", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s70", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s71", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s72", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s73", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s74: open follow notification", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s75", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s76", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s77", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s78", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s79", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s80", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s81", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s82", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s83", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s84", async () => {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "PAY NOW", exact: true })).toBeFocused(); // s84-focused-1
  });
  await test.step("s85", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s86", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s87", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s88: view completed offers", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s89", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s90: view completed offers", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s91", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s92: view closed offers", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("DECLINED", { exact: true })).toBeVisible(); // s92-visible-1
    await expect(page.getByText("EXPIRED", { exact: true })).toBeVisible(); // s92-visible-2
    await expect(page.getByText("No longer active.", { exact: true })).toBeVisible(); // s92-visible-3
    await expect(page.getByText("PAID", { exact: true }).filter({ visible: true })).toHaveCount(0); // s92-notVisible-4
  });
});
