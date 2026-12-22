// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: paul-profile-paul-lists-message
// Trace hash: sha256:f82ee0b36c92617272df28b1a82d140a456e5cf66abf089989dc0653f4d8fcdf
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_PAUL_PASSWORD=... WAT_PROFILE_PAUL_EMAIL=... BASE_URL=https://your.site npx playwright test <this file>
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
  await test.step("s2: Start keyboard navigation to sign in", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s3", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s4", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s5", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s6", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s7", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s8", async () => {
    await page.keyboard.press("Tab");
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
    await page.keyboard.press("Tab");
  });
  await test.step("s15", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s16", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s17", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s18", async () => {
    await page.keyboard.press("Tab");
    // Known bug s18-focused-1: this check was false when the path was recorded.
    await knownBug("s18-focused-1", async () => {
      await expect(page.getByRole("link", { name: "Sign up", exact: true })).toBeFocused({ timeout: 2000 });
    });
    // Known bug s18-focused-2: this check was false when the path was recorded.
    await knownBug("s18-focused-2", async () => {
      await expect(page.getByRole("link", { name: "Log in", exact: true })).toBeFocused({ timeout: 2000 });
    });
  });
  await test.step("s19: Log in link unreachable by Tab, navigate directly", async () => {
    await page.goto("/login");
  });
  await test.step("s20", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s21", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s22", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s23", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s24", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s25", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_PAUL_PASSWORD"));
  });
  await test.step("s26", async () => {
    await page.keyboard.press("Shift+Tab");
  });
  await test.step("s27", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_PAUL_EMAIL"));
  });
  await test.step("s28", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s29", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s30: Submit login", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("watp_paul", { exact: true })).toBeVisible(); // s30-visible-1
  });
  await test.step("s31: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s32: Visit watt_paul's public profile", async () => {
    await page.goto("/?user=watt_paul");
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
  await test.step("s37", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s38", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s39", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s40", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s41", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s42", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s43", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s44", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s45", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s46", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s47", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s48", async () => {
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "36 followers", exact: true })).toBeFocused(); // s48-focused-1
    // Known bug s48-targetSize-2: this check was false when the path was recorded.
    await knownBug("s48-targetSize-2", async () => {
      await expect.poll(() => problems(page.getByRole("button", { name: "36 followers", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
    });
  });
  await test.step("s49: Open followers list", async () => {
    await page.keyboard.press("Enter");
    // Known bug s49-focused-1: this check was false when the path was recorded.
    await knownBug("s49-focused-1", async () => {
      await expect(page.getByRole("button", { name: "Close list", exact: true })).toBeFocused({ timeout: 2000 });
    });
  });
  await test.step("s50", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s51", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s52", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s53", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s54: Close followers list with keyboard", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("Followers · Watt_paul", { exact: true }).filter({ visible: true })).toHaveCount(0); // s54-notVisible-1
  });
  await test.step("s55", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s56", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s57", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s58", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s59", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s60: Open following list", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s61: Try closing following list with Escape", async () => {
    await page.keyboard.press("Escape");
  });
  await test.step("s62", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s63", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s64", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s65: Close following list", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("Following · Watt_paul", { exact: true }).filter({ visible: true })).toHaveCount(0); // s65-notVisible-1
  });
  await test.step("s66", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s67", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s68", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s69: Open conversation with watt_paul", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("No messages yet. Say hello.", { exact: true })).toBeVisible(); // s69-visible-1
    // Known bug s69-focused-2: this check was false when the path was recorded.
    await knownBug("s69-focused-2", async () => {
      await expect(page.getByRole("textbox", { name: "Write a message", exact: true })).toBeFocused({ timeout: 2000 });
    });
    // Known bug s69-targetSize-3: this check was false when the path was recorded.
    await knownBug("s69-targetSize-3", async () => {
      await expect.poll(() => problems(page.getByRole("button", { name: "Back to conversations", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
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
