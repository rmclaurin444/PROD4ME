// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-ines-producer-dashboard-offers
// Trace hash: sha256:7f118ea6e93606f333abd3e231d6c1bc90eb4a6e3a456bf388e3c3427d94da04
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
    await page.goto("/login");
  });
  await test.step("s2", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_INES_EMAIL"));
  });
  await test.step("s3", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_INES_PASSWORD"));
  });
  await test.step("s4", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible(); // s4-visible-1
  });
  await test.step("s5: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s6: Abrir el panel de productora", async () => {
    await page.getByRole("button", { name: "Dashboard 9+", exact: true }).click();
  });
  await test.step("s7: Ver estadisticas y ofertas del panel", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s8: Ver todas las ofertas pendientes", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s9", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s10", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s11", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s12", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s13", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s14: Probar filtro Completed", async () => {
    await page.getByRole("button", { name: "Completed", exact: true }).click();
  });
  await test.step("s15: Probar filtro Closed", async () => {
    await page.getByRole("button", { name: "Closed", exact: true }).click();
  });
  await test.step("s16: Volver a ofertas pendientes", async () => {
    await page.getByRole("button", { name: "Waiting", exact: true }).click();
  });
  await test.step("s17: Aceptar la oferta de Cleo Hart", async () => {
    await page.getByRole("button", { name: "ACCEPT", exact: true }).nth(0).click();
    await expect(page.getByText("AWAITING PAYMENT", { exact: true }).nth(0)).toBeVisible(); // s17-visible-1
  });
  await test.step("s18", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s19: Contraoferta a Benji Cole", async () => {
    await page.getByRole("button", { name: "COUNTER", exact: true }).nth(0).click();
  });
  await test.step("s20: Probar contador mayor que el precio de lista", async () => {
    await page.getByRole("textbox", { name: "Counter amount", exact: true }).fill("999");
  });
  await test.step("s21: Enviar contraoferta invalida de 999", async () => {
    await page.getByRole("button", { name: "Send counter", exact: true }).click();
    // Known bug s21-visible-1: this check was false when the path was recorded.
    await knownBug("s21-visible-1", async () => {
      await expect(page.getByText("Counter amount is too high", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
  await test.step("s22", async () => {
    await page.getByRole("textbox", { name: "Counter amount", exact: true }).fill("20");
  });
  await test.step("s23", async () => {
    await page.getByRole("textbox", { name: "Message (optional)", exact: true }).fill("¿Te parece bien 20?");
  });
  await test.step("s24: Enviar contraoferta valida de 20", async () => {
    await page.getByRole("button", { name: "Send counter", exact: true }).click();
  });
  await test.step("s25: Rechazar la oferta de Aria Stone", async () => {
    await page.getByRole("button", { name: "DECLINE", exact: true }).click();
  });
  await test.step("s26", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s27: Verificar que la oferta rechazada pasa a Closed", async () => {
    await page.getByRole("button", { name: "Closed", exact: true }).click();
  });
  await test.step("s28", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s29: Usar el boton Jump to offers", async () => {
    await page.getByRole("button", { name: "Jump to the offers section", exact: true }).click();
  });
  await test.step("s30", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s31", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
    await expect(page.getByText("Total streams", { exact: true })).toBeVisible(); // s31-visible-1
  });
  await test.step("s32: Abrir la configuracion de pagos con Stripe", async () => {
    await page.getByRole("button", { name: "Set up payouts", exact: true }).click();
  });
  await test.step("s33: Volver sin introducir datos personales en Stripe", async () => {
    await page.goBack();
    // Known bug s33-visible-1: this check was false when the path was recorded.
    await knownBug("s33-visible-1", async () => {
      await expect(page.getByText("PRODUCER DASHBOARD", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
});
