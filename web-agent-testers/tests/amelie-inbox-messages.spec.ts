// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: amelie-inbox-messages
// Trace hash: sha256:cec704bd1d062a931b40acd5f2d8d9cb0a5a6cbe788e48733518f1dc11181b10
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

/** The problems an accessibility measure finds on an element now: none when its check holds. */
async function problems(element: Locator, measure: (el: Element) => Measure): Promise<string[]> {
  // Said as a problem rather than waited for, so that expect.poll measures again until the element is there
  if ((await element.count()) === 0) return ["the element is not on the page"];
  return (await element.evaluate(measure)).problems;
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
  await test.step("s10: Aller dans mon espace", async () => {
    await page.getByRole("button").nth(104).click();
  });
  await test.step("s11: Ouvrir la boite de reception", async () => {
    await page.getByRole("button", { name: "Inbox 2", exact: true }).click();
  });
  await test.step("s12: Ouvrir la notification de l'offre acceptee", async () => {
    await page.getByRole("button", { name: "Tom Profile Owner accepted your counter on amelie target Beat 1 — awaiting payment. 1m", exact: true }).click();
  });
  await test.step("s13: Retour a la boite de reception", async () => {
    await page.getByRole("button", { name: "Inbox", exact: true }).click();
  });
  await test.step("s14: Voir mes messages", async () => {
    await page.getByRole("button", { name: "Messages", exact: true }).click();
  });
  await test.step("s15: Chercher un destinataire pour un nouveau message", async () => {
    await page.getByRole("button", { name: "New message", exact: true }).click();
    // Known bug s15-accessibleName-1: this check was false when the path was recorded.
    await knownBug("s15-accessibleName-1", async () => {
      await expect.poll(() => problems(page.getByRole("textbox", { name: "Search producers and artists", exact: true }), accessibleName), { timeout: 2000 }).toEqual([]);
    });
  });
  await test.step("s16: Chercher un producteur", async () => {
    await page.getByPlaceholder("Search producers and artists", { exact: true }).fill("dev");
  });
  await test.step("s17: Ouvrir une conversation avec dev_artist_1", async () => {
    await page.getByRole("button", { name: "D1 dev_artist_1 Dev Artist 1 Artist", exact: true }).click();
  });
  await test.step("s18: Ecrire un message de test", async () => {
    await page.getByRole("textbox", { name: "Write a message", exact: true }).fill("Bonjour, test de message");
  });
  await test.step("s19: Tester le retour a la ligne", async () => {
    await page.keyboard.press("Shift+Enter");
  });
  await test.step("s20: Envoyer le message", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s21: Ouvrir les options de la conversation", async () => {
    await page.getByRole("button", { name: "Conversation options", exact: true }).click();
  });
  await test.step("s22: Voir ce que fait Bloquer", async () => {
    await page.getByRole("button", { name: "Block", exact: true }).click();
  });
  await test.step("s23: Annuler le blocage", async () => {
    await page.getByRole("button", { name: "CANCEL", exact: true }).click();
  });
  await test.step("s24: Revenir a la liste des conversations", async () => {
    await page.getByRole("button", { name: "Back to conversations", exact: true }).click();
  });
  await test.step("s25: Rouvrir la conversation de test", async () => {
    await page.getByRole("button").nth(8).click();
  });
  await test.step("s26: Ouvrir options", async () => {
    await page.getByRole("button", { name: "Conversation options", exact: true }).click();
  });
  await test.step("s27: Voir la confirmation de suppression de conversation", async () => {
    await page.getByRole("button", { name: "Delete conversation", exact: true }).click();
    await expect(page.getByText("New message", { exact: true })).toBeVisible(); // s27-visible-1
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
 * The accessible name of a control (WCAG 4.1.2, and 3.3.2 for a field): what a screen reader
 * says for it. The check fails when it has no name, or when a field's only name is its
 * placeholder, which disappears as soon as the person types.
 */
function accessibleName(el: Element): Measure {
  const doc = el.ownerDocument;
  const view = doc.defaultView as Window;
  const clean = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();
  const r = el.getBoundingClientRect();
  const boxes = [{ x: r.left, y: r.top, w: r.width, h: r.height }];
  const hidden = (e: Element): boolean => {
    if (e.getAttribute("aria-hidden") === "true") return true;
    const s = view.getComputedStyle(e);
    return s.display === "none" || s.visibility === "hidden";
  };
  // The name a control takes from what is inside it: its texts, the alt of its images, the names of its parts
  const content = (node: Node): string => {
    if (node.nodeType === 3) return node.textContent ?? "";
    if (node.nodeType !== 1) return "";
    const e = node as Element;
    if (hidden(e)) return "";
    const label = clean(e.getAttribute("aria-label"));
    if (label) return ` ${label} `;
    if (e.tagName === "IMG") return ` ${clean(e.getAttribute("alt"))} `;
    if (e.localName === "svg") return ` ${clean(e.querySelector("title")?.textContent)} `;
    return Array.from(e.childNodes).map(content).join("");
  };
  const input = el as HTMLInputElement;
  const field = /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || (el as HTMLElement).isContentEditable;
  const button = el.tagName === "INPUT" && /^(button|submit|reset|image)$/.test(input.type);
  const sources: [string, string][] = [];
  const by = clean(el.getAttribute("aria-labelledby"));
  if (by) sources.push(["aria-labelledby", by.split(" ").map((id) => clean(doc.getElementById(id)?.textContent)).join(" ")]);
  sources.push(["aria-label", el.getAttribute("aria-label") ?? ""]);
  if (el.tagName === "IMG" || (button && input.type === "image")) sources.push(["alt", el.getAttribute("alt") ?? ""]);
  if (button) sources.push(["value", input.value || ({ submit: "Submit", reset: "Reset", image: "Submit" } as Record<string, string>)[input.type] || ""]);
  if ("labels" in el && (el as HTMLInputElement).labels) {
    sources.push(["label", Array.from((el as HTMLInputElement).labels ?? []).map((l) => (l as HTMLElement).innerText).join(" ")]);
  }
  if (!field && !button) sources.push(["text", content(el)]);
  sources.push(["title", el.getAttribute("title") ?? ""]);
  const found = sources.map(([from, name]) => [from, clean(name)]).find(([, name]) => name);
  const placeholder = field ? clean(el.getAttribute("placeholder") ?? el.getAttribute("aria-placeholder")) : "";
  if (found) {
    // A title is a name, but a field with a placeholder and no label shows the person no name either
    if (field && placeholder && !["aria-labelledby", "aria-label", "label"].includes(found[0] as string)) {
      return {
        measured: `name "${found[1]}" from its ${found[0]}, and the placeholder "${placeholder}": no label`,
        problems: [`the field has no label, only the placeholder "${placeholder}", which disappears when the person types`],
        boxes,
      };
    }
    return { measured: `name "${found[1]}" (from its ${found[0]})`, problems: [], boxes };
  }
  if (placeholder) {
    return {
      measured: `no name but the placeholder "${placeholder}"`,
      problems: [`the field has no label, only the placeholder "${placeholder}", which disappears when the person types`],
      boxes,
    };
  }
  return { measured: "no name", problems: ["it has no name: no text, label, aria-label or title, so a screen reader says only what it is, not what it is for"], boxes };
}
