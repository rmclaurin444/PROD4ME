// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-bank-update-button
// Trace hash: sha256:1730e31d2244f3e722b3b34f967257af8ee0942d86463ee4eb83446a692be465
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_REC_PRODUCER_EMAIL=... WAT_REC_PRODUCER_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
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
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_REC_PRODUCER_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_REC_PRODUCER_PASSWORD"));
  });
  await test.step("s5", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s6", async () => {
    await page.goto("/?view=dashboard");
  });
  await test.step("s7: change the bank account for payouts", async () => {
    await page.getByRole("button", { name: "Change bank account", exact: true }).click();
  });
  await test.step("s8", async () => {
    await page.goBack();
  });
  await test.step("s9: update the bank details for payouts", async () => {
    await page.getByRole("button", { name: "Update details", exact: true }).click();
    await expect(page.getByText("You're using a test account with test data.", { exact: true })).toBeVisible(); // s9-visible-1
  });
  await test.step("s10", async () => {
    await page.goBack();
  });
  await test.step("s11: change the bank account for payouts", async () => {
    await page.getByRole("button", { name: "Change bank account", exact: true }).click();
    await expect(page.getByText("You're using a test account with test data.", { exact: true })).toBeVisible(); // s11-visible-1
  });
  await test.step("s12", async () => {
    await page.goBack();
  });
});
