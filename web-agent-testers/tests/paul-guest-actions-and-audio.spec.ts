// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: paul-guest-actions-and-audio
// Trace hash: sha256:04321d5e6212b092eff04815778e8f034bad051cd4dc8e3264e992b94c167399
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

test.use({
  ...devices["Desktop Safari"],
  locale: "en-US",
  colorScheme: "dark",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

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
  await test.step("s2: Move to the beat controls with the keyboard", async () => {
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
  await test.step("s10: Turn sound on to hear the beat", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s11", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s12: Like the beat as a guest", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("Welcome back", { exact: true })).toBeVisible(); // s12-visible-1
    // Known bug s12-focused-2: this check was false when the path was recorded.
    await knownBug("s12-focused-2", async () => {
      await expect(page.getByRole("textbox", { name: "Email, username, or phone", exact: true })).toBeFocused({ timeout: 2000 });
    });
  });
  await test.step("s13: Go back to Explore and try saving the beat", async () => {
    await page.goBack();
  });
  await test.step("s14: Jump to the last control in the page with the keyboard", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s15", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s16: Share the beat as a guest", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s17", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s18: Close the share menu", async () => {
    await page.keyboard.press("Escape");
  });
  await test.step("s19", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s20", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s21", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s22", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s23", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s24: Toggle the share menu closed", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s25", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s26: Save the beat as a guest", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s27: Return to Explore and try commenting", async () => {
    await page.goBack();
  });
  await test.step("s28", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s29", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s30", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s31", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s32: Open comments on the beat as a guest", async () => {
    await page.keyboard.press("Enter");
  });
});
