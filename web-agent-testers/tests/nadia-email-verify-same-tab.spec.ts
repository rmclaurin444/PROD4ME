// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-email-verify-same-tab
// Trace hash: sha256:77a0ca719628251097c79f5ea5c61a01a94127033b5d931f5cb57488dbd27c03
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

test("nadia: Understand what the site offers and its price, then do the main action end to end.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.goto("/signup");
  });
  await test.step("s3", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s4", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s5", async () => {
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Nadia Verify");
  });
  await test.step("s6", async () => {
    await page.getByRole("textbox", { name: "Username", exact: true }).fill("nadiaverify1798072525");
  });
  await test.step("s7", async () => {
    await page.getByRole("textbox", { name: "Username", exact: true }).fill("nadiav8072525");
  });
  await test.step("s8", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s9", async () => {
    await page.getByText("Email", { exact: true }).fill("nadia.verify.1798072525@gmail.com");
  });
  await test.step("s10", async () => {
    await page.getByRole("textbox", { name: "Email", exact: true }).fill("nadia.verify.1798072525@gmail.com");
  });
  await test.step("s11", async () => {
    await page.getByLabel("Password", { exact: true }).fill("MadeUpPass!2026");
  });
  await test.step("s12", async () => {
    await page.getByLabel("Confirm password", { exact: true }).fill("MadeUpPass!2026");
  });
  await test.step("s13", async () => {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  });
  await test.step("s14", async () => {
    await page.getByRole("button", { name: "Producer Upload beats, track stats, negotiate offers.", exact: true }).click();
  });
  await test.step("s15", async () => {
    await page.getByRole("button", { name: "Create account", exact: true }).click();
  });
  await test.step("s16", async () => {
    await page.getByRole("button", { name: "Resend email", exact: true }).click();
  });
  await test.step("s17", async () => {
    await page.getByRole("link", { name: "http://localhost:3000/verify-email?token=caf7311df0bc6af14b8d9ff2ab031c8b91b0d98e9b5bfe8cd4b926cc083f5f5e", exact: true }).click();
  });
});
