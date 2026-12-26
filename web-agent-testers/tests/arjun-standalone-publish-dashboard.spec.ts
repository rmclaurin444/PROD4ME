// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-standalone-publish-dashboard
// Trace hash: sha256:4f93f1db4996a956790256a9579a66d87979d0b2485046c6acbe71384d6128dd
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PRODUCER_EMAIL=... WAT_PRODUCER_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator } from "@playwright/test";
import { dirname, join } from "node:path";

test.use({
  ...devices["Galaxy S24"],
  locale: "en-IN",
  contrast: "more",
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

/** A file of the fixtures folder, the folder next to the one this test is in. */
function fixture(name: string): string {
  return join(dirname(test.info().file), "..", "fixtures", name);
}

/** The problems an accessibility measure finds on an element now: none when its check holds. */
async function problems(element: Locator, measure: (el: Element) => Measure): Promise<string[]> {
  // Said as a problem rather than waited for, so that expect.poll measures again until the element is there
  if ((await element.count()) === 0) return ["the element is not on the page"];
  return (await element.evaluate(measure)).problems;
}

test("arjun: Reach the main action of the site as fast as possible and report what slows him down.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: Need producer account to test bulk upload", async () => {
    await page.goto("/login");
  });
  await test.step("s3: Sign in to test Creator studio bulk upload", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PRODUCER_EMAIL"));
  });
  await test.step("s4: Sign in to test Creator studio bulk upload", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PRODUCER_PASSWORD"));
  });
  await test.step("s5: Sign in to start upload path", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Upload beat", { exact: true }).nth(1)).toBeVisible(); // s5-visible-1
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: Second path: inspect bulk upload accessibility and publish feedback", async () => {
    await page.getByRole("button", { name: "Upload beat", exact: true }).click();
  });
  await test.step("s8: Open bulk upload form", async () => {
    await page.getByRole("button", { name: "Bulk upload", exact: true }).click();
  });
  await test.step("s9: Check visible keyboard focus through bulk upload controls", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s10: Load one audio file to expose full bulk upload form for accessibility and stale counts", async () => {
    await page.getByRole("button", { name: "Upload audio files (up to 25)", exact: true }).setInputFiles(fixture("tone-a.wav"));
    // Known bug s10-targetSize-1: this check was false when the path was recorded.
    await knownBug("s10-targetSize-1", async () => {
      await expect.poll(() => problems(page.getByRole("slider", { name: "Shared price", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
    });
  });
  await test.step("s11: Check next keyboard focus target after upload field", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s12: Check keyboard focus on pricing mode controls", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s13: Check Apply to all directly under Pricing mode and keyboard focus on row controls", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s14: Check keyboard focus reaches price slider", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s15: Check focus order after price slider", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s16: Check focus order through Apply to all", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s17: Check focus on Apply playlist button", async () => {
    await page.keyboard.press("Tab");
  });
  await test.step("s18: Fill single standalone beat to check publish and dashboard refresh", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s19: Add artwork to standalone beat for publish check", async () => {
    await page.getByRole("button", { name: "Add artwork for tone a", exact: true }).setInputFiles(fixture("banner-replacement.png"));
  });
  await test.step("s20: Name standalone test beat", async () => {
    await page.getByRole("textbox", { name: "Title for tone-a.wav", exact: true }).fill("Arjun Solo Check");
  });
  await test.step("s21: Fill BPM for standalone test beat", async () => {
    await page.getByRole("textbox", { name: "BPM for Arjun Solo Check", exact: true }).fill("130");
  });
  await test.step("s22: Fill key for standalone test beat", async () => {
    await page.getByRole("textbox", { name: "Key for Arjun Solo Check", exact: true }).fill("F minor");
  });
  await test.step("s23: Publish standalone beat to verify publish and dashboard refresh", async () => {
    await page.getByRole("button", { name: "Publish · 1 beat", exact: true }).click();
    await expect(page.getByText("1 beat published and live in the feed.", { exact: true })).toBeVisible(); // s23-visible-1
  });
  await test.step("s24: Check dashboard immediately after publishing standalone beat", async () => {
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  });
  await test.step("s25: Check My Beats count after standalone publish", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    // Known bug s25-visible-1: this check was false when the path was recorded.
    await knownBug("s25-visible-1", async () => {
      await expect(page.getByText("My Beats · 4", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
  await test.step("s26: Reload app to confirm fourth published beat persisted and artwork is right", async () => {
    await page.goto("/");
  });
  await test.step("s27: Verify standalone beat published and artwork present on profile", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  });
  await test.step("s28: Verify fourth beat card is reachable above bottom nav", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect(page.getByRole("button", { name: "Open Arjun Solo Check", exact: true })).toBeVisible(); // s28-visible-1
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
