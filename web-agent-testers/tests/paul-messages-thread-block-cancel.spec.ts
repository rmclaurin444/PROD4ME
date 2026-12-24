// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: paul-messages-thread-block-cancel
// Trace hash: sha256:07732be0b4b4ce89ff3e76a195f1434c78fbd3b8d82c077fb7822c06fd6f26df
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
  await test.step("s22", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s23", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s24", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s25: open inbox", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s26", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s27", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s28", async () => {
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
  await test.step("s37: open messages tab", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s38", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s39", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s40: open conversation with wx_cleo", async () => {
    await page.keyboard.press("Enter");
    // Known bug s40-focused-1: this check was false when the path was recorded.
    await knownBug("s40-focused-1", async () => {
      await expect(page.getByRole("button", { name: "Back to conversations", exact: true })).toBeFocused({ timeout: 2000 });
    });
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
    await page.getByRole("textbox", { name: "Write a message", exact: true }).fill("Sending from the keyboard");
  });
  await test.step("s46: newline in composer", async () => {
    await page.keyboard.press("Shift+Enter");
  });
  await test.step("s47: send message with Enter", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("Sending from the keyboard", { exact: true })).toBeVisible(); // s47-visible-1
  });
  await test.step("s48", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s49: open conversation options", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s50", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s51: open block confirmation", async () => {
    await page.keyboard.press("Enter");
    // Known bug s51-focused-1: this check was false when the path was recorded.
    await knownBug("s51-focused-1", async () => {
      await expect(page.getByRole("button", { name: "CANCEL", exact: true })).toBeFocused({ timeout: 2000 });
    });
  });
  await test.step("s52", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s53", async () => {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "CANCEL", exact: true })).toBeFocused(); // s53-focused-1
  });
  await test.step("s54: cancel block", async () => {
    await page.keyboard.press("Enter");
    // Known bug s54-focused-1: this check was false when the path was recorded.
    await knownBug("s54-focused-1", async () => {
      await expect(page.getByRole("button", { name: "Conversation options", exact: true })).toBeFocused({ timeout: 2000 });
    });
  });
  await test.step("s55", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s56", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s57", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s58", async () => {
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByRole("button", { name: "Back to conversations", exact: true })).toBeFocused(); // s58-focused-1
  });
  await test.step("s59: back to conversations", async () => {
    await page.keyboard.press("Enter");
    // Known bug s59-focused-1: this check was false when the path was recorded.
    await knownBug("s59-focused-1", async () => {
      await expect(page.getByRole("button", { name: "New message", exact: true })).toBeFocused({ timeout: 2000 });
    });
    await expect(page.getByText("New message", { exact: true })).toBeVisible(); // s59-visible-2
  });
});
