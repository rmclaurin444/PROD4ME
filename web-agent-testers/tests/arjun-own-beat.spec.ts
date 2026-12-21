// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-own-beat
// Trace hash: sha256:e430a11eb3d168bccbb5b2f361ed89d1d79372c299395ce21dd7fcb4ee7088bd
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PRODUCER_EMAIL=... WAT_PRODUCER_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator } from "@playwright/test";

test.setTimeout(60000);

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

async function beatUrlFor(page: import("@playwright/test").Page, title: string): Promise<string> {
  const res = await page.request.get(`/api/beats?title=${encodeURIComponent(title)}`);
  const data = await res.json();
  const id = data.beats?.[0]?.id;
  if (!id) throw new Error(`beat not found: ${title}`);
  return `/?open=beat&id=${id}`;
}

test("arjun: Reach the main action of the site as fast as possible and report what slows him down.", async ({ page }) => {
  let ownBeatUrl = "";
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: sign in as the seeded producer", async () => {
    await page.goto("/login");
    await page.waitForTimeout(500);
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PRODUCER_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PRODUCER_PASSWORD"));
  });
  await test.step("s5", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.waitForTimeout(900);
    await expect(page.getByText("Producer", { exact: true }).nth(1)).toBeVisible(); // s5-visible-1
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: open my own beat Wild Storm #1 from a shared deep link", async () => {
    ownBeatUrl = await beatUrlFor(page, "Wild Storm #1");
    await page.goto(ownBeatUrl);
    await expect(page.getByText("Wild Storm #1", { exact: true })).toBeVisible(); // s7-visible-1
  });
  await test.step("s8: like my own beat", async () => {
    await page.getByRole("button", { name: /^Like beat, / }).click();
  });
  await test.step("s9: save my own beat", async () => {
    await page.getByRole("button", { name: /^Save beat, / }).click();
  });
  await test.step("s10: share my own beat", async () => {
    await page.getByRole("button", { name: /^Share beat, / }).click();
  });
  await test.step("s11: copy the song link", async () => {
    await page.getByRole("button", { name: "Copy link", exact: true }).click();
  });
  await test.step("s12: tap the trap tag pill on my beat", async () => {
    await page.getByRole("button", { name: "#trap", exact: true }).click();
  });
  await test.step("s13: return to my beat to comment on it", async () => {
    await page.goBack();
  });
  await test.step("s14: go back to all beats", async () => {
    await page.getByRole("button", { name: "Back to all beats", exact: true }).click();
  });
  await test.step("s15: go back to my beat Wild Storm #1", async () => {
    await page.goto(ownBeatUrl);
  });
  await test.step("s16: open comments on my own beat", async () => {
    await page.getByRole("button", { name: /^Comment on beat, / }).click();
    // Known bug s16-accessibleName-1: this check was false when the path was recorded.
    await knownBug("s16-accessibleName-1", async () => {
      await expect.poll(() => problems(page.getByRole("button").nth(16), accessibleName), { timeout: 2000 }).toEqual([]);
    });
  });
  await test.step("s17: write a comment on my own beat", async () => {
    await page.getByRole("textbox", { name: "Add a comment", exact: true }).fill("Smooth mix, arjun approved");
  });
  await test.step("s18: post my comment", async () => {
    await page.getByRole("button").nth(16).click();
  });
  await test.step("s19: close the comments sheet", async () => {
    await page.getByRole("button", { name: "Close comments", exact: true }).click();
  });
  await test.step("s20: move off my own beat to the next beat in the feed", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).click();
    await page.waitForTimeout(650);
    await expect(page.getByText("Only artist accounts can buy licenses", { exact: true })).toBeVisible(); // s20-visible-2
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
