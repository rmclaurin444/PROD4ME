// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-profile-ines-own-edit
// Trace hash: sha256:1597479b069d4a8e73e4cc455553da495f59e90ae065919cd963a39e2ffc18a9
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_INES_EMAIL=... WAT_PROFILE_INES_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator } from "@playwright/test";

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

/** Scrolls as a mouse wheel or a swipe over the element does: the nearest box around it (itself first) that can still scroll that way, else the page. */
async function scrollArea(target: Locator, direction: "up" | "down" | "left" | "right"): Promise<void> {
  await target.evaluate((el, direction) => {
    const down = direction === "down" || direction === "right";
    const y = direction === "up" || direction === "down";
    const doc = el.ownerDocument;
    for (let box: Element | null = el; box && box !== doc.scrollingElement && box !== doc.body; box = box.parentElement) {
      const s = getComputedStyle(box);
      const room = y ? box.scrollHeight - box.clientHeight : box.scrollWidth - box.clientWidth;
      const at = y ? box.scrollTop : box.scrollLeft;
      if (!/auto|scroll|overlay/.test(y ? s.overflowY : s.overflowX) || room < 1 || (down ? at >= room - 1 : at <= 0)) continue;
      const step = Math.round((y ? box.clientHeight : box.clientWidth) * 0.6) * (down ? 1 : -1);
      box.scrollBy({ left: y ? 0 : step, top: y ? step : 0, behavior: "instant" });
      return;
    }
    const view = doc.defaultView as Window;
    const step = Math.round((y ? view.innerHeight : view.innerWidth) * 0.6) * (down ? 1 : -1);
    view.scrollBy({ left: y ? 0 : step, top: y ? step : 0, behavior: "instant" });
  }, direction);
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
  await test.step("s9: Abrir mi perfil", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  });
  await test.step("s10: Editar mi perfil", async () => {
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
  });
  await test.step("s11: Escribir un borrador y cancelar", async () => {
    await page.getByRole("textbox", { name: "Profile bio", exact: true }).fill("Cambio que voy a cancelar");
  });
  await test.step("s12: Cancelar la edición", async () => {
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByText("Owner test profile for Ines Profile Owner. Initial bio.", { exact: true })).toBeVisible(); // s12-visible-1
  });
  await test.step("s13: Editar mi perfil", async () => {
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
  });
  await test.step("s14: Cambiar mi biografía", async () => {
    await page.getByRole("textbox", { name: "Profile bio", exact: true }).fill("Profesora de música en Madrid. Preparo mis clases con beats de trap y lofi. 🎧");
  });
  await test.step("s15: Ver los temas y guardar", async () => {
    await scrollArea(page.getByRole("heading", { name: "Edit Profile", exact: true }), "down");
  });
  await test.step("s16: Elegir tema coral", async () => {
    await page.getByRole("button", { name: "coral", exact: true }).click();
  });
  await test.step("s17", async () => {
    await scrollArea(page.getByRole("textbox", { name: "Profile bio", exact: true }), "down");
  });
  await test.step("s18: Guardar cambios del perfil", async () => {
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
    await expect(page.getByText("Profesora de música en Madrid. Preparo mis clases con beats de trap y lofi. 🎧", { exact: true })).toBeVisible(); // s18-visible-1
  });
  await test.step("s19: Recargar mi perfil para comprobar que se guardó", async () => {
    await page.goto("/");
  });
  await test.step("s20: Abrir mi perfil tras recargar", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  });
  await test.step("s21: Ver mis pestañas de Beats y Playlists", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s22: Ver mis playlists", async () => {
    await page.getByRole("button", { name: "Playlists", exact: true }).click();
  });
  await test.step("s23: Reabrir Editar perfil", async () => {
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
  });
  await test.step("s24", async () => {
    await scrollArea(page.getByRole("heading", { name: "Edit Profile", exact: true }), "down");
  });
});
