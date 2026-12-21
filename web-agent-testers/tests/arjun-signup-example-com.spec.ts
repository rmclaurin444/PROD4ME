// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-signup-example-com
// Trace hash: sha256:676d2f76fc21d85f0c485be45b9ed79d3490a68b74cbd6746f4752b2a752b5a8
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.setTimeout(60000);

test.use({
  ...devices["Galaxy S24"],
  locale: "en-IN",
  contrast: "more",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

test("arjun: Reach the main action of the site as fast as possible and report what slows him down.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.getByRole("link", { name: "Sign up", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Arjun Test");
  });
  await test.step("s4", async () => {
    await page.getByRole("textbox", { name: "Username", exact: true }).fill("arjuntest99");
  });
  await test.step("s5", async () => {
    await page.getByText("Email", { exact: true }).fill("arjun.test@example.com");
  });
  await test.step("s6", async () => {
    await page.getByText("Password", { exact: true }).fill("Passw0rd!xyz1");
  });
  await test.step("s7", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s8", async () => {
    await page.getByRole("textbox", { name: "Username", exact: true }).fill("arj_wat_7731");
  });
  await test.step("s9", async () => {
    await page.getByLabel("Confirm password", { exact: true }).fill("Passw0rd!xyz1");
  });
  await test.step("s10", async () => {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByText("Choose your role", { exact: true })).toBeVisible(); // s10-visible-1
  });
});
