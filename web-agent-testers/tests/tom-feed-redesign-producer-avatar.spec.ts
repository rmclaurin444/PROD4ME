// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: tom-feed-redesign-producer-avatar
// Trace hash: sha256:93eaac9d01226aa25768b85973170f4f990b017f7de618757b84ea0db10caf43
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_TARGET_TOM_EMAIL=... WAT_TARGET_TOM_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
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
  await test.step("s2", async () => {
    await page.goto("/login");
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_TARGET_TOM_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_TARGET_TOM_PASSWORD"));
  });
  await test.step("s5", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Refresh feed", { exact: true })).toBeVisible(); // s5-visible-1
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: Open the producer for this beat", async () => {
    await page.getByRole("button", { name: "dev_producer_3 beat · 2 streams", exact: true }).click();
  });
  await test.step("s8", async () => {
    await page.goto("/u/dev_producer_3");
  });
  await test.step("s9", async () => {
    await page.goBack();
  });
  await test.step("s10", async () => {
    await page.getByRole("button", { name: "Back", exact: true }).click();
  });
  await test.step("s11: Look for producers in search", async () => {
    await page.getByRole("textbox", { name: "Search people", exact: true }).fill("producer");
  });
  await test.step("s12", async () => {
    await page.keyboard.press("Escape");
  });
  await test.step("s13", async () => {
    await page.goto("/");
  });
  await test.step("s14: Open the feed producer's profile to compare their avatar", async () => {
    await page.goto("/?user=dev_producer_5");
    await expect(page.getByText("dev_producer_5", { exact: true })).toBeVisible(); // s14-visible-1
  });
});
