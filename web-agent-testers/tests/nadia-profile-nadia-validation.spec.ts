// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-profile-nadia-validation
// Trace hash: sha256:436bec4537071980377d59f1efd867116e5d01140f1ad8b7a0b1dbed6a219fb4
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_NADIA_EMAIL=... WAT_PROFILE_NADIA_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator } from "@playwright/test";
import { dirname, join } from "node:path";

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

/** A file of the fixtures folder, the folder next to the one this test is in. */
function fixture(name: string): string {
  return join(dirname(test.info().file), "..", "fixtures", name);
}

/** Scrolls as a mouse wheel or a swipe over the element does: the nearest box around it (itself first) that can still scroll that way, else the page. */
async function scrollArea(target: Locator, direction: "up" | "down" | "left" | "right"): Promise<void> {
  await target.evaluate((el, direction) => {
    const down = direction === "down" || direction === "right";
    const y = direction === "up" || direction === "down";
    const doc = el.ownerDocument;
    for (let box: Element | null = el; box && box !== doc.scrollingElement && box !== doc.body; box = box.parentElement) {
      const s = getComputedStyle(box);
      const room = y ? box.scrollHeight - box.clientHeight : box.scrollWidth - box.clientWidth;
      const at = y ? box.scrollTop : box.scrollLeft;
      if (!/auto|scroll|overlay/.test(y ? s.overflowY : s.overflowX) || room < 1 || (down ? at >= room - 1 : at <= 0)) continue;
      const step = Math.round((y ? box.clientHeight : box.clientWidth) * 0.6) * (down ? 1 : -1);
      box.scrollBy({ left: y ? 0 : step, top: y ? step : 0, behavior: "instant" });
      return;
    }
    const view = doc.defaultView as Window;
    const step = Math.round((y ? view.innerHeight : view.innerWidth) * 0.6) * (down ? 1 : -1);
    view.scrollBy({ left: y ? 0 : step, top: y ? step : 0, behavior: "instant" });
  }, direction);
}

test("nadia: Understand what the site offers and its price, then do the main action end to end.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: I need to sign in to my producer account to customise my profile.", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_NADIA_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_NADIA_PASSWORD"));
  });
  await test.step("s5", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s6: I want to check my account menu and find my Profile.", async () => {
    await page.getByRole("link", { name: "Open PROD4ME", exact: true }).click();
  });
  await test.step("s7: Open account settings so I can confirm I am signed in.", async () => {
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
    await expect(page.getByText("Sign out", { exact: true }).nth(0)).toBeVisible(); // s7-visible-1
  });
  await test.step("s8: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s9: Open my profile for editing validation tests.", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  });
  await test.step("s10: Open Edit Profile to test validation and cancel behaviour.", async () => {
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
  });
  await test.step("s11: Try a 501-character bio to check the length validation.", async () => {
    await page.getByRole("textbox", { name: "Profile bio", exact: true }).fill("xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx");
  });
  await test.step("s12", async () => {
    await scrollArea(page.getByRole("heading", { name: "Edit Profile", exact: true }), "down");
  });
  await test.step("s13", async () => {
    await scrollArea(page.getByRole("img", { name: "ht", exact: true }).nth(1), "down");
  });
  await test.step("s14: Attempt to save the overlong bio to see the validation error.", async () => {
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
  });
  await test.step("s15: Check what Reset to Default resets in the edit form.", async () => {
    await page.getByRole("button", { name: "Reset to Default", exact: true }).click();
  });
  await test.step("s16", async () => {
    await scrollArea(page.getByRole("img", { name: "ht", exact: true }).nth(1), "up");
  });
  await test.step("s17", async () => {
    await scrollArea(page.getByRole("img", { name: "ht", exact: true }).nth(0), "down");
  });
  await test.step("s18", async () => {
    await scrollArea(page.getByRole("img", { name: "ht", exact: true }).nth(1), "up");
  });
  await test.step("s19", async () => {
    await scrollArea(page.getByRole("img", { name: "ht", exact: true }).nth(0), "up");
  });
  await test.step("s20: Close the edit dialog to discard the overlong draft and keep the old bio.", async () => {
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByText("Nadia — careful accountant and beat maker. Every bar balanced.", { exact: true })).toBeVisible(); // s20-visible-1
  });
  await test.step("s21: Open Edit Profile again to test invalid uploads and Reset to Default.", async () => {
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
  });
  await test.step("s22: Try uploading a text file as my avatar to check error handling.", async () => {
    await page.getByText("Click to choose a picture (1:1 crop)", { exact: true }).setInputFiles(fixture("not-an-image.txt"));
  });
  await test.step("s23: See whether accepting the text-file crop shows a clear error.", async () => {
    await page.getByRole("button", { name: "Use this crop", exact: true }).click();
  });
  await test.step("s24: Cancel the blank crop after the non-image file did not work.", async () => {
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
  });
  await test.step("s25: Test how the avatar uploader handles the oversize image fixture.", async () => {
    await page.getByText("Click to choose a picture (1:1 crop)", { exact: true }).setInputFiles(fixture("oversize-avatar.png"));
  });
  await test.step("s26: Accept the oversize image crop to see whether it is handled.", async () => {
    await page.getByRole("button", { name: "Use this crop", exact: true }).click();
  });
  await test.step("s27: Scroll to Reset to Default after changing the avatar draft.", async () => {
    await scrollArea(page.getByRole("heading", { name: "Edit Profile", exact: true }), "down");
  });
  await test.step("s28", async () => {
    await scrollArea(page.getByRole("textbox", { name: "Profile bio", exact: true }), "down");
  });
  await test.step("s29: Choose a non-default theme before testing Reset to Default.", async () => {
    await page.getByRole("button", { name: "blue", exact: true }).click();
  });
  await test.step("s30: Click Reset to Default and see exactly which draft changes it reverts.", async () => {
    await page.getByRole("button", { name: "Reset to Default", exact: true }).click();
    await expect(page.getByText("acid", { exact: true })).toBeVisible(); // s30-visible-1
  });
  await test.step("s31", async () => {
    await scrollArea(page.getByRole("img", { name: "ht", exact: true }).nth(1), "up");
  });
  await test.step("s32", async () => {
    await scrollArea(page.getByRole("img", { name: "ht", exact: true }).nth(0), "up");
  });
  await test.step("s33: Close Edit Profile and discard the oversize avatar draft.", async () => {
    await page.getByRole("button", { name: "Close", exact: true }).click();
  });
});
