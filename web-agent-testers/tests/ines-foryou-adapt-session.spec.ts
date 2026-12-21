// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-foryou-adapt-session
// Trace hash: sha256:69ccdd51595ef6c5ade368586a8502262f460ae5e7791ac7b92bc60b535fd043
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
  await test.step("s8: I want to hear more beats", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s9: not for me right now", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s10: not for me right now", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s11: not for me right now", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s12: not for me right now", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s13: not for me right now", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s14: not for me right now", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s15: not for me right now", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s16: not my style, next", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s17: next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s18: next", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s19: next beat", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s20", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s21: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s22: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s23: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s24: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s25: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s26: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s27: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s28: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s29: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s30: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s31: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s32: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s33: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s34: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s35: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s36: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s37: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s38: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s39: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s40: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s41: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s42: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s43: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s44: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s45: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s46: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s47: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s48: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s49: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s50: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s51: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s52: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s53: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s54: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s55: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
  });
  await test.step("s56: not for me, next", async () => {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(650);
    await expect(page.getByText("For You", { exact: true })).toBeVisible(); // s56-visible-1
  });
});
