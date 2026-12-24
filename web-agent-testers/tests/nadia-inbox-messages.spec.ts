// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-inbox-messages
// Trace hash: sha256:91dafba646bff5fe5b27f9574ea6512ec1afb8d5efbacaa4e22f9047235b839c
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_NADIA_EMAIL=... WAT_PROFILE_NADIA_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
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
  await test.step("s2: sign in as producer", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_NADIA_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_NADIA_PASSWORD"));
  });
  await test.step("s5: sign in", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Open PROD4ME", { exact: true })).toBeVisible(); // s5-visible-1
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: open inbox", async () => {
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  });
  await test.step("s8: open inbox", async () => {
    await page.getByRole("button", { name: "Inbox", exact: true }).click();
  });
  await test.step("s9", async () => {
    await page.getByRole("button", { name: "Messages", exact: true }).click();
  });
  await test.step("s10: open Aria conversation", async () => {
    await page.getByRole("button", { name: "AS wx_aria 1h Is the exclusive still open?", exact: true }).click();
  });
  await test.step("s11", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s12: reply to Aria", async () => {
    await page.getByRole("textbox", { name: "Write a message", exact: true }).fill("Sounds good, I will confirm by Friday.");
  });
  await test.step("s13: send with Enter", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("Sounds good, I will confirm by Friday.", { exact: true })).toBeVisible(); // s13-visible-1
  });
  await test.step("s14", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s15: back to message list", async () => {
    await page.getByRole("button", { name: "Back to conversations", exact: true }).click();
    await expect(page.getByText("You: Sounds good, I will confirm by Friday.", { exact: true })).toBeVisible(); // s15-visible-1
  });
});
