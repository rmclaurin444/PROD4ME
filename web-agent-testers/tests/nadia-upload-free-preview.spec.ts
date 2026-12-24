// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-upload-free-preview
// Trace hash: sha256:a92f9178e5dd6b46248d1c9efca602bdc17b8f7e68728bdab14da09d8d86d1b2
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_NADIA_EMAIL=... WAT_PROFILE_NADIA_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";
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

test("nadia: Understand what the site offers and its price, then do the main action end to end.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: I need to sign in to upload my beat", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_NADIA_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_NADIA_PASSWORD"));
  });
  await test.step("s5: Log in with my test account", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByRole("link", { name: "Open PROD4ME", exact: true })).toBeVisible(); // s5-visible-1
    await expect(page.getByText("Log in", { exact: true }).filter({ visible: true })).toHaveCount(0); // s5-notVisible-2
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: I want to upload my free beat", async () => {
    await page.getByRole("button", { name: "Upload beat", exact: true }).click();
  });
  await test.step("s8: Use the fixture audio to test upload", async () => {
    await page.getByRole("button", { name: "Choose audio file", exact: true }).setInputFiles(fixture("tone-a.wav"));
  });
  await test.step("s9: Give my test beat a title", async () => {
    await page.getByRole("textbox", { name: "Beat title", exact: true }).fill("Nadia Free Preview Test");
  });
  await test.step("s10: Set a feed preview start offset", async () => {
    await page.getByRole("spinbutton", { name: "Feed preview starts at (seconds) Feed plays up to 60s from here with an inaudible watermark. Default 0. No audible tag.", exact: true }).fill("0.5");
  });
  await test.step("s11: Add a tag", async () => {
    await page.getByRole("textbox", { name: "Add a tag", exact: true }).fill("test");
  });
  await test.step("s12", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s13: Make the beat FREE so it can be downloaded at no cost", async () => {
    await page.getByRole("slider", { name: "Beat price", exact: true }).fill("0");
  });
  await test.step("s14", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s15: Publish my free beat with the preview offset", async () => {
    await page.getByRole("button", { name: "Publish beat", exact: true }).click();
  });
  await test.step("s16: The form asks for whole seconds, so set a 1 second preview start offset", async () => {
    await page.getByRole("spinbutton", { name: "Feed preview starts at (seconds) Feed plays up to 60s from here with an inaudible watermark. Default 0. No audible tag.", exact: true }).fill("1");
  });
  await test.step("s17: Publish the free beat now", async () => {
    await page.getByRole("button", { name: "Publish beat", exact: true }).click();
  });
  await test.step("s18: tone-a.wav is only 1 second long, so 0 is the only whole-second offset before its end", async () => {
    await page.getByRole("spinbutton", { name: "Feed preview starts at (seconds) Feed plays up to 60s from here with an inaudible watermark. Default 0. No audible tag.", exact: true }).fill("0");
  });
  await test.step("s19: Publish the free beat", async () => {
    await page.getByRole("button", { name: "Publish beat", exact: true }).click();
    await expect(page.getByText("Beat published", { exact: true })).toBeVisible(); // s19-visible-1
    await expect(page.getByText("Your beat is now discoverable in the feed.", { exact: true })).toBeVisible(); // s19-visible-2
  });
});
