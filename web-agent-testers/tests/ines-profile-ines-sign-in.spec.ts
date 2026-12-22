// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-profile-ines-sign-in
// Trace hash: sha256:fbe2d2ad9c52329d068e8d748c8492346a6d5ad95541471d567c09077ce1a568
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_INES_EMAIL=... WAT_PROFILE_INES_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Desktop Firefox"],
  locale: "es-ES",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

/** A value given at replay time, never stored in the test. */
function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
}

test("ines: Do the main action end to end, and report anything that looks broken or does not respond in Firefox.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3: Iniciar sesión", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_INES_EMAIL"));
  });
  await test.step("s4: Iniciar sesión", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_INES_PASSWORD"));
  });
  await test.step("s5: Iniciar sesión", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s6", async () => {
    await page.getByRole("link", { name: "Open PROD4ME", exact: true }).click();
  });
  await test.step("s7", async () => {
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
    await expect(page.getByText("Sign out", { exact: true }).nth(0)).toBeVisible(); // s7-visible-1
  });
});
