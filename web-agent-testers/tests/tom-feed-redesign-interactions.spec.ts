// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: tom-feed-redesign-interactions
// Trace hash: sha256:59e77635d61f0897a19d09fd43e1d7d89172b00795a82e9ed676fc98b78274e0
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_TARGET_TOM_EMAIL=... WAT_TARGET_TOM_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["iPhone SE"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

/** A value given at replay time, never stored in the test. */
function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
}

test("tom: Find out what the site offers and how to get in touch, in under two minutes.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.goto("/login");
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_TARGET_TOM_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_TARGET_TOM_PASSWORD"));
  });
  await test.step("s5", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Refresh feed", { exact: true })).toBeVisible(); // s5-visible-1
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: Like this beat", async () => {
    await page.getByRole("button", { name: "Like beat, 0", exact: true }).nth(0).click();
  });
  await test.step("s8: Unlike it again", async () => {
    await page.getByRole("button", { name: "Like beat, 1", exact: true }).click();
  });
  await test.step("s9: Open comments", async () => {
    await page.getByRole("button", { name: "Comment on beat, 0", exact: true }).nth(0).click();
    await expect(page.getByText("Wild Anthem #3", { exact: true }).nth(1)).toBeVisible(); // s9-visible-1
    await expect(page.getByText("No comments yet — be the first.", { exact: true })).toBeVisible(); // s9-visible-2
  });
  await test.step("s10: Close comments without posting", async () => {
    await page.getByRole("button", { name: "Close comments", exact: true }).click();
    await expect(page.getByText("No comments yet — be the first.", { exact: true }).filter({ visible: true })).toHaveCount(0); // s10-notVisible-1
  });
  await test.step("s11: Open share menu", async () => {
    await page.getByRole("button", { name: "Share beat, 0", exact: true }).nth(0).click();
    await expect(page.getByText("Copy link", { exact: true })).toBeVisible(); // s11-visible-1
  });
  await test.step("s12: Refresh the feed to get a fresh set of beats", async () => {
    await page.getByRole("button", { name: "Refresh feed", exact: true }).click();
    await expect(page.getByText("Wild Circuit #323", { exact: true })).toBeVisible(); // s12-visible-1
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
  });
  await test.step("s23", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Unmute beat", exact: true }).nth(0)).toBeVisible(); // s23-visible-1
  });
  await test.step("s24: Tap the ambient tag to filter the feed", async () => {
    await page.getByRole("button", { name: "#ambient", exact: true }).nth(0).click();
    await expect(page.getByRole("button", { name: "Back to all beats", exact: true })).toBeVisible(); // s24-visible-1
  });
  await test.step("s25: Go back to the full feed", async () => {
    await page.getByRole("button", { name: "Back to all beats", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Wild Circuit #323", exact: true })).toBeVisible(); // s25-visible-1
  });
  await test.step("s26: Like this beat", async () => {
    await page.getByRole("button", { name: "Like beat, 0", exact: true }).nth(0).click();
    await expect(page.getByRole("button", { name: "Like beat, 1", exact: true })).toBeVisible(); // s26-visible-1
  });
  await test.step("s27: Unlike it again", async () => {
    await page.getByRole("button", { name: "Like beat, 1", exact: true }).click();
    await expect(page.getByRole("button", { name: "Like beat, 0", exact: true }).nth(0)).toBeVisible(); // s27-visible-1
  });
});
