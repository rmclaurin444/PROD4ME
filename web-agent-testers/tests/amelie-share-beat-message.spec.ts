// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: amelie-share-beat-message
// Trace hash: sha256:a405fc20a2b08f1d9edafdf41691b396407c5c70772715a6f24c11ec68b785ae
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_TARGET_AMELIE_EMAIL=... WAT_TARGET_AMELIE_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator } from "@playwright/test";

test.use({
  ...devices["Pixel 7"],
  locale: "fr-FR",
  colorScheme: "dark",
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

test("amelie: Understand the main offer and compare the options before deciding.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.goto("/login");
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_TARGET_AMELIE_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_TARGET_AMELIE_PASSWORD"));
  });
  await test.step("s5", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s6", async () => {
    await scrollArea(page.getByRole("button", { name: "Follow dev_producer_5", exact: true }).nth(0), "down");
  });
  await test.step("s7", async () => {
    await scrollArea(page.getByRole("button", { name: "Follow dev_producer_13", exact: true }), "down");
  });
  await test.step("s8", async () => {
    await scrollArea(page.getByText("D6", { exact: true }), "up");
  });
  await test.step("s9: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s10: Partager un beat", async () => {
    await page.getByRole("button", { name: "Share beat, 0", exact: true }).nth(0).click();
  });
  await test.step("s11: Envoyer le beat dans un message", async () => {
    await page.getByRole("button", { name: "Send in a message", exact: true }).click();
  });
  await test.step("s12: Envoyer le beat a la conversation recente", async () => {
    await page.getByRole("button", { name: "TO watp_tom", exact: true }).click();
  });
  await test.step("s13: Ajouter une note", async () => {
    await page.getByRole("textbox", { name: "Note (optional)", exact: true }).fill("Regarde ce beat");
  });
  await test.step("s14: Envoyer le beat", async () => {
    await page.getByRole("button", { name: "SEND", exact: true }).click();
  });
  await test.step("s15: Aller dans la boite de reception", async () => {
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  });
  await test.step("s16: Ouvrir Inbox", async () => {
    await page.getByRole("button", { name: "Inbox", exact: true }).click();
  });
  await test.step("s17: Voir la liste des messages", async () => {
    await page.getByRole("button", { name: "Messages", exact: true }).click();
  });
  await test.step("s18: Ouvrir la conversation avec le beat partage", async () => {
    await page.getByRole("button", { name: "TO watp_tom now You: Regarde ce beat", exact: true }).click();
    await expect(page.getByText("Regarde ce beat", { exact: true })).toBeVisible(); // s18-visible-1
    await expect(page.getByText("Wild Circuit #73", { exact: true })).toBeVisible(); // s18-visible-2
  });
});
