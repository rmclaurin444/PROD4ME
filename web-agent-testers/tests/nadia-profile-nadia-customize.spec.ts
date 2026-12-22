// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-profile-nadia-customize
// Trace hash: sha256:551426463da5d58a244644b3f7c13d7970544ccc08806c05f58225d7b453eb35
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
  await test.step("s9: Open my own profile to customise it.", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  });
  await test.step("s10", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s11: Open Edit Profile to change my bio and appearance.", async () => {
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
  });
  await test.step("s12", async () => {
    await scrollArea(page.getByRole("heading", { name: "Edit Profile", exact: true }), "down");
  });
  await test.step("s13", async () => {
    await scrollArea(page.getByRole("textbox", { name: "Profile bio", exact: true }), "down");
  });
  await test.step("s14: Choose a square avatar so I can crop it before saving.", async () => {
    await page.getByText("Click to choose a picture (1:1 crop)", { exact: true }).setInputFiles(fixture("avatar-square.png"));
  });
  await test.step("s15: Zoom in to check the avatar crop preview.", async () => {
    await page.getByRole("slider", { name: "Zoom", exact: true }).fill("2");
  });
  await test.step("s16: Cancel once to make sure closing the crop leaves my current avatar alone.", async () => {
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
  });
  await test.step("s17: Choose the avatar again and accept the crop this time.", async () => {
    await page.getByText("Click to choose a picture (1:1 crop)", { exact: true }).setInputFiles(fixture("avatar-square.png"));
  });
  await test.step("s18: Accept the 1:1 avatar crop.", async () => {
    await page.getByRole("button", { name: "Use this crop", exact: true }).click();
  });
  await test.step("s19: Preview the acid preset theme before choosing custom colours.", async () => {
    await page.getByRole("button", { name: "acid", exact: true }).click();
  });
  await test.step("s20: Choose a custom dark blue background colour.", async () => {
    await page.getByLabel("Background", { exact: true }).fill("#1e2a38");
  });
  await test.step("s21: Choose a custom warm white text colour.", async () => {
    await page.getByLabel("Text color", { exact: true }).fill("#fff7e6");
  });
  await test.step("s22: Pick a custom accent colour from the theme wheel.", async () => {
    await page.getByText("RGB theme wheel", { exact: true }).click();
  });
  await test.step("s23", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s24", async () => {
    await page.getByRole("button", { name: "acid", exact: true }).click();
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
  await test.step("s28", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s29", async () => {
    await page.getByLabel("Background", { exact: true }).click();
  });
  await test.step("s30", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s31: Select a preset theme and check where keyboard focus goes next.", async () => {
    await page.getByRole("button", { name: "blue", exact: true }).click();
  });
  await test.step("s32", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s33", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s34", async () => {
    await page.keyboard.press("ControlOrMeta+a");
  });
  await test.step("s35", async () => {
    await page.keyboard.press("f");
  });
  await test.step("s36", async () => {
    await page.keyboard.press("ArrowRight");
  });
  await test.step("s37: Set a custom navy background colour.", async () => {
    await page.getByLabel("Background", { exact: true }).fill("#1e2a38");
  });
  await test.step("s38: Set a custom warm white text colour.", async () => {
    await page.getByLabel("Text color", { exact: true }).fill("#fff7e6");
  });
  await test.step("s39: Choose a wide banner and crop it to 3:1.", async () => {
    await page.getByText("Click to choose a banner (3:1 crop)", { exact: true }).setInputFiles(fixture("banner-wide.png"));
  });
  await test.step("s40: Accept the 3:1 banner crop.", async () => {
    await page.getByRole("button", { name: "Use this crop", exact: true }).click();
  });
  await test.step("s41: Scroll back up to edit the bio.", async () => {
    await scrollArea(page.getByText("Click to choose a picture (1:1 crop)", { exact: true }), "up");
  });
  await test.step("s42: Write a new bio for my producer profile.", async () => {
    await page.getByRole("textbox", { name: "Profile bio", exact: true }).fill("Nadia — careful accountant and beat maker. Every bar balanced.");
  });
  await test.step("s43", async () => {
    await scrollArea(page.getByText("Live preview", { exact: true }), "down");
  });
  await test.step("s44: Save the bio, theme colours, avatar and banner.", async () => {
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
  });
  await test.step("s45: Check that the banner image saved and displays at the top of my profile.", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s46: Reload the app to check that my profile changes persisted.", async () => {
    await page.goto("/");
  });
  await test.step("s47: Open my profile after reload to verify bio, theme, avatar and banner.", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  });
  await test.step("s48: Reopen Edit Profile after reload to check which theme values were saved.", async () => {
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
  });
  await test.step("s49", async () => {
    await scrollArea(page.getByRole("heading", { name: "Edit Profile", exact: true }), "down");
    // Known bug s49-visible-1: this check was false when the path was recorded.
    await knownBug("s49-visible-1", async () => {
      await expect(page.getByText("#70A7FF", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
  await test.step("s50: Close Edit Profile without further changes.", async () => {
    await page.keyboard.press("Escape");
  });
  await test.step("s51: Try Escape once more to close the edit dialog.", async () => {
    await page.keyboard.press("Escape");
  });
  await test.step("s52", async () => {
    await scrollArea(page.getByRole("textbox", { name: "Profile bio", exact: true }), "up");
  });
  await test.step("s53: Close Edit Profile with the X button.", async () => {
    await page.getByRole("button", { name: "Close", exact: true }).click();
  });
  await test.step("s54: Open the Playlists tab on my profile.", async () => {
    await page.getByRole("button", { name: "Playlists", exact: true }).click();
  });
  await test.step("s55", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s56: Expand my playlist to see its beats.", async () => {
    await page.getByRole("button", { name: "nadia owner Test Pack 2 beats · Profile test playlist for nadia owner. OPEN", exact: true }).click();
    await expect(page.getByText("nadia owner Beat 1", { exact: true })).toBeVisible(); // s56-visible-1
    await expect(page.getByText("Nadia — careful accountant and beat maker. Every bar balanced.", { exact: true })).toBeVisible(); // s56-visible-2
  });
});
