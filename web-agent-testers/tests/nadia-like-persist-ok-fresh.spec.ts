// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-like-persist-ok-fresh
// Trace hash: sha256:0c99404197dc9e9dfe01e7a4746942f3ff0c7f0e081ce9eea8a1ede2367e7a0f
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
  await test.step("s2", async () => {
    await page.goto("/login");
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_TARGET_NADIA_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_TARGET_NADIA_PASSWORD"));
  });
  await test.step("s5", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible(); // s5-visible-1
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
    await expect(page.getByText("Lucid Mirage #219", { exact: true })).toBeVisible(); // s6-visible-1
    await expect(page.getByRole("button", { name: "Like beat, 0", exact: true }).nth(0)).toBeVisible(); // s6-visible-2
    await expect(page.getByRole("button", { name: "Save beat, 0", exact: true }).nth(0)).toBeVisible(); // s6-visible-3
  });
  await test.step("s7: Like Lucid Mirage #219 and leave it liked", async () => {
    await page.getByRole("button", { name: "Like beat, 0", exact: true }).nth(0).click();
    await expect(page.getByRole("button", { name: "Like beat, 1", exact: true }).nth(0)).toBeVisible(); // s7-visible-1
  });
  await test.step("s8: Save Lucid Mirage #219 to check Save survives reload", async () => {
    await page.getByRole("button", { name: "Save beat, 0", exact: true }).nth(0).click();
    await expect(page.getByRole("button", { name: "Save beat, 1", exact: true }).nth(0)).toBeVisible(); // s8-visible-1
  });
  await test.step("s9: Reload the feed to verify Like and Save both persisted", async () => {
    await page.goto("/");
    await expect(page.getByText("Lucid Mirage #219", { exact: true })).toBeVisible(); // s9-visible-1
    await expect(page.getByRole("button", { name: "Like beat, 1", exact: true }).nth(0)).toBeVisible(); // s9-visible-2
    await expect(page.getByRole("button", { name: "Save beat, 1", exact: true }).nth(0)).toBeVisible(); // s9-visible-3
  });
  await test.step("s10: Unsave Lucid Mirage #219 to check Unsave survives reload", async () => {
    await page.getByRole("button", { name: "Save beat, 1", exact: true }).nth(0).click();
    await expect(page.getByRole("button", { name: "Save beat, 0", exact: true }).nth(0)).toBeVisible(); // s10-visible-1
  });
  await test.step("s11: Reload the feed to verify Unsave persisted and Like stayed", async () => {
    await page.goto("/");
    await expect(page.getByText("Lucid Mirage #219", { exact: true })).toBeVisible(); // s11-visible-1
    await expect(page.getByRole("button", { name: "Like beat, 1", exact: true }).nth(0)).toBeVisible(); // s11-visible-2
    await expect(page.getByRole("button", { name: "Save beat, 0", exact: true }).nth(0)).toBeVisible(); // s11-visible-3
  });
});
