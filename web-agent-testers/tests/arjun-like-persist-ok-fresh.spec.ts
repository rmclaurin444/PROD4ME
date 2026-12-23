// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-like-persist-ok-fresh
// Trace hash: sha256:b49345045ded8387e6a0f8b0dab5a5c609a5aa3d2528fd5d6292b4c07cd5c79c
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
    await expect(page.getByText("Silent Sermon #43", { exact: true })).toBeVisible(); // s6-visible-1
  });
  await test.step("s7: like Silent Sermon #43 and leave it liked", async () => {
    await page.getByRole("button", { name: "Like beat, 0", exact: true }).nth(0).click();
    await expect(page.getByRole("button", { name: "Like beat, 1", exact: true })).toBeVisible(); // s7-visible-1
  });
  await test.step("s8: also save the beat to check Save persistence", async () => {
    await page.getByRole("button", { name: "Save beat, 0", exact: true }).nth(0).click();
    await expect(page.getByRole("button", { name: "Save beat, 1", exact: true })).toBeVisible(); // s8-visible-1
  });
});
