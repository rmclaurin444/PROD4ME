// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: tom-bulk-upload
// Trace hash: sha256:5268edc84a331bfc841665ab9409d531288e49fd5363404c0a756e514b2a48d5
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PRODUCER_EMAIL=... WAT_PRODUCER_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator } from "@playwright/test";
import { dirname, join } from "node:path";

test.use({
  ...devices["iPhone SE"],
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

/** A file of the fixtures folder, the folder next to the one this test is in. */
function fixture(name: string): string {
  return join(dirname(test.info().file), "..", "fixtures", name);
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
  await test.step("s2", async () => {
    await page.goto("/login");
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PRODUCER_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PRODUCER_PASSWORD"));
  });
  await test.step("s5", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s6", async () => {
    await page.getByRole("button", { name: "Upload beat", exact: true }).click();
  });
  await test.step("s7", async () => {
    await page.getByRole("button", { name: "Bulk upload", exact: true }).click();
  });
  await test.step("s8", async () => {
    await page.getByRole("button", { name: "Upload audio files (up to 25)", exact: true }).setInputFiles(fixture("tone-a.wav"));
  });
  await test.step("s9", async () => {
    await page.getByRole("button", { name: "Upload audio files (up to 25)", exact: true }).setInputFiles(fixture("tone-b.wav"));
  });
  await test.step("s10", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s11", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s12", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s13", async () => {
    await page.getByRole("button", { name: "Add artwork for tone a", exact: true }).setInputFiles(fixture("avatar-square.png"));
  });
  await test.step("s14", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s15", async () => {
    await page.getByRole("button", { name: "Add artwork for tone b", exact: true }).setInputFiles(fixture("avatar-wide.png"));
  });
  await test.step("s16", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s17", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s18", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s19", async () => {
    await page.getByRole("button", { name: "NEW PLAYLIST", exact: true }).click();
  });
  await test.step("s20", async () => {
    await scrollArea(page.getByText("Playlist title", { exact: true }), "down");
  });
  await test.step("s21", async () => {
    await page.getByRole("button", { name: "Upload playlist cover artwork", exact: true }).setInputFiles(fixture("banner-wide.png"));
  });
  await test.step("s22", async () => {
    await scrollArea(page.getByText("Cover artwork", { exact: true }), "up");
  });
  await test.step("s23", async () => {
    await page.getByRole("textbox", { name: "Playlist title", exact: true }).fill("Tom Bulk Playlist 1226");
  });
  await test.step("s24", async () => {
    await page.getByRole("button", { name: "Create playlist", exact: true }).click();
  });
  await test.step("s25", async () => {
    await page.getByRole("combobox", { name: "Playlist to apply to all rows", exact: true }).selectOption({ label: "Tom Bulk Playlist 1226 (new · 0/25)" });
  });
  await test.step("s26", async () => {
    await page.getByRole("button", { name: "APPLY PLAYLIST", exact: true }).click();
  });
  await test.step("s27", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s28", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s29", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s30", async () => {
    await page.getByRole("button", { name: "Upload audio files (up to 25)", exact: true }).setInputFiles(fixture("tone-c.wav"));
  });
  await test.step("s31", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s32", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s33", async () => {
    await page.getByRole("button", { name: "APPLY PLAYLIST", exact: true }).click();
  });
  await test.step("s34", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s35", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s36", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s37", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s38", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    // Known bug s38-targetSize-1: this check was false when the path was recorded.
    await knownBug("s38-targetSize-1", async () => {
      await expect.poll(() => problems(page.getByRole("button", { name: "Move tone c up", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
    });
    // Known bug s38-targetSize-2: this check was false when the path was recorded.
    await knownBug("s38-targetSize-2", async () => {
      await expect.poll(() => problems(page.getByRole("button", { name: "Move tone c down", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
    });
    // Known bug s38-targetSize-3: this check was false when the path was recorded.
    await knownBug("s38-targetSize-3", async () => {
      await expect.poll(() => problems(page.getByRole("combobox", { name: "Playlist for tone c", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
    });
  });
  await test.step("s39", async () => {
    await page.getByRole("button", { name: "Publish · 3 beats", exact: true }).click();
  });
  await test.step("s40", async () => {
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  });
  await test.step("s41", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s42", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  });
  await test.step("s43", async () => {
    await page.getByRole("button", { name: "Beats", exact: true }).click();
  });
  await test.step("s44", async () => {
    await page.getByRole("button", { name: "Playlists", exact: true }).click();
  });
  await test.step("s45", async () => {
    await page.getByRole("button", { name: "Discover", exact: true }).click();
  });
  await test.step("s46", async () => {
    await page.getByRole("button", { name: "Refresh feed", exact: true }).click();
  });
  await test.step("s47", async () => {
    await page.goto("/");
  });
  await test.step("s48", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  });
  await test.step("s49", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s50", async () => {
    await page.getByRole("button", { name: "Open tone c", exact: true }).click();
  });
  await test.step("s51", async () => {
    await page.getByRole("button", { name: "Close preview", exact: true }).click();
  });
  await test.step("s52", async () => {
    await page.getByRole("button", { name: "Playlists", exact: true }).click();
  });
  await test.step("s53", async () => {
    await page.getByRole("button", { name: "Edit playlist Tom Bulk Playlist 1226", exact: true }).click();
  });
  await test.step("s54", async () => {
    await scrollArea(page.getByText("Title", { exact: true }), "down");
  });
  await test.step("s55", async () => {
    await scrollArea(page.getByText("Visibility", { exact: true }), "down");
  });
  await test.step("s56", async () => {
    await scrollArea(page.getByRole("button", { name: "Save details & cover", exact: true }), "down");
  });
  await test.step("s57", async () => {
    await page.getByRole("button", { name: "Remove custom cover", exact: true }).click();
  });
  await test.step("s58", async () => {
    await page.getByRole("button", { name: "Use Ember preset", exact: true }).click();
  });
  await test.step("s59", async () => {
    await scrollArea(page.getByRole("button", { name: "Upload cover artwork", exact: true }), "up");
  });
  await test.step("s60", async () => {
    await page.getByRole("button", { name: "Save details & cover", exact: true }).click();
  });
  await test.step("s61", async () => {
    await page.getByRole("button", { name: "Save details & cover", exact: true }).click();
  });
  await test.step("s62", async () => {
    await scrollArea(page.getByText("Cover artwork", { exact: true }), "up");
  });
  await test.step("s63", async () => {
    await scrollArea(page.getByText("Visibility", { exact: true }), "up");
  });
  await test.step("s64", async () => {
    await page.getByRole("button", { name: "Close", exact: true }).click();
  });
  await test.step("s65", async () => {
    await page.getByRole("button", { name: "Beats", exact: true }).click();
  });
  await test.step("s66", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect(page.getByRole("button", { name: "Open tone c", exact: true })).toBeVisible(); // s66-visible-1
    await expect(page.getByRole("button", { name: "Open tone b", exact: true })).toBeVisible(); // s66-visible-2
    await expect(page.getByRole("button", { name: "Open tone a", exact: true })).toBeVisible(); // s66-visible-3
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
