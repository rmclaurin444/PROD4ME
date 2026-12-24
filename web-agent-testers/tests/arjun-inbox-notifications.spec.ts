// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-inbox-notifications
// Trace hash: sha256:3a3508465a563ddbdfb993ac9229ea78e8f573e615529767380882f0b763033b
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
  await test.step("s6: check my inbox", async () => {
    await page.getByRole("button", { name: "9+ Dashboard", exact: true }).click();
  });
  await test.step("s7: open notifications", async () => {
    await page.getByRole("button", { name: "Inbox 9+", exact: true }).click();
  });
  await test.step("s8: open the follow notification", async () => {
    await page.getByRole("button", { name: "Aria Stone and Benji Cole started following you. 1h", exact: true }).click();
  });
  await test.step("s9: back to inbox", async () => {
    await page.getByRole("button", { name: "Inbox 3", exact: true }).click();
  });
  await test.step("s10: open the comment notification", async () => {
    await page.getByRole("button", { name: "Dex Rivers commented on arjun owner Beat 1. 1h", exact: true }).click();
  });
  await test.step("s11: back to my dashboard", async () => {
    await page.getByRole("button", { name: "3 Dashboard", exact: true }).click();
  });
  await test.step("s12", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s13", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s14", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s15", async () => {
    await page.getByRole("button", { name: "Inbox 3", exact: true }).click();
  });
  await test.step("s16", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s17: open the counter-accepted notification", async () => {
    await page.getByRole("button", { name: "Benji Cole accepted your counter on arjun owner Beat 2 — awaiting payment. 3h", exact: true }).click();
  });
});
