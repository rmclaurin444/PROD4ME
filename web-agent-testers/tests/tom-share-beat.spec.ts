// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: tom-share-beat
// Trace hash: sha256:55a8ac3e4684595ce124625281bc6e0e8c03684eb2352f3b924ca96480de7717
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_TOM_EMAIL=... WAT_PROFILE_TOM_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["iPhone SE"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

/** A value given at replay time, never stored in the test. */
function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
}

test("tom: Find out what the site offers and how to get in touch, in under two minutes.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: logging into test artist account", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3: open login page", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s4", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_TOM_EMAIL"));
  });
  await test.step("s5", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_TOM_PASSWORD"));
  });
  await test.step("s6: submit login", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s7: find login button under the fold", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s8: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s9: share beat into a message", async () => {
    await page.getByRole("button", { name: "Share beat, 0", exact: true }).nth(0).click();
  });
  await test.step("s10: send beat in message", async () => {
    await page.getByRole("button", { name: "Send in a message", exact: true }).click();
  });
  await test.step("s11: send beat to wx_cleo", async () => {
    await page.getByRole("button", { name: "CH wx_cleo", exact: true }).click();
  });
  await test.step("s12: add note", async () => {
    await page.getByRole("textbox", { name: "Note (optional)", exact: true }).fill("Check this one out");
  });
  await test.step("s13: send beat to wx_cleo", async () => {
    await page.getByRole("button", { name: "SEND", exact: true }).click();
  });
  await test.step("s14: check sent beat in inbox", async () => {
    await page.getByRole("button", { name: "Inbox", exact: true }).click();
  });
  await test.step("s15: open messages", async () => {
    await page.getByRole("button", { name: "Messages 1", exact: true }).click();
  });
  await test.step("s16: see rest of conversations", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s17: open thread with shared beat", async () => {
    await page.getByRole("button", { name: "CH wx_cleo now You: Check this one out", exact: true }).click();
    await expect(page.getByText("Check this one out", { exact: true })).toBeVisible(); // s17-visible-1
  });
});
