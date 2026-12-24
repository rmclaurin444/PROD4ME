// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-inbox-messages
// Trace hash: sha256:cb0b8e7c2fbd9262b5500181c4eb1c27df8c62018c3e0d579db017f251a25062
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_ARJUN_EMAIL=... WAT_PROFILE_ARJUN_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator } from "@playwright/test";

test.use({
  ...devices["Galaxy S24"],
  locale: "en-IN",
  contrast: "more",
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

test("arjun: Reach the main action of the site as fast as possible and report what slows him down.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/login");
  });
  await test.step("s2: my email", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_ARJUN_EMAIL"));
  });
  await test.step("s3: my password", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s4: log in", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Dashboard", { exact: true })).toBeVisible(); // s4-visible-1
  });
  await test.step("s5: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s6: check my messages", async () => {
    await page.getByRole("button", { name: "3 Dashboard", exact: true }).click();
  });
  await test.step("s7", async () => {
    await page.getByRole("button", { name: "Inbox 3", exact: true }).click();
  });
  await test.step("s8: open messages", async () => {
    await page.getByRole("button", { name: "Messages 3", exact: true }).click();
  });
  await test.step("s9: start a new message", async () => {
    await page.getByRole("button", { name: "New message", exact: true }).click();
    // Known bug s9-accessibleName-1: this check was false when the path was recorded.
    await knownBug("s9-accessibleName-1", async () => {
      await expect.poll(() => problems(page.getByRole("textbox", { name: "Search producers and artists", exact: true }), accessibleName), { timeout: 2000 }).toEqual([]);
    });
  });
  await test.step("s10: find Aria", async () => {
    await page.getByPlaceholder("Search producers and artists", { exact: true }).fill("aria");
  });
  await test.step("s11: open chat with Aria", async () => {
    await page.getByRole("button", { name: "AS wx_aria Aria Stone Artist", exact: true }).click();
  });
  await test.step("s12", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s13: reply to Aria", async () => {
    await page.getByRole("textbox", { name: "Write a message", exact: true }).fill("Hi Aria - yes, the exclusive is still open.");
  });
  await test.step("s14: new line before sending", async () => {
    await page.keyboard.press("Shift+Enter");
  });
  await test.step("s15: send it", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s16: attach a beat or see chat options", async () => {
    await page.getByRole("button", { name: "Conversation options", exact: true }).click();
  });
  await test.step("s17: delete this conversation", async () => {
    await page.getByRole("button", { name: "Delete conversation", exact: true }).click();
  });
  await test.step("s18: open Cleo's chat", async () => {
    await page.getByRole("button", { name: "CH wx_cleo 41m This one fits my tape perfectly. 1", exact: true }).click();
  });
  await test.step("s19", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s20: block Cleo", async () => {
    await page.getByRole("button", { name: "Conversation options", exact: true }).click();
  });
  await test.step("s21: block this person", async () => {
    await page.getByRole("button", { name: "Block", exact: true }).click();
  });
  await test.step("s22: confirm block", async () => {
    await page.getByRole("button", { name: "BLOCK", exact: true }).click();
  });
  await test.step("s23: back to conversations", async () => {
    await page.getByRole("button", { name: "Back to conversations", exact: true }).click();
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
