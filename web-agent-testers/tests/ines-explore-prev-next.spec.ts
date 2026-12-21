// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-explore-prev-next
// Trace hash: sha256:8516b664efd9c3a209c9d02898247826ce451c6e2acea4a857e02c0bdeff635c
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
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s3", async () => {
    await page.waitForTimeout(20);
  });
  await test.step("s4", async () => {
    await page.waitForTimeout(20);
  });
  await test.step("s5", async () => {
    await page.getByRole("button", { name: "Previous beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s6", async () => {
    await page.keyboard.press("ArrowUp");
    await page.waitForTimeout(650);
  });
  await test.step("s7", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s8", async () => {
    await page.getByRole("button", { name: "Mute beat", exact: true }).click();
  });
  await test.step("s9", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s10", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s11", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s12", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s13", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s14", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s15", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s16", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s17", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s18", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s19", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s20", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s21", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s22", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s23", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s24", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s25", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s26", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s27", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s28", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s29", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s30", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s31", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s32", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s33", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s34", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s35", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s36", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s37", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
  await test.step("s38", async () => {
    await page.getByRole("button", { name: "Previous beat", exact: true }).click();
    await page.waitForTimeout(650);
  });
});
