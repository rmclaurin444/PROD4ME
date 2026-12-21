// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-signup-example-com
// Trace hash: sha256:eac907d5ac76c74c6d1a5c25a6c941d3011ddbca7271758e6e4c5b3c8977f5d0
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

test.use({
  ...devices["Desktop Firefox"],
  locale: "es-ES",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

test("ines: Do the main action end to end, and report anything that looks broken or does not respond in Firefox.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.getByRole("link", { name: "Sign up", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Ines Test");
  });
  await test.step("s4", async () => {
    await page.getByRole("textbox", { name: "Username", exact: true }).fill("ines_test14146");
  });
  await test.step("s5", async () => {
    await page.getByText("Email", { exact: true }).fill("ines.test13542@example.com");
  });
  await test.step("s6", async () => {
    await page.getByText("Password", { exact: true }).fill("Sup3rSecret!pass");
  });
  await test.step("s7", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s8", async () => {
    await page.getByLabel("Confirm password", { exact: true }).fill("Sup3rSecret!pass");
  });
  await test.step("s9", async () => {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByText("Choose your role", { exact: true })).toBeVisible(); // s9-visible-1
  });
});
