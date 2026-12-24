// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-email-verify-mobile
// Trace hash: sha256:d20493a8047f670d917ff4df774add6ab70de40bc325c5d15b7bf0a119d18121
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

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
  await test.step("s2: Sign up as producer", async () => {
    await page.getByRole("link", { name: "Sign up", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s4", async () => {
    await page.getByText("Username", { exact: true }).fill("Arjun Verify");
  });
  await test.step("s5", async () => {
    await page.getByRole("textbox", { name: "Username", exact: true }).fill("arjunverify1798054518");
  });
  await test.step("s6", async () => {
    await page.getByRole("textbox", { name: "Phone", exact: true }).fill("arjun.verify.1798054518@gmail.com");
  });
  await test.step("s7", async () => {
    await page.getByRole("textbox", { name: "Username", exact: true }).fill("arjunv1798054518");
  });
  await test.step("s8", async () => {
    await page.keyboard.press("Control+a");
  });
  await test.step("s9", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s10", async () => {
    await page.getByRole("textbox", { name: "Phone", exact: true }).click();
  });
  await test.step("s11", async () => {
    await page.getByRole("textbox", { name: "Email", exact: true }).fill("arjun.verify.1798054518@gmail.com");
  });
  await test.step("s12", async () => {
    await page.getByRole("textbox", { name: "Phone", exact: true }).click();
  });
  await test.step("s13", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s14", async () => {
    await page.getByRole("textbox", { name: "Phone", exact: true }).click();
  });
  await test.step("s15", async () => {
    await page.keyboard.press("End");
  });
  await test.step("s16", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s17", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s18", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s19", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s20", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s21", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s22", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s23", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s24", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s25", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s26", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s27", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s28", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s29", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s30", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s31", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s32", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s33", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s34", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s35", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s36", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s37", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s38", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s39", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s40", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s41", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s42", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s43", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s44", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s45", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s46", async () => {
    await page.getByRole("textbox", { name: "Username", exact: true }).fill("arjunv1798054518");
  });
  await test.step("s47", async () => {
    await page.getByRole("textbox", { name: "Phone", exact: true }).click();
  });
  await test.step("s48", async () => {
    await page.keyboard.press("End");
  });
  await test.step("s49", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s50", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s51", async () => {
    await page.getByText("Confirm password", { exact: true }).fill("VerifyPass!234");
  });
  await test.step("s52: Create my producer account", async () => {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  });
  await test.step("s53", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s54", async () => {
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Arjun Verify");
  });
  await test.step("s55", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s56", async () => {
    await page.goto("/signup");
  });
  await test.step("s57", async () => {
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Arjun Verify");
  });
  await test.step("s58", async () => {
    await page.getByRole("textbox", { name: "Username", exact: true }).fill("arjunv1798054518");
  });
  await test.step("s59", async () => {
    await page.getByText("Email", { exact: true }).fill("arjun.verify.1798054518@gmail.com");
  });
  await test.step("s60", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s61", async () => {
    await page.getByLabel("Password", { exact: true }).fill("VerifyPass!234");
  });
  await test.step("s62", async () => {
    await page.getByLabel("Confirm password", { exact: true }).fill("VerifyPass!234");
  });
  await test.step("s63: Create my producer account", async () => {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  });
  await test.step("s64: Sign up as a producer", async () => {
    await page.getByRole("button", { name: "Producer Upload beats, track stats, negotiate offers.", exact: true }).click();
  });
  await test.step("s65: Create account", async () => {
    await page.getByRole("button", { name: "Create account", exact: true }).click();
  });
  await test.step("s66", async () => {
    await page.goto("/signup");
  });
  await test.step("s67", async () => {
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Arjun Verify");
  });
  await test.step("s68", async () => {
    await page.getByRole("textbox", { name: "Username", exact: true }).fill("arjunv1798054518");
  });
  await test.step("s69", async () => {
    await page.getByText("Email", { exact: true }).fill("arjun.verify.1798054518@gmail.com");
  });
  await test.step("s70", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s71", async () => {
    await page.getByLabel("Password", { exact: true }).fill("VerifyPass!234");
  });
  await test.step("s72", async () => {
    await page.getByLabel("Confirm password", { exact: true }).fill("VerifyPass!234");
  });
  await test.step("s73", async () => {
    await page.getByRole("button", { name: "Continue", exact: true }).click();
  });
  await test.step("s74", async () => {
    await page.getByRole("button", { name: "Producer Upload beats, track stats, negotiate offers.", exact: true }).click();
  });
  await test.step("s75: Create producer account", async () => {
    await page.getByRole("button", { name: "Create account", exact: true }).click();
  });
  await test.step("s76: Resend the verification email", async () => {
    await page.getByRole("button", { name: "Resend email", exact: true }).click();
  });
  await test.step("s77: Open the dev verification link", async () => {
    await page.getByRole("link", { name: "http://localhost:3000/verify-email?token=a87e39f14cda7b8ca0cc127c757da224d3b2eb8f42d449cce15e2c43f48789c8", exact: true }).click();
    await expect(page).toHaveURL(/^[^:]+:\/\/[^/]+\/(#.*)?$/); // s77-url-1
    await expect(page.getByText("For You", { exact: true })).toBeVisible(); // s77-visible-2
  });
});
