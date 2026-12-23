// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-feed-redesign-interactions
// Trace hash: sha256:0b94729469d363e5a26f47be6aedcadbfc574cc3c8958036803560552fecf844
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_TARGET_NADIA_EMAIL=... WAT_TARGET_NADIA_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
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

test("nadia: Understand what the site offers and its price, then do the main action end to end.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: sign in to test the signed-in feed", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_TARGET_NADIA_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_TARGET_NADIA_PASSWORD"));
  });
  await test.step("s5: log in as the test artist", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Open PROD4ME", { exact: true })).toBeVisible(); // s5-visible-1
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: like the beat", async () => {
    await page.getByRole("button", { name: "Like beat, 0", exact: true }).nth(0).click();
  });
  await test.step("s8: unlike the beat again to test the toggle", async () => {
    await page.getByRole("button", { name: "Like beat, 1", exact: true }).click();
  });
  await test.step("s9: mute the beat", async () => {
    await page.getByRole("button", { name: "Mute beat", exact: true }).click();
    await expect(page.getByRole("button", { name: "Like beat, 0", exact: true }).nth(0)).toBeVisible(); // s9-visible-1
    await expect(page.getByRole("button", { name: "Unmute beat", exact: true }).nth(0)).toBeVisible(); // s9-visible-2
  });
  await test.step("s10: open the comments", async () => {
    await page.getByRole("button", { name: "Comment on beat, 0", exact: true }).nth(0).click();
  });
  await test.step("s11: close the comments", async () => {
    await page.getByRole("button", { name: "Close comments", exact: true }).click();
    await expect(page.getByText("BEAT COMMENTS", { exact: true }).filter({ visible: true })).toHaveCount(0); // s11-notVisible-1
  });
  await test.step("s12: open the share menu", async () => {
    await page.getByRole("button", { name: "Share beat, 0", exact: true }).nth(0).click();
    await expect(page.getByRole("button", { name: "Send in a message", exact: true })).toBeVisible(); // s12-visible-1
  });
  await test.step("s13: close the share menu", async () => {
    await page.keyboard.press("Escape");
  });
  await test.step("s14: close the share menu with Escape", async () => {
    await page.keyboard.press("Escape");
  });
  await test.step("s15: click outside the share menu to dismiss it", async () => {
    await page.getByRole("textbox", { name: "Search people", exact: true }).click();
  });
  await test.step("s16: close the share menu with Escape from the search box", async () => {
    await page.keyboard.press("Escape");
  });
  await test.step("s17: tab through the open share menu to see where focus goes", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s18: tab through the open share menu to see where focus goes", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s19: tab through the open share menu to see where focus goes", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s20: tab through the open share menu to see where focus goes", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s21: tab through the open share menu to see where focus goes", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s22: tab through the open share menu to see where focus goes", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s23: use Copy link, a harmless share option, to see the menu close", async () => {
    await page.getByRole("button", { name: "Copy link", exact: true }).click();
  });
  await test.step("s24: reopen the share menu to check how it closes", async () => {
    await page.getByRole("button", { name: "Share beat, 1", exact: true }).click();
  });
  await test.step("s25: Escape should close the share menu", async () => {
    await page.keyboard.press("Escape");
    // Known bug s25-notVisible-1: this check was false when the path was recorded.
    await knownBug("s25-notVisible-1", async () => {
      await expect(page.getByText("Send in a message", { exact: true }).filter({ visible: true })).toHaveCount(0, { timeout: 2000 });
    });
  });
  await test.step("s26: choose Copy link to close the share menu", async () => {
    await page.getByRole("button", { name: "Copy link", exact: true }).click();
    await expect(page.getByText("Send in a message", { exact: true }).filter({ visible: true })).toHaveCount(0); // s26-notVisible-1
  });
  await test.step("s27: filter the feed by the #ambient tag", async () => {
    await page.getByRole("button", { name: "#ambient", exact: true }).nth(0).click();
  });
  await test.step("s28: leave the tag filter and go back to all beats", async () => {
    await page.getByRole("button", { name: "Back to all beats", exact: true }).click();
  });
  await test.step("s29: switch to the Following tab", async () => {
    await page.getByRole("button", { name: "Following", exact: true }).click();
    await expect(page.getByText("nadia owner Beat 3", { exact: true })).toBeVisible(); // s29-visible-1
  });
  await test.step("s30: back to the For You tab", async () => {
    await page.getByRole("button", { name: "For You", exact: true }).click();
  });
  await test.step("s31: press Refresh feed", async () => {
    await page.getByRole("button", { name: "Refresh feed", exact: true }).click();
    await expect(page.getByText("Wild Ritual #423", { exact: true })).toBeVisible(); // s31-visible-1
  });
  await test.step("s32: open the Beat menu to see its options", async () => {
    await page.getByRole("button", { name: "Beat menu", exact: true }).nth(0).click();
  });
  await test.step("s33: close the beat menu", async () => {
    await page.keyboard.press("Escape");
    // Known bug s33-notVisible-1: this check was false when the path was recorded.
    await knownBug("s33-notVisible-1", async () => {
      await expect(page.getByText("Not interested", { exact: true }).filter({ visible: true })).toHaveCount(0, { timeout: 2000 });
    });
  });
  await test.step("s34: click For You tab to leave the open beat menu", async () => {
    await page.getByRole("button", { name: "For You", exact: true }).click();
  });
  await test.step("s35: press Refresh feed, which is outside the open menu", async () => {
    await page.getByRole("button", { name: "Refresh feed", exact: true }).click();
    await expect(page.getByText("Not interested", { exact: true }).filter({ visible: true })).toHaveCount(0); // s35-notVisible-1
    await expect(page.getByText("Broken Mirage #183", { exact: true })).toBeVisible(); // s35-visible-2
  });
});
