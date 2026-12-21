// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: amelie-foryou-browse
// Trace hash: sha256:5af611b82092df672f0cbc68879cbae64bfbb20240220681052ab2a0e07a0bdc
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

test.use({
  ...devices["Pixel 7"],
  locale: "fr-FR",
  colorScheme: "dark",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

/** A bug written as a test: reported while it is there, without stopping the path; reported again once fixed. */
async function knownBug(id: string, check: () => Promise<void>): Promise<void> {
  try {
    await check();
  } catch {
    test.info().annotations.push({ type: "known bug", description: `${id} is still there` });
    return;
  }
  test.info().annotations.push({ type: "bug fixed", description: `${id} now holds: record it as held in the trace` });
}

test("amelie: Understand the main offer and compare the options before deciding.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: sign in to my new unverified account", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill("for-you-unverified-amelie@example.com");
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill("Sup3rSecret!pass");
  });
  await test.step("s5: log in with the account I just created", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.waitForTimeout(900);
  });
  await test.step("s6", async () => {
    await page.goto("/verify-pending");
  });
  await test.step("s7: I want to browse the feed without verifying email yet", async () => {
    await page.getByRole("link", { name: "Continue browsing without verifying", exact: true }).click();
  });
  await test.step("s8: like this trap beat", async () => {
    await page.getByRole("button", { name: /^Like beat, / }).click();
  });
  await test.step("s9: save this beat", async () => {
    await page.getByRole("button", { name: /^Save beat, / }).click();
    await expect(page.getByText("Verify your email to buy licenses.", { exact: true })).toBeVisible(); // s9-visible-1
    // Known bug s9-visible-2: this check was false when the path was recorded.
    await knownBug("s9-visible-2", async () => {
      await expect(page.getByText("Not interested", { exact: true })).toBeVisible({ timeout: 2000 });
    });
    await expect(page.getByRole("button", { name: /^Like beat, / })).toBeVisible(); // s9-visible-3
    await expect(page.getByRole("button", { name: /^Save beat, / })).toBeVisible(); // s9-visible-4
  });
  await test.step("s10: next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s11: immediately skip this beat in under 3 seconds", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s12: next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s13: next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s14: skip this beat in under 3 seconds", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
    await expect(page.getByRole("button", { name: "For You", exact: true })).toBeVisible(); // s14-visible-1
    await expect(page.getByText("Verify your email to buy licenses.", { exact: true })).toBeVisible(); // s14-visible-2
    await expect(page).toHaveURL(/^[^:]+:\/\/[^/]+\/(#.*)?$/); // s14-url-3
  });
});
