// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-foryou-tag-refresh
// Trace hash: sha256:be25e97bbd5963e7974866b3fe80b10557e6d561a7529c1e6924e367066a5a93
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_DRILL_EMAIL=... WAT_DRILL_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

test.use({
  ...devices["Desktop Firefox"],
  locale: "es-ES",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

/** A value given at replay time, never stored in the test. */
function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
}

test("ines: Do the main action end to end, and report anything that looks broken or does not respond in Firefox.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.goto("/login");
    await page.waitForTimeout(500);
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_DRILL_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByText("Password", { exact: true }).fill(param("WAT_DRILL_PASSWORD"));
  });
  await test.step("s5", async () => {
    await page.getByLabel("Password", { exact: true }).click();
  });
  await test.step("s6", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.waitForTimeout(900);
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible(); // s6-visible-1
  });
  await test.step("s7: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s8: I want to see only beats with this tag", async () => {
    await page.locator("button").filter({ hasText: /^#/ }).first().click();
  });
  await test.step("s9: next tagged beat", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s10: next tagged beat", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s11: next tagged beat", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s12: next tagged beat", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s13: next tagged beat", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s14: next tagged beat", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s15: next tagged beat", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s16: next tagged beat", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s17: next tagged beat", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s18: back to my For You feed", async () => {
    await page.getByRole("button", { name: "Back to all beats", exact: true }).click();
  });
  await test.step("s19: give me a fresh first page", async () => {
    await page.getByRole("button", { name: "Refresh feed", exact: true }).click();
  });
  await test.step("s20: fresh page check", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s21: fresh page check", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s22: fresh page check", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s23: fresh page check", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s24: fresh page check", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s25: fresh page check", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s26: fresh page check", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s27: fresh page check", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s28: fresh page check", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
    await expect(page.getByText("For You", { exact: true })).toBeVisible(); // s28-visible-1
    await expect(page.getByText("Refresh feed", { exact: true })).toBeVisible(); // s28-visible-2
  });
});
