// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-bulk-new-playlist-dialog-keyboard
// Trace hash: sha256:cdd67d3763adcd04fc3b761bf20fd74e7e4a4883849776dca115cb07655844e5
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PRODUCER_EMAIL=... WAT_PRODUCER_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";
import { dirname, join } from "node:path";

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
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
  await test.step("s2", async () => {
    await page.goto("/login");
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PRODUCER_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PRODUCER_PASSWORD"));
  });
  await test.step("s5", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: open creator studio", async () => {
    await page.getByRole("link", { name: "Studio", exact: true }).click();
  });
  await test.step("s8", async () => {
    await page.goBack();
  });
  await test.step("s9: open upload beat", async () => {
    await page.getByRole("button", { name: "Upload beat", exact: true }).click();
  });
  await test.step("s10: open bulk upload", async () => {
    await page.getByRole("button", { name: "Bulk upload", exact: true }).click();
  });
  await test.step("s11: add two beats for bulk upload", async () => {
    await page.getByRole("button", { name: "Upload audio files (up to 25)", exact: true }).setInputFiles([fixture("tone-a.wav"), fixture("tone-b.wav")]);
  });
  await test.step("s12", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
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
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByRole("button", { name: "NEW PLAYLIST", exact: true })).toBeFocused(); // s22-focused-1
  });
  await test.step("s23", async () => {
    await page.keyboard.press("Enter");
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
  await test.step("s37", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s38", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s39", async () => {
    await page.keyboard.press("Escape");
  });
  await test.step("s40", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByRole("textbox", { name: "Playlist title", exact: true })).toBeFocused(); // s40-focused-1
  });
  await test.step("s41", async () => {
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "NEW PLAYLIST", exact: true })).toBeFocused(); // s41-focused-1
  });
});
