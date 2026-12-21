// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-signals
// Trace hash: sha256:1772570bfe4c63446531df0f9bf65ee0a2bcfb1b19faac14388f742ef945b72f
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_TRAP_EMAIL=... WAT_TRAP_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator } from "@playwright/test";

test.setTimeout(60000);

test.use({
  ...devices["Desktop Chrome"],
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

test("nadia: Understand what the site offers and its price, then do the main action end to end.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: I want to sign in to my artist account", async () => {
    await page.goto("/login");
    await page.waitForTimeout(500);
  });
  await test.step("s3: Enter my email", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_TRAP_EMAIL"));
  });
  await test.step("s4: Enter my password", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_TRAP_PASSWORD"));
  });
  await test.step("s5: Log in", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.waitForTimeout(900);
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible(); // s5-visible-1
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: Like this beat", async () => {
    await page.getByRole("button", { name: /^Like beat, / }).click();
    await expect(page.getByRole("button", { name: /^Like beat, / })).toBeVisible(); // s7-visible-1
  });
  await test.step("s8: Save this beat", async () => {
    await page.getByRole("button", { name: /^Save beat, / }).click();
    await expect(page.getByRole("button", { name: /^Save beat, / })).toBeVisible(); // s8-visible-1
  });
  await test.step("s9: Share this beat", async () => {
    await page.getByRole("button", { name: /^Share beat, / }).click();
  });
  await test.step("s10: Copy the beat link", async () => {
    await page.getByRole("button", { name: "Copy link", exact: true }).click();
  });
  await test.step("s11: Open comments on this beat", async () => {
    await page.getByRole("button", { name: /^Comment on beat, / }).click();
    // Known bug s11-accessibleName-1: this check was false when the path was recorded.
    await knownBug("s11-accessibleName-1", async () => {
      await expect.poll(() => problems(page.locator('input[aria-label="Add a comment"]').locator('xpath=following-sibling::button'), accessibleName), { timeout: 2000 }).toEqual([]);
    });
  });
  await test.step("s12: Write a short comment", async () => {
    await page.getByRole("textbox", { name: "Add a comment", exact: true }).fill("Nice 808s");
  });
  await test.step("s13: Post my comment", async () => {
    await page.getByLabel("Add a comment").press("Enter");
    await expect(page.getByText("Nice 808s", { exact: true })).toBeVisible(); // s13-visible-1
  });
  await test.step("s14: Close comments", async () => {
    await page.getByRole("button", { name: "Close comments", exact: true }).click();
  });
  await test.step("s15: Follow this producer", async () => {
    const followBtn = page.locator('button[aria-label^="Follow "]').first();
    if (await followBtn.count()) {
      await followBtn.click();
      await expect(page.locator('button[aria-label^="Follow "]').first()).toHaveCount(0);
    }
  });
  await test.step("s16: Tap the #trap tag to see trap beats", async () => {
    await page.locator("button").filter({ hasText: /^#/ }).first().click();
    await expect(page.getByRole("button", { name: "Back to all beats", exact: true })).toBeVisible(); // s16-visible-1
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
