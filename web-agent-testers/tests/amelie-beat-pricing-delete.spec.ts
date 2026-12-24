// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: amelie-beat-pricing-delete
// Trace hash: sha256:1bb54c95866f232af7069ea4f623e873a6df1440ba6d76bbc7cbb0c2eefbe045
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_TARGET_AMELIE_EMAIL=... WAT_TARGET_AMELIE_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Dialog, type Locator, type Page } from "@playwright/test";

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

/** The answers the tester gave to the dialogs still to come, in order, and what the last dialog said. */
type Dialogs = { answers: ((dialog: Dialog) => Promise<void>)[]; last?: string };
const dialogs = new WeakMap<Page, Dialogs>();

/** Answers the next dialog the page opens (alert, confirm, prompt) as the tester did, after the ones planned before it. */
function answerNextDialog(page: Page, answer: (dialog: Dialog) => Promise<void>): void {
  const planned: Dialogs = dialogs.get(page) ?? { answers: [] };
  dialogs.set(page, planned);
  planned.answers.push(answer);
  if (planned.answers.length > 1) return; // the dialog before it hands over
  const next = (dialog: Dialog): void => {
    planned.last = dialog.message().replace(/[\u200b\u00ad]/g, "").trim().replace(/\s+/g, " ");
    const given = planned.answers.shift() as (dialog: Dialog) => Promise<void>;
    if (planned.answers.length) page.once("dialog", next);
    given(dialog).catch(() => {});
  };
  page.once("dialog", next);
}

/** What the last dialog the page opened said, with spaces and line breaks as single spaces. */
function lastDialog(page: Page): string | undefined {
  return dialogs.get(page)?.last;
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
  await test.step("s10: Ouvrir le tableau de bord", async () => {
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  });
  await test.step("s11", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s12", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s13", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s14: Ouvrir l'editeur de prix", async () => {
    await page.getByRole("button", { name: "Set pricing for amelie target Beat 2", exact: true }).click();
  });
  await test.step("s15: Saisir un prix trop eleve", async () => {
    await page.getByRole("textbox", { name: "Non-exclusive price At most $600 You'll earn $2200.00 after the 12% PROD4ME fee.", exact: true }).fill("700");
  });
  await test.step("s16: Saisir un prix valide", async () => {
    await page.getByRole("textbox", { name: "Non-exclusive price At most $600 You'll earn $616.00 after the 12% PROD4ME fee.", exact: true }).fill("600");
    await expect(page.getByText("Save pricing", { exact: true })).toBeVisible(); // s16-visible-1
  });
  await test.step("s17: Fermer sans enregistrer", async () => {
    await page.getByRole("button", { name: "Close", exact: true }).click();
  });
  await test.step("s18: Annuler la suppression", async () => {
    answerNextDialog(page, (dialog) => dialog.dismiss());
  });
  await test.step("s19: Voir la confirmation de suppression du beat", async () => {
    await page.getByRole("button", { name: "Delete amelie target Beat 2", exact: true }).click();
  });
});
