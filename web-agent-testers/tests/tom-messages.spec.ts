// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: tom-messages
// Trace hash: sha256:14b5a9dbbe7cddf60996cfde44535c5703f7531e184d03fdfd8fead8aae1591d
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_TOM_EMAIL=... WAT_PROFILE_TOM_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator } from "@playwright/test";

test.use({
  ...devices["iPhone SE"],
  locale: "en-GB",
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

/** The problems an accessibility measure finds on an element now: none when its check holds. */
async function problems(element: Locator, measure: (el: Element) => Measure): Promise<string[]> {
  // Said as a problem rather than waited for, so that expect.poll measures again until the element is there
  if ((await element.count()) === 0) return ["the element is not on the page"];
  return (await element.evaluate(measure)).problems;
}

test("tom: Find out what the site offers and how to get in touch, in under two minutes.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: logging into test artist account", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3: open login page", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s4", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_TOM_EMAIL"));
  });
  await test.step("s5", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_TOM_PASSWORD"));
  });
  await test.step("s6: submit login", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s7: find login button under the fold", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s8: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s9: open inbox", async () => {
    await page.getByRole("button", { name: "2 Inbox", exact: true }).click();
  });
  await test.step("s10: open messages tab", async () => {
    await page.getByRole("button", { name: "Messages 2", exact: true }).click();
  });
  await test.step("s11: see full conversation list above bottom bar", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s12: open unread conversation", async () => {
    await page.getByRole("button").nth(5).click();
  });
  await test.step("s13: type a message", async () => {
    await page.getByRole("textbox", { name: "Write a message", exact: true }).fill("Hello Benji! Line one");
  });
  await test.step("s14: new line not send", async () => {
    await page.keyboard.press("Shift+Enter");
  });
  await test.step("s15: send message", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("Hello Benji! Line one", { exact: true })).toBeVisible(); // s15-visible-1
  });
  await test.step("s16: bring composer clear of bottom bar", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s17: reach conversation options", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s18: open conversation options", async () => {
    await page.getByRole("button", { name: "Conversation options", exact: true }).click();
  });
  await test.step("s19: check block action", async () => {
    await page.getByRole("button", { name: "Block", exact: true }).click();
  });
  await test.step("s20: cancel block to keep test data", async () => {
    await page.getByRole("button", { name: "CANCEL", exact: true }).click();
  });
  await test.step("s21: check delete confirmation", async () => {
    await page.getByRole("button", { name: "Delete conversation", exact: true }).click();
  });
  await test.step("s22: start new message", async () => {
    await page.getByRole("button", { name: "New message", exact: true }).click();
    // Known bug s22-accessibleName-1: this check was false when the path was recorded.
    await knownBug("s22-accessibleName-1", async () => {
      await expect.poll(() => problems(page.getByRole("textbox", { name: "Search producers and artists", exact: true }), accessibleName), { timeout: 2000 }).toEqual([]);
    });
  });
  await test.step("s23: search for someone to message", async () => {
    await page.getByPlaceholder("Search producers and artists", { exact: true }).fill("amel");
  });
  await test.step("s24: start conversation with Amelie", async () => {
    await page.getByRole("button").nth(5).click();
  });
  await test.step("s25: back to conversation list", async () => {
    await page.getByRole("button", { name: "Back to conversations", exact: true }).click();
  });
  await test.step("s26: reopen new conversation", async () => {
    await page.getByRole("button").nth(5).click();
    // Known bug s26-visible-1: this check was false when the path was recorded.
    await knownBug("s26-visible-1", async () => {
      await expect(page.getByText("Write a message", { exact: true })).toBeVisible({ timeout: 2000 });
    });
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
