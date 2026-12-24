// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-dashboard-offers
// Trace hash: sha256:274294bcbb70c492c4422ce27506b1378728a5dbdb0260dc1c11a643acea7afc
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_ARJUN_EMAIL=... WAT_PROFILE_ARJUN_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Galaxy S24"],
  locale: "en-IN",
  contrast: "more",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

/** A value given at replay time, never stored in the test. */
function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
}

test("arjun: Reach the main action of the site as fast as possible and report what slows him down.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/login");
  });
  await test.step("s2: my email", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_ARJUN_EMAIL"));
  });
  await test.step("s3: my password", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s4: log in", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Dashboard", { exact: true })).toBeVisible(); // s4-visible-1
  });
  await test.step("s5: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s6: handle offer requests", async () => {
    await page.getByRole("button", { name: "9+ Dashboard", exact: true }).click();
  });
  await test.step("s7", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s8", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s9: counter the 30 dollar offer", async () => {
    await page.getByRole("button", { name: "COUNTER", exact: true }).nth(0).click();
  });
  await test.step("s10", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s11: counter zero", async () => {
    await page.getByRole("textbox", { name: "Counter amount", exact: true }).fill("0");
  });
  await test.step("s12", async () => {
    await page.getByRole("textbox", { name: "Message (optional)", exact: true }).click();
  });
  await test.step("s13: try a high counter", async () => {
    await page.getByRole("textbox", { name: "Counter amount", exact: true }).fill("999");
  });
  await test.step("s14", async () => {
    await page.getByRole("button", { name: "Send counter", exact: true }).click();
  });
  await test.step("s15: a bit over listing", async () => {
    await page.getByRole("textbox", { name: "Counter amount", exact: true }).fill("50");
  });
  await test.step("s16", async () => {
    await page.getByRole("button", { name: "Send counter", exact: true }).click();
  });
  await test.step("s17: counter at 35", async () => {
    await page.getByRole("textbox", { name: "Counter amount", exact: true }).fill("35");
  });
  await test.step("s18", async () => {
    await page.getByRole("textbox", { name: "Message (optional)", exact: true }).fill("Can do 35, stems included");
  });
  await test.step("s19: send counter", async () => {
    await page.getByRole("button", { name: "Send counter", exact: true }).click();
  });
  await test.step("s20: accept Aria's offer", async () => {
    await page.getByRole("button", { name: "ACCEPT", exact: true }).nth(1).click();
  });
  await test.step("s21: decline the low ball offer", async () => {
    await page.getByRole("button", { name: "DECLINE", exact: true }).click();
  });
  await test.step("s22", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s23: check my declined offers", async () => {
    await page.getByRole("button", { name: "Closed", exact: true }).click();
  });
});
