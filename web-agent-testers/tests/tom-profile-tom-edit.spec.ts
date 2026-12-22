// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: tom-profile-tom-edit
// Trace hash: sha256:3c9758ab45e83abd9e8f9af41e38dfe1e07b3515100789351ceb66aee5073cfb
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_TOM_EMAIL=... WAT_PROFILE_TOM_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator } from "@playwright/test";
import { dirname, join } from "node:path";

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
  await test.step("s7: Open my own profile", async () => {
    await page.getByRole("button", { name: "Artist profile", exact: true }).click();
    await expect(page.getByText("Edit Profile", { exact: true })).toBeVisible(); // s7-visible-1
    // Known bug s7-targetSize-2: this check was false when the path was recorded.
    await knownBug("s7-targetSize-2", async () => {
      await expect.poll(() => problems(page.getByRole("textbox", { name: "Search people", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
    });
  });
  await test.step("s8: Edit my profile", async () => {
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
  });
  await test.step("s9: Scroll edit modal", async () => {
    await scrollArea(page.getByRole("heading", { name: "Edit Profile", exact: true }), "down");
  });
  await test.step("s10: Reach banner and Save buttons", async () => {
    await scrollArea(page.getByText("Owner test profile for Tom Profile Owner. Initial bio.", { exact: true }).nth(1), "down");
  });
  await test.step("s11: Check clipped Save button", async () => {
    await scrollArea(page.getByRole("button", { name: "acid", exact: true }), "right");
  });
  await test.step("s12", async () => {
    await scrollArea(page.getByRole("button", { name: "acid", exact: true }), "left");
  });
  await test.step("s13", async () => {
    await scrollArea(page.getByRole("button", { name: "acid", exact: true }), "up");
  });
  await test.step("s14", async () => {
    await scrollArea(page.getByText("Owner test profile for Tom Profile Owner. Initial bio.", { exact: true }).nth(1), "up");
  });
  await test.step("s15: Update bio", async () => {
    await page.getByRole("textbox", { name: "Profile bio", exact: true }).fill("Plumber on the go. New bio - pipes and beats.");
  });
  await test.step("s16", async () => {
    await scrollArea(page.getByRole("heading", { name: "Edit Profile", exact: true }), "down");
  });
  await test.step("s17: Pick coral theme", async () => {
    await page.getByRole("button", { name: "coral", exact: true }).click();
  });
  await test.step("s18: Upload avatar photo", async () => {
    await page.getByText("Click to choose a picture (1:1 crop)", { exact: true }).setInputFiles(fixture("avatar-square.png"));
    // Known bug s18-targetSize-1: this check was false when the path was recorded.
    await knownBug("s18-targetSize-1", async () => {
      await expect.poll(() => problems(page.getByRole("slider", { name: "Zoom", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
    });
  });
  await test.step("s19: Zoom avatar crop", async () => {
    await page.getByRole("slider", { name: "Zoom", exact: true }).fill("2");
  });
  await test.step("s20: Use avatar crop", async () => {
    await page.getByRole("button", { name: "Use this crop", exact: true }).click();
  });
  await test.step("s21", async () => {
    await scrollArea(page.getByText("Plumber on the go. New bio - pipes and beats.", { exact: true }).nth(0), "down");
  });
  await test.step("s22: Upload banner", async () => {
    await page.getByText("Click to choose a banner (3:1 crop)", { exact: true }).setInputFiles(fixture("banner-wide.png"));
  });
  await test.step("s23: Use banner crop", async () => {
    await page.getByRole("button", { name: "Use this crop", exact: true }).click();
  });
  await test.step("s24: Save profile changes", async () => {
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
  });
  await test.step("s25: Reload after save", async () => {
    await page.goto("/");
  });
  await test.step("s26: Verify saved profile after reload", async () => {
    await page.getByRole("button", { name: "Artist profile", exact: true }).click();
    await expect(page.getByText("Plumber on the go. New bio - pipes and beats.", { exact: true })).toBeVisible(); // s26-visible-1
    // Known bug s26-targetSize-2: this check was false when the path was recorded.
    await knownBug("s26-targetSize-2", async () => {
      await expect.poll(() => problems(page.getByRole("textbox", { name: "Search people", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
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
