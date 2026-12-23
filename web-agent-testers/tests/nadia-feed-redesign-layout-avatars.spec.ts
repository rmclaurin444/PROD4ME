// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-feed-redesign-layout-avatars
// Trace hash: sha256:0edb7a0e6cf56c80ae3a044ce27466d3ac5314f51717a3f0da1b14b266e7970e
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
  await test.step("s7: move to the next beat with the visible Next button", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(0).click();
  });
  await test.step("s8: browse to the next beat to check layout and avatar", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(1).click();
  });
  await test.step("s9: browse to the next beat to check layout and avatar", async () => {
    await page.getByText("Only artist accounts can buy licenses", { exact: true }).nth(2).click();
  });
  await test.step("s10: browse to the next beat to check layout and avatar", async () => {
    await page.getByText("Only artist accounts can buy licenses", { exact: true }).nth(2).click();
  });
  await test.step("s11: next beat, check layout", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(2).click();
  });
  await test.step("s12: browse beats to check layout and avatar", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(3).click();
  });
  await test.step("s13: browse beats to check layout and avatar", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(4).click();
  });
  await test.step("s14: browse beats to check layout and avatar", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(5).click();
  });
  await test.step("s15: browse beats to check layout and avatar", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(6).click();
  });
  await test.step("s16: browse beats to check layout and avatar", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(7).click();
  });
  await test.step("s17: browse beats to check layout and avatar", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(8).click();
  });
  await test.step("s18: browse beats to check layout and avatar", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(9).click();
  });
  await test.step("s19: browse beats to check layout and avatar", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(10).click();
    await expect(page.getByText("Only artist accounts can buy licenses", { exact: true }).nth(11)).toBeVisible(); // s19-visible-1
    await expect(page.getByText("Neon Sermon #303", { exact: true })).toBeVisible(); // s19-visible-2
    await expect(page.getByText("Beat 12", { exact: true })).toBeVisible(); // s19-visible-3
  });
});
