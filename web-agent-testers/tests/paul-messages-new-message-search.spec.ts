// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: paul-messages-new-message-search
// Trace hash: sha256:07ad7a55ef08496ea388321435e78ec85fbc2e5b32f213d46e9480892caad227
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_PAUL_EMAIL=... WAT_PROFILE_PAUL_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator } from "@playwright/test";

test.use({
  ...devices["Desktop Safari"],
  locale: "en-US",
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

/** The problems an accessibility measure finds on an element now: none when its check holds. */
async function problems(element: Locator, measure: (el: Element) => Measure): Promise<string[]> {
  // Said as a problem rather than waited for, so that expect.poll measures again until the element is there
  if ((await element.count()) === 0) return ["the element is not on the page"];
  return (await element.evaluate(measure)).problems;
}

test("paul: Reach and finish the main action with the keyboard alone, noting where focus gets lost.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: keyboard navigate to log in", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s3: keyboard navigate to log in", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s4: keyboard navigate to log in", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s5: keyboard navigate to log in", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s6: keyboard navigate to log in", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s7", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s8: log in", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s9", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s10", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s11", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s12", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s13", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s14", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s15", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s16", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_PAUL_EMAIL"));
  });
  await test.step("s17", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s18", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_PAUL_PASSWORD"));
  });
  await test.step("s19", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s20: submit login", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("Open PROD4ME", { exact: true })).toBeVisible(); // s20-visible-1
  });
  await test.step("s21: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s22", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s23", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s24", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s25: open inbox", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s26", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s27", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s28", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s29", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s30", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s31", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s32", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s33", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s34", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s35", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s36", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s37: open messages tab", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s38", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s39: start new message", async () => {
    await page.keyboard.press("Enter");
    // Known bug s39-accessibleName-1: this check was false when the path was recorded.
    await knownBug("s39-accessibleName-1", async () => {
      await expect.poll(() => problems(page.getByRole("textbox", { name: "Search producers and artists", exact: true }), accessibleName), { timeout: 2000 }).toEqual([]);
    });
    // Known bug s39-focused-2: this check was false when the path was recorded.
    await knownBug("s39-focused-2", async () => {
      await expect(page.getByRole("textbox", { name: "Search producers and artists", exact: true })).toBeFocused({ timeout: 2000 });
    });
  });
  await test.step("s40", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s41", async () => {
    await page.getByPlaceholder("Search producers and artists", { exact: true }).fill("nadia");
  });
  await test.step("s42", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s43: choose search result", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("No messages yet. Say hello.", { exact: true })).toBeVisible(); // s43-visible-1
    // Known bug s43-focused-2: this check was false when the path was recorded.
    await knownBug("s43-focused-2", async () => {
      await expect(page.getByRole("button", { name: "Back to conversations", exact: true })).toBeFocused({ timeout: 2000 });
    });
  });
  await test.step("s44", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s45: back to conversations", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("No messages yet", { exact: true })).toBeVisible(); // s45-visible-1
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
