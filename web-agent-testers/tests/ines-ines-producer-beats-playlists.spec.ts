// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-ines-producer-beats-playlists
// Trace hash: sha256:543ed23587fed06f8262efc7ebe3cfc4e06d030d102f663393fcdb009be71096
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_INES_EMAIL=... WAT_PROFILE_INES_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Dialog, type Locator, type Page } from "@playwright/test";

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

/** The problems an accessibility measure finds on an element now: none when its check holds. */
async function problems(element: Locator, measure: (el: Element) => Measure): Promise<string[]> {
  // Said as a problem rather than waited for, so that expect.poll measures again until the element is there
  if ((await element.count()) === 0) return ["the element is not on the page"];
  return (await element.evaluate(measure)).problems;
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
  await test.step("s6: Abrir Dashboard para editar precios de beats", async () => {
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  });
  await test.step("s7", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s8", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s9", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s10", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s11: Editar precio del beat barato", async () => {
    await page.getByRole("button", { name: "Set pricing for ines Low Price Beat", exact: true }).click();
  });
  await test.step("s12: Probar precio no exclusivo por debajo de 5", async () => {
    await page.getByRole("textbox", { name: "Non-exclusive price Paid beats start at $5.00. You'll earn $2.64 after the 12% PROD4ME fee.", exact: true }).fill("4");
  });
  await test.step("s13", async () => {
    await page.getByRole("textbox", { name: "Non-exclusive price Paid beats start at $5.00. You'll earn $3.52 after the 12% PROD4ME fee.", exact: true }).fill("5");
  });
  await test.step("s14: Probar precio exclusivo menor que el no exclusivo", async () => {
    await page.getByRole("textbox", { name: "Exclusive license price (optional — sells once) Blank means not offered.", exact: true }).fill("4");
  });
  await test.step("s15: Poner precio exclusivo valido de 10", async () => {
    await page.getByText("Blank means not offered.", { exact: true }).fill("10");
  });
  await test.step("s16: Guardar precios 5 y 10", async () => {
    await page.getByRole("button", { name: "Save pricing", exact: true }).click();
  });
  await test.step("s17: Probar hacer el beat gratis", async () => {
    await page.getByRole("textbox", { name: "Non-exclusive price You'll earn $4.40 after the 12% PROD4ME fee.", exact: true }).fill("0");
  });
  await test.step("s18", async () => {
    await page.getByRole("textbox", { name: "Exclusive license price (optional — sells once) Blank means not offered. You'll earn $8.80 after the 12% PROD4ME fee.", exact: true }).fill("10");
  });
  await test.step("s19", async () => {
    await page.keyboard.press("ControlOrMeta+a");
  });
  await test.step("s20", async () => {
    await page.keyboard.press("Backspace");
  });
  await test.step("s21: Guardar beat como gratis", async () => {
    await page.getByRole("button", { name: "Save pricing", exact: true }).click();
  });
  await test.step("s22: Confirmar borrado para ver si se rechaza por vendido", async () => {
    answerNextDialog(page, (dialog) => dialog.accept());
  });
  await test.step("s23: Intentar borrar el beat exclusivo vendido", async () => {
    await page.getByRole("button", { name: "Delete ines Sold Exclusive Beat", exact: true }).click();
    // Known bug s23-visible-1: this check was false when the path was recorded.
    await knownBug("s23-visible-1", async () => {
      await expect(page.getByText("ines Sold Exclusive Beat", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
  await test.step("s24: Confirmar borrado del beat gratis", async () => {
    answerNextDialog(page, (dialog) => dialog.accept());
  });
  await test.step("s25: Eliminar un beat gratis para probar el flujo", async () => {
    await page.getByRole("button", { name: "Delete ines owner Beat 3", exact: true }).click();
    await expect(page.getByText("My Beats · 3", { exact: true })).toBeVisible(); // s25-visible-1
  });
  await test.step("s26: Editar la playlist del dashboard", async () => {
    await page.getByRole("button", { name: "Edit playlist Ines Dashboard Pack", exact: true }).click();
    // Known bug s26-targetSize-1: this check was false when the path was recorded.
    await knownBug("s26-targetSize-1", async () => {
      await expect.poll(() => problems(page.getByRole("button", { name: "Move ines owner Beat 1 up", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
    });
  });
  await test.step("s27", async () => {
    await page.getByRole("textbox", { name: "Title", exact: true }).fill("Ines Live Pack");
  });
  await test.step("s28: Renombrar la playlist", async () => {
    await page.getByRole("button", { name: "Rename", exact: true }).click();
  });
  await test.step("s29: Cerrar editor de playlist renombrada", async () => {
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByText("Ines Live Pack", { exact: true })).toBeVisible(); // s29-visible-1
  });
});

// The measures of the accessibility checks above, run in the page. They are copied from
// web-agent-testers (scripts/a11y.ts), so that this test needs nothing but Playwright.

/** What a measure found: the values in words, and the problems (none when the check holds). */
interface Measure {
  /** What was measured, in words: sizes, colours, ratios. */
  measured: string;
  /** Why the check does not hold, one sentence each; empty when it holds. */
  problems: string[];
  /** Where the measured elements are, in CSS px in their document's viewport, to ring them on a screenshot. */
  boxes: { x: number; y: number; w: number; h: number }[];
  /** Why the measure cannot decide, such as a text on a photo: then a check is neither true nor false. */
  unmeasured?: string;
}

/**
 * The size of a target (WCAG 2.5.8): at least 24 by 24 CSS px, as drawn. A link inside a
 * sentence is left out, as the rule does. The rule's spacing exception (a smaller target with
 * nothing else within 24 px) is not applied: a small target is hard to hit wherever it is.
 */
function targetSize(el: Element): Measure {
  const r = el.getBoundingClientRect();
  const px = (n: number): string => String(Math.round(n * 10) / 10);
  const size = `${px(r.width)} x ${px(r.height)} px`;
  const boxes = [{ x: r.left, y: r.top, w: r.width, h: r.height }];
  const text = (e: Element): string => ((e as HTMLElement).innerText ?? e.textContent ?? "").replace(/\s+/g, " ").trim();
  const block = el.closest("p,li,dd,td,blockquote,figcaption");
  const inline = (el.ownerDocument.defaultView as Window).getComputedStyle(el).display === "inline";
  if (el.tagName === "A" && inline && block && text(block).length > text(el).length + 10) {
    return { measured: `${size}, a link inside a sentence: the 24 px rule leaves it out`, problems: [], boxes };
  }
  const short = [r.width < 24 ? "wide" : "", r.height < 24 ? "high" : ""].filter(Boolean).join(" and ");
  return { measured: `${size} (a target needs 24 x 24 px)`, problems: short ? [`the target is ${size}: under 24 px ${short}`] : [], boxes };
}
