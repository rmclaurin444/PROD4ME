// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-ines-producer-notifications
// Trace hash: sha256:33c83427e68e50479a8d4d5deb25c3d546a2b8f97f1fce80dbbaadbfb38b2435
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
  await test.step("s6: Abrir Dashboard para entrar a Inbox", async () => {
    await page.getByRole("button").nth(3).click();
  });
  await test.step("s7: Abrir Inbox", async () => {
    await page.getByRole("button", { name: "Inbox 9+", exact: true }).click();
  });
  await test.step("s8: Ver el resto de notificaciones", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s9: Abrir notificacion de Aria Stone", async () => {
    await page.getByRole("button", { name: "Aria Stone shared ines owner Beat 1. 1h", exact: true }).click();
  });
  await test.step("s10: Volver al Inbox tras abrir la notificacion", async () => {
    await page.goBack();
  });
  await test.step("s11: Volver al panel para seguir con Inbox", async () => {
    await page.getByRole("button", { name: "Dashboard 3", exact: true }).click();
  });
  await test.step("s12", async () => {
    await page.getByRole("button", { name: "Inbox 3", exact: true }).click();
  });
  await test.step("s13: Abrir notificacion de nuevos seguidores", async () => {
    await page.getByRole("button", { name: "Aria Stone and Benji Cole started following you. 1h", exact: true }).click();
  });
  await test.step("s14: Volver a Inbox", async () => {
    await page.getByRole("button", { name: "Inbox 3", exact: true }).click();
  });
  await test.step("s15: Abrir notificacion de comentario", async () => {
    await page.getByRole("button", { name: "Dex Rivers commented on ines owner Beat 1. 1h", exact: true }).click();
  });
  await test.step("s16", async () => {
    await page.getByRole("button", { name: "Dashboard 3", exact: true }).click();
  });
  await test.step("s17", async () => {
    await page.getByText("$30", { exact: true }).click();
  });
  await test.step("s18: Abrir notificacion de beat guardado", async () => {
    await page.getByText("Expires in 48h", { exact: true }).nth(1).click();
  });
  await test.step("s19", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s20: Abrir Inbox de nuevo", async () => {
    await page.getByRole("button", { name: "Inbox 3", exact: true }).click();
  });
  await test.step("s21: Abrir notificacion de Cleo Hart guardo el beat", async () => {
    await page.getByRole("button", { name: "Cleo Hart saved ines owner Beat 1. 1h", exact: true }).click();
  });
  await test.step("s22", async () => {
    await page.getByRole("button", { name: "Dashboard 3", exact: true }).click();
  });
  await test.step("s23", async () => {
    await page.getByRole("button", { name: "Inbox 3", exact: true }).click();
  });
  await test.step("s24", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s25: Abrir notificacion de me gusta", async () => {
    await page.getByRole("button", { name: "Benji Cole and Aria Stone liked ines owner Beat 1. 1h", exact: true }).click();
  });
  await test.step("s26", async () => {
    await page.getByRole("button", { name: "Dashboard 3", exact: true }).click();
  });
  await test.step("s27", async () => {
    await page.getByRole("button", { name: "Inbox 3", exact: true }).click();
  });
  await test.step("s28", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s29: Abrir notificacion de licencia gratuita reclamada", async () => {
    await page.getByRole("button", { name: "Someone claimed a free license for ines owner Beat 1. 3h", exact: true }).click();
  });
  await test.step("s30", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s31", async () => {
    await page.getByRole("button", { name: "Inbox 3", exact: true }).click();
  });
  await test.step("s32", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s33: Abrir notificacion de licencia gratuita", async () => {
    await page.getByRole("button", { name: "Someone claimed a free license for ines owner Beat 1. 3h", exact: true }).click();
  });
  await test.step("s34", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s35", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s36", async () => {
    await page.getByRole("button", { name: "Inbox 3", exact: true }).click();
  });
  await test.step("s37", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s38: Abrir notificacion de licencia gratuita reclamada", async () => {
    await page.getByRole("button", { name: "Someone claimed a free license for ines owner Beat 1. 3h", exact: true }).click();
  });
  await test.step("s39", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s40", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s41", async () => {
    await page.getByRole("button", { name: "Inbox 3", exact: true }).click();
  });
  await test.step("s42", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s43: Abrir notificacion de contraoferta aceptada", async () => {
    await page.getByRole("button", { name: "Benji Cole accepted your counter on ines owner Beat 2 — awaiting payment. 3h", exact: true }).click();
  });
  await test.step("s44", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s45", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s46", async () => {
    await page.getByRole("button", { name: "Inbox 3", exact: true }).click();
  });
  await test.step("s47", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s48: Abrir notificacion de pago de Aria Stone", async () => {
    await page.getByRole("button", { name: "Aria Stone paid $36 for ines owner Beat 2. 9h", exact: true }).click();
  });
  await test.step("s49", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s50", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s51", async () => {
    await page.getByRole("button", { name: "Inbox 3", exact: true }).click();
  });
  await test.step("s52", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s53: Abrir notificacion de contraoferta rechazada", async () => {
    await page.getByRole("button", { name: "Cleo Hart declined your counter on ines owner Beat 1. 13h", exact: true }).click();
  });
  await test.step("s54", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s55", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s56", async () => {
    await page.getByRole("button", { name: "Inbox 3", exact: true }).click();
  });
  await test.step("s57", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s58: Abrir notificacion de transferencia bancaria", async () => {
    await page.getByRole("button", { name: "$20 is on its way to your bank ending in 4242. 17h", exact: true }).click();
    await expect(page.getByText("Your playlists · 1", { exact: true })).toBeVisible(); // s58-visible-1
  });
});
