// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-first-page
// Trace hash: sha256:dd27c572a96418dc7ae4e39c38abb009752adcb4931a7f9cbb82c8eb2a353357
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_TRAP_EMAIL=... WAT_TRAP_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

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
  await test.step("s2: I want to sign in to my artist account", async () => {
    await page.goto("/login");
    await page.waitForTimeout(500);
  });
  await test.step("s3: Enter my email", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_TRAP_EMAIL"));
  });
  await test.step("s4: Enter my password", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_TRAP_PASSWORD"));
  });
  await test.step("s5: Log in", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.waitForTimeout(900);
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible(); // s5-visible-1
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: Go to the next beat in my feed", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s8: Go to the next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s9: Go to the next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s10: Go to the next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s11: Go to the next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s12: Go to the next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s13: Go to the next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s14: Go to the next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s15: Go to the next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
    await expect(page.getByText("Beat 10", { exact: true })).toBeVisible(); // s15-visible-2
  });
});
