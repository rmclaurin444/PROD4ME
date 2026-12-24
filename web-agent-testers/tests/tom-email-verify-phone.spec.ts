// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: tom-email-verify-phone
// Trace hash: sha256:2a6cbb484195c2b38fc020dfb12d06ec491a95aecd8e5a07731a21999eac6bb7
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["iPhone SE"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

test("tom: Find out what the site offers and how to get in touch, in under two minutes.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.getByRole("link", { name: "Sign up", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Tom Verify");
  });
  await test.step("s4", async () => {
    await page.getByRole("textbox", { name: "Username", exact: true }).fill("tomverify1798072738");
  });
  await test.step("s5", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s6", async () => {
    await page.getByRole("textbox", { name: "Email", exact: true }).fill("tom.verify.1798072738@gmail.com");
  });
  await test.step("s7", async () => {
    await page.getByLabel("Password", { exact: true }).fill("TomVerifyPass123!");
  });
  await test.step("s8", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s9", async () => {
    await page.getByLabel("Confirm password", { exact: true }).fill("TomVerifyPass123!");
  });
  await test.step("s10", async () => {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  });
  await test.step("s11", async () => {
    await page.getByRole("button", { name: "Producer Upload beats, track stats, negotiate offers.", exact: true }).click();
  });
  await test.step("s12", async () => {
    await page.getByRole("button", { name: "Create account", exact: true }).click();
  });
  await test.step("s13", async () => {
    await page.getByRole("button", { name: "Create account", exact: true }).click();
  });
  await test.step("s14", async () => {
    await page.getByRole("button", { name: "Create account", exact: true }).click();
  });
  await test.step("s15", async () => {
    await page.goto("/login");
  });
  await test.step("s16", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill("tom.verify.1798072738@gmail.com");
  });
  await test.step("s17", async () => {
    await page.getByText("Password", { exact: true }).fill("TomVerifyPass123!");
  });
  await test.step("s18", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s19", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s20", async () => {
    await page.goto("/verify-pending");
  });
  await test.step("s21", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s22", async () => {
    await page.getByRole("button", { name: "Resend email", exact: true }).click();
  });
  await test.step("s23", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s24", async () => {
    await page.getByRole("link", { name: "http://localhost:3000/verify-email?token=645853f7834752ef465a993e017829a04007e8c0b33c5e1122d5d7b60745077c", exact: true }).click();
    await expect(page).toHaveURL(/^[^:]+:\/\/[^/]+\/(#.*)?$/); // s24-url-1
  });
});
