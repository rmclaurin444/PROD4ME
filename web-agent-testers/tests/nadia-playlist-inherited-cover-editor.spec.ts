// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-playlist-inherited-cover-editor
// Trace hash: sha256:9c74d8a7155f539ba072b2b1b21348c630d1b358f769840796b2bb7081502659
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
  await test.step("s7", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  });
  await test.step("s8", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s9", async () => {
    await page.getByRole("button", { name: "Playlists", exact: true }).click();
    await expect(page.getByRole("button").nth(14)).toBeVisible(); // s9-visible-1
  });
  await test.step("s10", async () => {
    await page.getByRole("button").nth(14).click();
    await expect(page.getByRole("button", { name: "Open Nadia Fix List Beat 426", exact: true })).toBeVisible(); // s10-visible-1
  });
  await test.step("s11", async () => {
    await page.getByRole("button", { name: "Edit playlist Nadia Fix List 426", exact: true }).click();
  });
  await test.step("s12", async () => {
    await page.getByRole("button", { name: "Save details & cover", exact: true }).click();
    await expect(page.getByText("Save details & cover", { exact: true }).filter({ visible: true })).toHaveCount(0); // s12-notVisible-1
    await expect(page.getByRole("button", { name: "Edit playlist Nadia Fix List 426", exact: true })).toBeFocused(); // s12-focused-2
  });
  await test.step("s13", async () => {
    await page.getByRole("button", { name: "Edit playlist Nadia Fix List 426", exact: true }).click();
  });
  await test.step("s14", async () => {
    await page.getByRole("button", { name: "Upload cover artwork", exact: true }).setInputFiles(fixture("avatar-replacement.png"));
  });
  await test.step("s15", async () => {
    await page.getByRole("button", { name: "Save details & cover", exact: true }).click();
  });
});
