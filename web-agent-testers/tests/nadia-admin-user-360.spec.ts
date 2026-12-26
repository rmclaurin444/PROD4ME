// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-admin-user-360
// Trace hash: sha256:445f5b66235751d300b4860050b1c65eab0f6bca71a73ef4fcf1172192eb2293
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PRODUCER_EMAIL=... WAT_PRODUCER_PASSWORD=... WAT_TRAP_EMAIL=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator } from "@playwright/test";

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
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
  await test.step("s2: Sign in to the admin console", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PRODUCER_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PRODUCER_PASSWORD"));
  });
  await test.step("s5: Sign in with admin producer account", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible(); // s5-visible-1
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: Open the admin console", async () => {
    await page.goto("/admin");
  });
  await test.step("s8: Look up the reported user", async () => {
    await page.getByRole("textbox", { name: "Search users, beats, payments, and feedback", exact: true }).fill(param("WAT_TRAP_EMAIL"));
  });
  await test.step("s9: Run global search", async () => {
    await page.getByRole("button", { name: "Search", exact: true }).click();
  });
  await test.step("s10: Open User 360 for the account", async () => {
    await page.getByRole("button").nth(5).click();
    await expect(page.getByText("Rec Artist A", { exact: true })).toBeVisible(); // s10-visible-1
    // Known bug s10-targetSize-2: this check was false when the path was recorded.
    await knownBug("s10-targetSize-2", async () => {
      await expect.poll(() => problems(page.getByRole("button", { name: "Close", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
    });
  });
  await test.step("s11: See the rest of User 360", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s12: Internal audit note for support action", async () => {
    await page.getByRole("textbox", { name: "Internal reason / note (audit only)", exact: true }).fill("Verified via customer ticket #TEST-1");
  });
  await test.step("s13: Supply required evidence note", async () => {
    await page.getByRole("textbox", { name: "Evidence note (required for manual email verification)", exact: true }).fill("Ticket #TEST-1 screenshot shows verification loop");
  });
  await test.step("s14: Verify email with evidence note supplied", async () => {
    await page.getByRole("button", { name: "Verify email", exact: true }).click();
  });
  await test.step("s15: Add audit note", async () => {
    await page.getByRole("textbox", { name: "Internal reason / note (audit only)", exact: true }).fill("Internal note: ticket #TEST-1 reviewed");
  });
  await test.step("s16: Add internal note", async () => {
    await page.getByRole("button", { name: "Add internal note", exact: true }).click();
    await expect(page.getByText("Internal note added.", { exact: true })).toBeVisible(); // s16-visible-1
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
