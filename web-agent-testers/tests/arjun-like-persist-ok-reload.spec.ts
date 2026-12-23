// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-like-persist-ok-reload
// Trace hash: sha256:1c6e41f7f784d002b5fa1740a1be796ecebf430a51ca4e6e0e9c44330c4b3ea1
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
  await test.step("s2: sign in to test likes", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_TARGET_ARJUN_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_TARGET_ARJUN_PASSWORD"));
  });
  await test.step("s5: log in as arjun", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Open PROD4ME", { exact: true })).toBeVisible(); // s5-visible-1
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
    await expect(page.getByText("Velvet Vice #461", { exact: true })).toBeVisible(); // s6-visible-1
  });
  await test.step("s7: like Velvet Vice #461", async () => {
    await page.getByRole("button", { name: "Like beat, 0", exact: true }).nth(0).click();
    await expect(page.getByRole("button", { name: "Like beat, 1", exact: true })).toBeVisible(); // s7-visible-1
  });
  await test.step("s8: reload immediately to check the like persists", async () => {
    await page.goto("/");
    await expect(page.getByText("Velvet Vice #461", { exact: true })).toBeVisible(); // s8-visible-1
    await expect(page.getByRole("button", { name: "Like beat, 1", exact: true })).toBeVisible(); // s8-visible-2
  });
  await test.step("s9: unlike Velvet Vice #461", async () => {
    await page.getByRole("button", { name: "Like beat, 1", exact: true }).click();
    await expect(page.getByRole("button", { name: "Like beat, 0", exact: true }).nth(0)).toBeVisible(); // s9-visible-1
  });
  await test.step("s10: reload again to check it stays unliked", async () => {
    await page.goto("/");
    await expect(page.getByText("Velvet Vice #461", { exact: true })).toBeVisible(); // s10-visible-1
    await expect(page.getByRole("button", { name: "Like beat, 0", exact: true }).nth(0)).toBeVisible(); // s10-visible-2
  });
});
