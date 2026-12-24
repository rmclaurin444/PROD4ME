// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-offers-respond
// Trace hash: sha256:9afe02cdfe973b7887849a5464257770a241503f37b4d9f49fc2da503b9c8bde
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
  await test.step("s7: go to dashboard offers", async () => {
    await page.getByRole("button", { name: "Dashboard 9+", exact: true }).click();
  });
  await test.step("s8: jump to offers", async () => {
    await page.getByRole("button", { name: "Jump to the offers section", exact: true }).click();
  });
  await test.step("s9: open counter form", async () => {
    await page.getByRole("button", { name: "COUNTER", exact: true }).nth(0).click();
  });
  await test.step("s10", async () => {
    await page.getByRole("textbox", { name: "Counter amount", exact: true }).fill("0.25");
  });
  await test.step("s11", async () => {
    await page.getByRole("textbox", { name: "Counter amount", exact: true }).fill("0.75");
  });
  await test.step("s12", async () => {
    await page.getByRole("textbox", { name: "Counter amount", exact: true }).fill("28");
  });
  await test.step("s13: send counter of", async () => {
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
  });
  await test.step("s14", async () => {
    await page.getByRole("button", { name: "COUNTER", exact: true }).nth(0).click();
  });
  await test.step("s15", async () => {
    await page.getByRole("textbox", { name: "Counter amount", exact: true }).fill("28");
  });
  await test.step("s16", async () => {
    await page.getByRole("textbox", { name: "Message (optional)", exact: true }).fill("Meet me at .");
  });
  await test.step("s17: send counter", async () => {
    await page.getByRole("button", { name: "Send counter", exact: true }).click();
  });
  await test.step("s18: accept Benji's offer", async () => {
    await page.getByRole("button", { name: "ACCEPT", exact: true }).nth(0).click();
  });
  await test.step("s19", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s20: decline Aria's low offer", async () => {
    await page.getByRole("button", { name: "DECLINE", exact: true }).click();
  });
  await test.step("s21", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s22", async () => {
    await page.getByRole("button", { name: "Closed", exact: true }).click();
    await expect(page.getByText("DECLINED", { exact: true }).nth(0)).toBeVisible(); // s22-visible-1
    await expect(page.getByText("EXPIRED", { exact: true })).toBeVisible(); // s22-visible-2
  });
});
