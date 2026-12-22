// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-profile-ines-edge-not-found
// Trace hash: sha256:aede9e89e25c6a16e25a0ef7d478ab61f2e19509d7552d27ccee5ac03c9cd885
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

/** A bug written as a test: reported while it is there, without stopping the path; reported again once fixed. */
async function knownBug(id: string, check: () => Promise<void>): Promise<void> {
  try {
    await check();
  } catch {
    test.info().annotations.push({ type: "known bug", description: `${id} is still there` });
    return;
  }
  test.info().annotations.push({ type: "bug fixed", description: `${id} now holds: record it as held in the trace` });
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
  await test.step("s8: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s9: Abrir un perfil que no existe", async () => {
    await page.goto("/?user=doesnotexist_wat");
    // Known bug s9-visible-1: this check was false when the path was recorded.
    await knownBug("s9-visible-1", async () => {
      await expect(page.getByText("User not found", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
  await test.step("s10: Cambiar rápidamente entre perfiles", async () => {
    await page.goto("/?user=watt_ines");
  });
  await test.step("s11: Cambiar rápido a otro perfil", async () => {
    await page.goto("/?user=diag_adapt");
  });
  await test.step("s12: Volver rápido atrás", async () => {
    await page.goBack();
    await expect(page.getByText("watt_ines", { exact: true })).toBeVisible(); // s12-visible-1
  });
});
