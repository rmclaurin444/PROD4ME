// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-buy-now-unverified
// Trace hash: sha256:070c903f197d943835885ed8d62882007c2fb4b9661d7fbd665d15148016fc4d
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

async function beatUrlFor(page: import("@playwright/test").Page, title: string): Promise<string> {
  const res = await page.request.get(`/api/beats?title=${encodeURIComponent(title)}`);
  const data = await res.json();
  const id = data.beats?.[0]?.id;
  if (!id) throw new Error(`beat not found: ${title}`);
  return `/?open=beat&id=${id}`;
}

test("arjun: Reach the main action of the site as fast as possible and report what slows him down.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.getByRole("link", { name: "Sign up", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Arjun Two");
  });
  await test.step("s4", async () => {
    await page.getByRole("textbox", { name: "Username", exact: true }).fill("arjuntest77");
  });
  await test.step("s5", async () => {
    await page.getByText("Email", { exact: true }).fill("arjun.two77@gmail.com");
  });
  await test.step("s6", async () => {
    await page.getByText("Password", { exact: true }).fill("Testpass123!");
  });
  await test.step("s7", async () => {
    await page.getByLabel("Confirm password", { exact: true }).fill("Testpass123!");
  });
  await test.step("s8", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s9", async () => {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  });
  await test.step("s10", async () => {
    await page.getByRole("button", { name: "Artist Discover beats, save favorites, link your music.", exact: true }).click();
  });
  await test.step("s11", async () => {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  });
  await test.step("s12", async () => {
    await page.getByRole("button", { name: "Create account", exact: true }).click();
  });
  await test.step("s13", async () => {
    await page.getByRole("link", { name: "Continue browsing without verifying", exact: true }).click();
    await page.waitForURL(u => u.pathname === "/", { timeout: 15000 });
    await page.waitForTimeout(500);
    await page.goto(await beatUrlFor(page, "Rec Beat G5K4"), { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "BUY NOW", exact: true }).waitFor({ timeout: 15000 });
  });
  await test.step("s14", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s15", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s16", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s17", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s18", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s19", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s20: buy now", async () => {
    await page.getByRole("button", { name: "BUY NOW", exact: true }).click();
  });
  await test.step("s21: unverified artist is sent to verify email", async () => {
    await page.waitForURL(u => u.pathname === "/verify-pending", { timeout: 10000 });
    await expect(page.getByText("Verify your email", { exact: true }).first()).toBeVisible();
  });
});
