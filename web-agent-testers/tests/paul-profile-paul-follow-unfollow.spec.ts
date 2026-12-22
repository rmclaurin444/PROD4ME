// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: paul-profile-paul-follow-unfollow
// Trace hash: sha256:813d05c4e37ec0fcd317d2ffd5904acc64087fb14ff92a85704b1f81d3fda4ea
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_PAUL_PASSWORD=... WAT_PROFILE_PAUL_EMAIL=... BASE_URL=https://your.site npx playwright test <this file>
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

/** A bug written as a test: reported while it is there, without stopping the path; reported again once fixed. */
async function knownBug(id: string, check: () => Promise<void>): Promise<void> {
  try {
    await check();
  } catch {
    test.info().annotations.push({ type: "known bug", description: `${id} is still there` });
    return;
  }
  test.info().annotations.push({ type: "bug fixed", description: `${id} now holds: record it as held in the trace` });
}

test("paul: Reach and finish the main action with the keyboard alone, noting where focus gets lost.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: Start keyboard navigation to sign in", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s3", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s4", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s5", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s6", async () => {
    await page.keyboard.press("Tab");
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
    await page.keyboard.press("Tab");
  });
  await test.step("s15", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s16", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s17", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s18", async () => {
    await page.keyboard.press("Tab");
    // Known bug s18-focused-1: this check was false when the path was recorded.
    await knownBug("s18-focused-1", async () => {
      await expect(page.getByRole("link", { name: "Sign up", exact: true })).toBeFocused({ timeout: 2000 });
    });
    // Known bug s18-focused-2: this check was false when the path was recorded.
    await knownBug("s18-focused-2", async () => {
      await expect(page.getByRole("link", { name: "Log in", exact: true })).toBeFocused({ timeout: 2000 });
    });
  });
  await test.step("s19: Log in link unreachable by Tab, navigate directly", async () => {
    await page.goto("/login");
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
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s25", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_PAUL_PASSWORD"));
  });
  await test.step("s26", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s27", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_PAUL_EMAIL"));
  });
  await test.step("s28", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s29", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s30: Submit login", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("watp_paul", { exact: true })).toBeVisible(); // s30-visible-1
  });
  await test.step("s31: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s32: Visit watt_paul's public profile", async () => {
    await page.goto("/?user=watt_paul");
    await expect(page.getByText("watt_paul", { exact: true })).toBeVisible(); // s32-visible-1
    await expect(page.getByText("Artist target for Paul: keyboard-friendly profile visit.", { exact: true })).toBeVisible(); // s32-visible-2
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
    await expect(page.getByRole("button", { name: "Following", exact: true })).toBeFocused(); // s46-focused-1
  });
  await test.step("s47: Unfollow watt_paul", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("35 followers · 4 following", { exact: true })).toBeVisible(); // s47-visible-1
    await expect(page.getByText("Follow", { exact: true })).toBeVisible(); // s47-visible-2
  });
  await test.step("s48: Reload profile to check unfollow persisted", async () => {
    await page.goto("/?user=watt_paul");
    await expect(page.getByText("35 followers · 4 following", { exact: true })).toBeVisible(); // s48-visible-1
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
  });
  await test.step("s57", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s58", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s59", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s60", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s61", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s62", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s63: Follow watt_paul again", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("36 followers · 4 following", { exact: true })).toBeVisible(); // s63-visible-1
    await expect(page.getByRole("button", { name: "Following", exact: true })).toBeFocused(); // s63-focused-2
  });
  await test.step("s64: Reload profile to check follow persisted", async () => {
    await page.goto("/?user=watt_paul");
    await expect(page.getByText("36 followers · 4 following", { exact: true })).toBeVisible(); // s64-visible-1
  });
});
