// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-feed-redesign-basic-interactions
// Trace hash: sha256:c83179cf7525814029456b87b81dc9a02331bd6341cd10e97700d2dab2d1b93d
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_TARGET_ARJUN_EMAIL=... WAT_TARGET_ARJUN_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Galaxy S24"],
  locale: "en-IN",
  contrast: "more",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

/** A value given at replay time, never stored in the test. */
function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
}

test("arjun: Reach the main action of the site as fast as possible and report what slows him down.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.goto("/login");
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_TARGET_ARJUN_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_TARGET_ARJUN_PASSWORD"));
  });
  await test.step("s5", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: open For You feed", async () => {
    await page.getByRole("button", { name: "For You", exact: true }).click();
  });
  await test.step("s8: like the beat", async () => {
    await page.getByRole("button", { name: "Like beat, 0", exact: true }).nth(0).click();
    await expect(page.getByRole("button", { name: "Like beat, 1", exact: true })).toBeVisible(); // s8-visible-1
  });
  await test.step("s9: unlike the beat", async () => {
    await page.getByRole("button", { name: "Like beat, 1", exact: true }).click();
    await expect(page.getByRole("button", { name: "Like beat, 0", exact: true }).nth(0)).toBeVisible(); // s9-visible-1
  });
  await test.step("s10: toggle sound", async () => {
    await page.getByRole("button", { name: "Mute beat", exact: true }).click();
    await expect(page.getByRole("button", { name: "Unmute beat", exact: true }).nth(0)).toBeVisible(); // s10-visible-1
  });
  await test.step("s11: open comments", async () => {
    await page.getByRole("button", { name: "Comment on beat, 0", exact: true }).nth(0).click();
  });
  await test.step("s12: close comments", async () => {
    await page.getByRole("button", { name: "Close comments", exact: true }).click();
    await expect(page.getByText("BEAT COMMENTS", { exact: true }).filter({ visible: true })).toHaveCount(0); // s12-notVisible-1
    await expect(page.getByText("For You", { exact: true })).toBeVisible(); // s12-visible-2
  });
  await test.step("s13: filter feed by tag", async () => {
    await page.getByRole("button", { name: "#jazz", exact: true }).nth(0).click();
    await expect(page.getByRole("button", { name: "Back to all beats", exact: true })).toBeVisible(); // s13-visible-1
  });
  await test.step("s14: back to all beats", async () => {
    await page.getByRole("button", { name: "Back to all beats", exact: true }).click();
    await expect(page.getByText("For You", { exact: true })).toBeVisible(); // s14-visible-1
  });
  await test.step("s15: refresh feed", async () => {
    await page.getByRole("button", { name: "Refresh feed", exact: true }).click();
    await expect(page.getByRole("button", { name: "Refresh feed", exact: true })).toBeVisible(); // s15-visible-1
  });
  await test.step("s16: open share menu", async () => {
    await page.getByRole("button", { name: "Share beat, 0", exact: true }).nth(0).click();
    await expect(page.getByText("Copy link", { exact: true })).toBeVisible(); // s16-visible-1
    await expect(page.getByText("Send in a message", { exact: true })).toBeVisible(); // s16-visible-2
  });
});
