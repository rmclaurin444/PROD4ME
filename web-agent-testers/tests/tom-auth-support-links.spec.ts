// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: tom-auth-support-links
// Trace hash: sha256:f4f2ed8aedd9fbd9008fb56e1cb2c7573828170bfeb00638c9b0bf8b1960c9f3
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator } from "@playwright/test";

test.use({
  ...devices["iPhone SE"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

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
  await test.step("s2: Find support link on login page", async () => {
    await page.goto("/login");
  });
  await test.step("s3", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect(page.getByText("Contact support", { exact: true })).toBeVisible(); // s3-visible-1
  });
  await test.step("s4: Use support link from login page", async () => {
    await page.getByRole("link", { name: "Contact support", exact: true }).click();
    await expect(page).toHaveURL(/^[^:]+:\/\/[^/]+\/support(#.*)?$/); // s4-url-1
  });
  await test.step("s5: Find support link on sign up page", async () => {
    await page.goto("/signup");
  });
  await test.step("s6", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s7", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect(page.getByText("Contact support", { exact: true })).toBeVisible(); // s7-visible-1
  });
  await test.step("s8: Check forgot password page support link", async () => {
    await page.goto("/forgot");
    await expect(page.getByText("Contact support", { exact: true })).toBeVisible(); // s8-visible-1
  });
  await test.step("s9: Check verify pending page support link", async () => {
    await page.goto("/verify-pending");
    await expect(page.getByText("Still can’t verify? Contact support", { exact: true })).toBeVisible(); // s9-visible-1
  });
  await test.step("s10: Use support link from verify pending page", async () => {
    await page.getByRole("link", { name: "Still can’t verify? Contact support", exact: true }).click();
    await expect(page).toHaveURL(/^[^:]+:\/\/[^/]+\/support\?topic=Account%20and%20login(#.*)?$/); // s10-url-1
  });
  await test.step("s11", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    // Known bug s11-targetSize-1: this check was false when the path was recorded.
    await knownBug("s11-targetSize-1", async () => {
      await expect.poll(() => problems(page.getByRole("combobox", { name: "Topic", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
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
