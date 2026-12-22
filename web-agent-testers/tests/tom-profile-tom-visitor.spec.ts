// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: tom-profile-tom-visitor
// Trace hash: sha256:f2efe65efa369f70a73a58d4e76c1b3e1e280121ae1b70a9401bd70b373e8264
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

test("tom: Find out what the site offers and how to get in touch, in under two minutes.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: Log in to edit my profile", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_TOM_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_TOM_PASSWORD"));
  });
  await test.step("s5: Sign in", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Open PROD4ME", { exact: true })).toBeVisible(); // s5-visible-1
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: Check out watt_tom profile", async () => {
    await page.goto("/?user=watt_tom");
    await expect(page.getByText("watt_tom", { exact: true })).toBeVisible(); // s7-visible-1
    // Known bug s7-targetSize-2: this check was false when the path was recorded.
    await knownBug("s7-targetSize-2", async () => {
      await expect.poll(() => problems(page.getByRole("button", { name: "35 followers", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
    });
  });
  await test.step("s8: Follow watt_tom", async () => {
    await page.getByRole("button", { name: "Follow", exact: true }).click();
    await expect(page.getByText("36 followers · 4 following", { exact: true })).toBeVisible(); // s8-visible-1
  });
  await test.step("s9", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s10: Open Playlists tab", async () => {
    await page.getByRole("button", { name: "Playlists", exact: true }).click();
  });
  await test.step("s11: Check followers list", async () => {
    await page.getByRole("button", { name: "36 followers", exact: true }).click();
  });
  await test.step("s12: Check Load more in followers", async () => {
    await scrollArea(page.getByRole("heading").nth(1), "down");
  });
  await test.step("s13: Close followers list", async () => {
    await page.keyboard.press("Escape");
  });
  await test.step("s14", async () => {
    await scrollArea(page.getByRole("button", { name: "Dev Producer 7 Dev Producer 7 @dev_producer_7", exact: true }), "up");
  });
  await test.step("s15: Close followers list", async () => {
    await page.getByRole("button", { name: "Close list", exact: true }).click();
  });
  await test.step("s16: Message watt_tom about a beat", async () => {
    await page.getByRole("button", { name: "Message", exact: true }).click();
    // Known bug s16-targetSize-1: this check was false when the path was recorded.
    await knownBug("s16-targetSize-1", async () => {
      await expect.poll(() => problems(page.getByRole("button", { name: "Back to conversations", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
    });
    await expect(page.getByText("No messages yet. Say hello.", { exact: true })).toBeVisible(); // s16-visible-2
  });
  await test.step("s17", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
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
