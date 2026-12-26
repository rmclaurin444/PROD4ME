// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-bulk-upload-publish
// Trace hash: sha256:4f217e454440132ce43f6a8314f731d0b9c50f1374419c8ad1bfbb1b21123144
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PRODUCER_EMAIL=... WAT_PRODUCER_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator, type Page } from "@playwright/test";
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

/** The layout problems at 200% zoom: the page in a viewport half as wide and half as high, as a browser zoomed to 200% lays it out. */
async function problemsAtZoom(page: Page): Promise<string[]> {
  const size = page.viewportSize();
  if (!size) throw new Error("The zoom check needs a viewport: the device of this test gives one");
  await page.setViewportSize({ width: Math.round(size.width / 2), height: Math.round(size.height / 2) });
  try {
    return (await page.evaluate(zoomLayout)).problems;
  } finally {
    await page.setViewportSize(size);
  }
}

/** What still moves once the person asks for less motion: on the element, or on the whole page. */
async function problemsWithReducedMotion(page: Page, element?: Locator): Promise<string[]> {
  if (element && (await element.count()) === 0) return ["the element is not on the page"];
  const asked = await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  if (!asked) await page.emulateMedia({ reducedMotion: "reduce" });
  try {
    return (await (element ?? page.locator("html")).evaluate(motion, !element)).problems;
  } finally {
    if (!asked) await page.emulateMedia({ reducedMotion: "no-preference" });
  }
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
  await test.step("s7: Open Creator studio upload area", async () => {
    await page.getByRole("button", { name: "Upload beat", exact: true }).click();
  });
  await test.step("s8: Choose bulk upload for multiple beats", async () => {
    await page.getByRole("button", { name: "Bulk upload", exact: true }).click();
  });
  await test.step("s9: Add first beat audio for bulk upload", async () => {
    await page.getByRole("button", { name: "Upload audio files (up to 25)", exact: true }).setInputFiles(fixture("tone-a.wav"));
  });
  await test.step("s10: Add second beat audio", async () => {
    await page.getByRole("button", { name: "Upload audio files (up to 25)", exact: true }).setInputFiles(fixture("tone-b.wav"));
  });
  await test.step("s11: Add third beat audio to test shared playlist and row settings", async () => {
    await page.getByRole("button", { name: "Upload audio files (up to 25)", exact: true }).setInputFiles(fixture("tone-c.wav"));
  });
  await test.step("s12: Inspect beat rows and bulk settings below", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s13: Inspect more beat rows", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s14: Return to Apply to all playlist controls", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s15: Create a shared playlist for multiple rows", async () => {
    await page.getByRole("button", { name: "NEW PLAYLIST", exact: true }).click();
  });
  await test.step("s16: Name shared playlist", async () => {
    await page.getByRole("textbox", { name: "Playlist title", exact: true }).fill("Arjun Bulk Mix");
  });
  await test.step("s17: Give shared playlist a cover for artwork fallback", async () => {
    await page.getByRole("button", { name: "Upload playlist cover artwork", exact: true }).setInputFiles(fixture("avatar-square.png"));
  });
  await test.step("s18: Create shared playlist with cover", async () => {
    await page.getByRole("button", { name: "Create playlist", exact: true }).click();
  });
  await test.step("s19: Assign shared playlist to all rows", async () => {
    await page.getByRole("button", { name: "APPLY PLAYLIST", exact: true }).click();
  });
  await test.step("s20: Inspect rows after applying shared playlist", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s21: Upload distinct artwork to first beat row and check preview stays on that row", async () => {
    await page.getByRole("button", { name: "Add artwork for tone a", exact: true }).setInputFiles(fixture("avatar-replacement.png"));
  });
  await test.step("s22: Upload a different artwork to row 2 and verify it does not land on row 1", async () => {
    await page.getByRole("button", { name: "Add artwork for tone b", exact: true }).setInputFiles(fixture("banner-replacement.png"));
  });
  await test.step("s23: Check row 2 artwork preview and row 3 controls", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s24: Upload third distinct artwork to row 3", async () => {
    await page.getByRole("button", { name: "Add artwork for tone c", exact: true }).setInputFiles(fixture("avatar-wide.png"));
  });
  await test.step("s25: Remove row 2 own artwork to verify row-level fallback to playlist cover", async () => {
    await page.getByRole("button", { name: "Remove artwork", exact: true }).nth(1).click();
  });
  await test.step("s26: Expose row 3 playlist and publish controls", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s27: Make row 3 standalone while keeping own artwork", async () => {
    await page.getByRole("combobox", { name: "Playlist for tone c", exact: true }).selectOption({ label: "No playlist" });
  });
  await test.step("s28: Make row 3 easy to verify after publishing", async () => {
    await page.getByRole("textbox", { name: "Title for tone-c.wav", exact: true }).fill("Arjun Bulk C");
  });
  await test.step("s29: Fill BPM for standalone beat", async () => {
    await page.getByRole("textbox", { name: "BPM for Arjun Bulk C", exact: true }).fill("128");
  });
  await test.step("s30: Fill key for standalone beat", async () => {
    await page.getByRole("textbox", { name: "Key for Arjun Bulk C", exact: true }).fill("E minor");
  });
  await test.step("s31: Fill required fields for row 2", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s32: Name row 2 for published artwork verification", async () => {
    await page.getByRole("textbox", { name: "Title for tone-b.wav", exact: true }).fill("Arjun Bulk B");
  });
  await test.step("s33: Fill BPM for playlist beat", async () => {
    await page.getByRole("textbox", { name: "BPM for Arjun Bulk B", exact: true }).fill("124");
  });
  await test.step("s34: Fill key for playlist beat", async () => {
    await page.getByRole("textbox", { name: "Key for Arjun Bulk B", exact: true }).fill("D minor");
  });
  await test.step("s35: Fill row 1 required fields", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s36: Name row 1 for published artwork verification", async () => {
    await page.getByRole("textbox", { name: "Title for tone-a.wav", exact: true }).fill("Arjun Bulk A");
  });
  await test.step("s37: Fill BPM for row 1", async () => {
    await page.getByRole("textbox", { name: "BPM for Arjun Bulk A", exact: true }).fill("120");
  });
  await test.step("s38: Fill key for row 1", async () => {
    await page.getByRole("textbox", { name: "Key for Arjun Bulk A", exact: true }).fill("C minor");
  });
  await test.step("s39: Record fallback display before publishing", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect(page.getByText("Inherits “Arjun Bulk Mix” artwork", { exact: true })).toBeVisible(); // s39-visible-1
    await expect(page.getByText("Custom artwork", { exact: true }).nth(0)).toBeVisible(); // s39-visible-2
    // Known bug s39-targetSize-3: this check was false when the path was recorded.
    await knownBug("s39-targetSize-3", async () => {
      await expect.poll(() => problems(page.getByRole("button", { name: "Remove artwork", exact: true }).nth(0), targetSize), { timeout: 2000 }).toEqual([]);
    });
    // Known bug s39-targetSize-4: this check was false when the path was recorded.
    await knownBug("s39-targetSize-4", async () => {
      await expect.poll(() => problems(page.getByRole("button", { name: "Move Arjun Bulk B up", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
    });
    await expect.poll(() => problems(page.getByText("Inherits “Arjun Bulk Mix” artwork", { exact: true }), textContrast)).toEqual([]); // s39-textContrast-5
    await expect.poll(() => problemsAtZoom(page)).toEqual([]); // s39-zoom-6
    await expect.poll(() => problemsWithReducedMotion(page)).toEqual([]); // s39-reducedMotion-7
  });
  await test.step("s40: Reach publish control after verifying rows", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect.poll(() => problems(page.getByRole("button", { name: "Publish · 3 beats", exact: true }), targetSize)).toEqual([]); // s40-targetSize-1
  });
  await test.step("s41: Publish the three test beats", async () => {
    await page.getByRole("button", { name: "Publish · 3 beats", exact: true }).click();
    await expect(page.getByText("3 beats published and live in the feed.", { exact: true })).toBeVisible(); // s41-visible-1
    await expect(page.getByText("2 to Arjun Bulk Mix · 1 to No playlist", { exact: true })).toBeVisible(); // s41-visible-2
  });
  await test.step("s42: Check published beats have expected artwork", async () => {
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  });
  await test.step("s43: Find published beat list and artwork on dashboard", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s44: Check producer profile for published beats and artwork", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  });
  await test.step("s45: Reload dashboard fresh to verify published beats persisted", async () => {
    await page.goto("/dashboard");
  });
  await test.step("s46: Return to site after checking direct dashboard URL", async () => {
    await page.getByRole("link", { name: "Back to PROD4ME", exact: true }).click();
  });
  await test.step("s47: Reload profile from fresh app session to check published beats", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  });
  await test.step("s48: Inspect beat titles and artwork cards on profile", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect(page.getByRole("button", { name: "Open Arjun Bulk C", exact: true })).toBeVisible(); // s48-visible-1
    await expect(page.getByRole("button", { name: "Open Arjun Bulk B", exact: true })).toBeVisible(); // s48-visible-2
    await expect(page.getByRole("button", { name: "Open Arjun Bulk A", exact: true })).toBeVisible(); // s48-visible-3
  });
  await test.step("s49: Check published playlist contains the two playlist beats and cover", async () => {
    await page.getByRole("button", { name: "Playlists", exact: true }).click();
  });
  await test.step("s50: Open published playlist to verify beats and artwork", async () => {
    await page.getByRole("button").nth(5).click();
    await expect(page.getByText("Arjun Bulk Mix", { exact: true })).toBeVisible(); // s50-visible-1
    await expect(page.getByText("2 beats", { exact: true })).toBeVisible(); // s50-visible-2
  });
  await test.step("s51: Check whether dashboard updates after returning to app", async () => {
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  });
  await test.step("s52: Verify dashboard my beats count now", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s53: Inspect My Beats list and bottom nav overlap", async () => {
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

/**
 * The contrast of a text with what is drawn behind it (WCAG 1.4.3): at least 4.5:1, or 3:1 for
 * large text (24 px, or 18.66 px bold). The colours are the ones the browser computed for the
 * page as it is shown (dark mode included). Behind the text are the elements under it on the
 * screen, from the text down to the page's own background, their colours laid over each other
 * with their transparency and opacity. A gradient counts with its worst colour. A text on an
 * image, a video or a canvas cannot be measured from colours: the measure says so (unmeasured).
 */
function textContrast(el: Element): Measure {
  const doc = el.ownerDocument;
  const view = doc.defaultView as Window;
  const style = (e: Element): CSSStyleDeclaration => (e.ownerDocument.defaultView as Window).getComputedStyle(e);
  const clean = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();
  const quote = (s: string): string => `"${s.length > 50 ? `${s.slice(0, 49)}...` : s}"`;
  type RGBA = [number, number, number, number];
  // Any computed colour as sRGB from 0 to 255 and an alpha from 0 to 1: rgb() is read as it is,
  // another form (oklch(), color(display-p3 ...)) is drawn on a canvas and read back
  const paint = doc.createElement("canvas").getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  const rgba = (css: string): RGBA => {
    const m = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(css);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
    paint.clearRect(0, 0, 1, 1);
    paint.fillStyle = "rgba(0, 0, 0, 0)";
    paint.fillStyle = css;
    paint.fillRect(0, 0, 1, 1);
    const d = paint.getImageData(0, 0, 1, 1).data;
    return [d[0] as number, d[1] as number, d[2] as number, (d[3] as number) / 255];
  };
  const over = (top: RGBA, below: RGBA): RGBA => {
    const a = top[3] + below[3] * (1 - top[3]);
    if (a === 0) return [0, 0, 0, 0];
    const mix = (i: number): number => ((top[i] as number) * top[3] + (below[i] as number) * below[3] * (1 - top[3])) / a;
    return [mix(0), mix(1), mix(2), a];
  };
  const luminance = (c: RGBA): number => {
    const channel = (v: number): number => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    return 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2]);
  };
  const ratio = (a: RGBA, b: RGBA): number => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
  const hex = (c: RGBA): string => `#${[c[0], c[1], c[2]].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
  // The colours a gradient goes through: its stops, and three points between each two
  const gradient = (css: string): RGBA[] => {
    const stops = (css.match(/(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)|#[0-9a-f]{3,8}\b|\btransparent\b/gi) ?? []).map(rgba);
    return stops.flatMap((c, i) => {
      const next = stops[i + 1];
      return next ? [c, ...[0.25, 0.5, 0.75].map((t) => c.map((v, k) => v + ((next[k] as number) - v) * t) as RGBA)] : [c];
    });
  };
  const opacity = (e: Element): number => {
    let o = 1;
    for (let up: Element | null = e; up; up = up.parentElement) o *= Number(style(up).opacity);
    return o;
  };
  const replaced = /^(IMG|VIDEO|CANVAS|PICTURE|OBJECT|EMBED|IFRAME)$/;
  const paints = (e: Element): boolean => replaced.test(e.tagName) || e.localName === "svg" || style(e).backgroundImage !== "none" || rgba(style(e).backgroundColor)[3] > 0;
  const r0 = el.getBoundingClientRect();
  const box = { x: r0.left, y: r0.top, w: r0.width, h: r0.height };
  const unmeasured = (why: string): Measure => ({ measured: `not measured: ${why}`, problems: [], boxes: [box], unmeasured: why });

  // The texts to measure, each at a point of the screen: the text nodes of the element, or what a field shows
  const inView = (r: DOMRect): boolean => r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < view.innerHeight && r.left < view.innerWidth;
  if (!inView(r0)) el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
  const at = (r: DOMRect): { x: number; y: number } => ({
    x: (Math.max(r.left, 0) + Math.min(r.right, view.innerWidth)) / 2,
    y: (Math.max(r.top, 0) + Math.min(r.bottom, view.innerHeight)) / 2,
  });
  const samples: { host: Element; x: number; y: number; text: string; color: string }[] = [];
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) {
    const field = el as HTMLInputElement;
    const r = el.getBoundingClientRect();
    // An empty field shows its placeholder: that is the text the person reads
    const empty = el.tagName !== "SELECT" && !field.value;
    const text = clean(empty ? field.placeholder : el.tagName === "SELECT" ? (el as HTMLSelectElement).selectedOptions[0]?.text : field.value);
    const color = empty ? view.getComputedStyle(el, "::placeholder").color : style(el).color;
    if (text && inView(r)) samples.push({ host: el, ...at(r), text, color });
  } else {
    const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node && samples.length < 60; node = walker.nextNode()) {
      const host = node.parentElement;
      const text = clean(node.textContent);
      if (!host || !text) continue;
      const range = doc.createRange();
      range.selectNodeContents(node);
      for (const r of Array.from(range.getClientRects()).filter(inView).slice(0, 3)) samples.push({ host, ...at(r), text, color: "" });
    }
  }
  if (!samples.length) return unmeasured("no text of this element is on the screen");

  let worst: { score: number; text: string; fg: RGBA; bg: RGBA; ratio: number; need: number; size: string; gradient: boolean; shadow: boolean } | undefined;
  let covered = 0;
  for (const s of samples) {
    const hs = style(s.host);
    if (s.host.namespaceURI === "http://www.w3.org/2000/svg") return unmeasured("the text is drawn in an SVG image, in its fill colour");
    for (let up: Element | null = s.host; up; up = up.parentElement) {
      const us = style(up);
      if (/invert|hue-rotate|brightness|contrast|grayscale|sepia|saturate/.test(us.filter) || us.mixBlendMode !== "normal") {
        return unmeasured(`a CSS ${us.mixBlendMode !== "normal" ? `blend mode (${us.mixBlendMode})` : `filter (${us.filter})`} changes the colours of the text`);
      }
    }
    const fill = s.color || hs.getPropertyValue("-webkit-text-fill-color") || hs.color;
    let fg = rgba(fill);
    if (fg[3] === 0) {
      if (/text/.test(hs.getPropertyValue("background-clip") + hs.getPropertyValue("-webkit-background-clip"))) return unmeasured("the text is painted with its background (background-clip: text)");
      continue; // a transparent text: nothing to read
    }
    fg = [fg[0], fg[1], fg[2], fg[3] * opacity(s.host)];
    // What is under the text, from the text down: each layer is the colours it may show there
    const layers: RGBA[][] = [];
    let isGradient = false;
    let why = "";
    let d: Document = doc;
    let x = s.x;
    let y = s.y;
    let from: Element = s.host;
    let throughFrame = false;
    for (;;) {
      const stack = d.elementsFromPoint(x, y);
      let i = stack.indexOf(from);
      if (i < 0) i = stack.findIndex((e) => e.contains(from));
      if (i < 0 || stack.slice(0, i).some((e) => !from.contains(e) && paints(e))) {
        why = "covered";
        break;
      }
      const root = d.documentElement;
      const rootTransparent = style(root).backgroundImage === "none" && rgba(style(root).backgroundColor)[3] === 0;
      let opaque = false;
      for (const e of stack.slice(i)) {
        // The root's background (or the body's, which the root takes when it has none) is the canvas, below
        if (e === root || (e === d.body && rootTransparent)) continue;
        const es = style(e);
        if (!(throughFrame && e === from) && (replaced.test(e.tagName) || e.localName === "svg")) {
          why = `the text is on ${e.localName === "svg" ? "an SVG image" : `a ${e.localName} element`}`;
          break;
        }
        const colour = rgba(es.backgroundColor);
        let colours = [colour];
        if (es.backgroundImage !== "none") {
          if (!/gradient\(/.test(es.backgroundImage) || /url\(|image-set\(|element\(|cross-fade\(/.test(es.backgroundImage)) {
            why = "the text is on a background image";
            break;
          }
          isGradient = true;
          colours = gradient(es.backgroundImage).map((g) => over(g, colour));
        }
        const o = opacity(e);
        colours = colours.map((c) => [c[0], c[1], c[2], c[3] * o] as RGBA);
        if (colours.every((c) => c[3] === 0)) continue;
        layers.push(colours);
        if (colours.every((c) => c[3] >= 1)) {
          opaque = true;
          break;
        }
      }
      if (why || opaque) break;
      // The canvas of this document: the root's background, or the body's
      const canvasOf = rootTransparent && d.body ? d.body : root;
      if (style(canvasOf).backgroundImage !== "none") {
        why = "the text is on a background image";
        break;
      }
      const canvas = rgba(style(canvasOf).backgroundColor);
      if (canvas[3] > 0) layers.push([canvas]);
      if (canvas[3] >= 1) break;
      // An iframe shows its parent page where its own page paints nothing
      const frame = (d.defaultView as Window).frameElement;
      if (!frame) {
        // Under everything, the browser paints the system colour Canvas: white, or dark in a dark color-scheme
        const probe = d.createElement("div");
        probe.style.cssText = "position:absolute;width:0;height:0;background-color:Canvas";
        root.append(probe);
        layers.push([rgba(style(probe).backgroundColor)]);
        probe.remove();
        break;
      }
      const fr = frame.getBoundingClientRect();
      const fs = style(frame);
      x += fr.left + frame.clientLeft + parseFloat(fs.paddingLeft);
      y += fr.top + frame.clientTop + parseFloat(fs.paddingTop);
      d = frame.ownerDocument;
      from = frame;
      throughFrame = true;
    }
    if (why === "covered") {
      covered++;
      continue;
    }
    if (why) return unmeasured(`${why}, so its contrast cannot be measured from colours`);
    // Lay the layers over each other from the bottom up; a gradient gives several colours
    let backs: RGBA[] = [[255, 255, 255, 1]];
    for (const layer of layers.reverse()) backs = layer.flatMap((c) => backs.map((b) => over(c, b))).slice(0, 400);
    const size = parseFloat(hs.fontSize);
    const bold = Number(hs.fontWeight) >= 700;
    const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
    for (const bg of backs) {
      const shown = over(fg, bg);
      const value = ratio(shown, bg);
      if (!worst || value / need < worst.score) {
        const px = `${Math.round(size * 10) / 10} px${bold ? " bold" : ""}`;
        worst = { score: value / need, text: s.text, fg: shown, bg, ratio: value, need, size: px, gradient: isGradient, shadow: hs.textShadow !== "none" };
      }
    }
  }
  if (!worst) return unmeasured(covered ? "another element covers the text on the screen" : "the text is transparent");
  // WCAG compares the ratio as it is: 4.499 is under 4.5. Shown cut, not rounded, so that it never reads 4.50 then
  const shownRatio = `${(Math.floor(worst.ratio * 100) / 100).toFixed(2)}:1`;
  const colours = `${hex(worst.fg)} on ${hex(worst.bg)}${worst.gradient ? ", the worst colour of a gradient" : ""}`;
  const more = samples.length > 1 ? `, the lowest of ${samples.length} places measured` : "";
  const shadow = worst.shadow ? ", its text shadow not counted" : "";
  return {
    measured: `contrast ${shownRatio} (${colours}), ${worst.size} text needs ${worst.need}:1${more}${shadow}`,
    problems: worst.score < 1 ? [`the text ${quote(worst.text)} has a contrast of ${shownRatio} (${colours}): under ${worst.need}:1 for ${worst.size} text`] : [],
    boxes: [box],
  };
}

/**
 * The layout of the page at 200% zoom (WCAG 1.4.4 and 1.4.10). The caller first gives the page a
 * viewport half as wide and half as high, keeping the device's pixel ratio: that is how a browser
 * zoomed to 200% lays it out. Then the page must not scroll sideways, no text or control may be
 * cut off, and no text may be drawn over another one.
 */
async function zoomLayout(): Promise<Measure> {
  // Let the page answer the new size (media queries, resize observers) before measuring
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const doc = document;
  const root = (doc.scrollingElement ?? doc.documentElement) as HTMLElement;
  const width = root.clientWidth;
  const style = (e: Element): CSSStyleDeclaration => getComputedStyle(e);
  const clean = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();
  const quote = (s: string): string => `"${s.length > 40 ? `${s.slice(0, 39)}...` : s}"`;
  const describe = (e: Element): string => {
    const text = clean((e as HTMLElement).innerText || e.getAttribute("aria-label") || e.getAttribute("placeholder"));
    return `${e.localName}${text ? ` ${quote(text)}` : ""}`;
  };
  const boxes: Measure["boxes"] = [];
  const ring = (r: { left: number; top: number; right: number; bottom: number }): void => {
    boxes.push({ x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top });
  };
  const clips = (value: string): boolean => value === "hidden" || value === "clip";
  // Hidden from the eyes: not displayed, transparent, or in a box of a few px kept for screen readers
  const hiddenBoxes = new Map<Element, boolean>();
  const hidden = (e: Element | null): boolean => {
    if (!e || e === doc.body || e === doc.documentElement) return false;
    let known = hiddenBoxes.get(e);
    if (known === undefined) {
      const s = style(e);
      const r = e.getBoundingClientRect();
      known =
        s.display === "none" ||
        s.visibility === "hidden" ||
        Number(s.opacity) === 0 ||
        ((clips(s.overflowX) || clips(s.overflowY) || s.clip !== "auto") && (r.width < 4 || r.height < 4)) ||
        hidden(e.parentElement);
      hiddenBoxes.set(e, known);
    }
    return known;
  };
  const problems: string[] = [];

  // Sideways: the content is wider than the screen
  const wide = root.scrollWidth;
  if (wide > width + 1) {
    const cut = [style(doc.documentElement).overflowX, doc.body ? style(doc.body).overflowX : ""].some(clips);
    // Where the width comes from: the outermost elements that stick out of the screen
    const out = Array.from(doc.querySelectorAll("body *"))
      .filter((e) => {
        const r = e.getBoundingClientRect();
        const parent = e.parentElement?.getBoundingClientRect();
        return r.width > 0 && r.right + scrollX > width + 1 && (!parent || parent.right + scrollX <= width + 1) && !hidden(e);
      })
      .slice(0, 3);
    const widths = out.map((e) => `${describe(e)} is ${Math.round(e.getBoundingClientRect().width)} px wide`).join(", ");
    problems.push(`${cut ? "the page is cut off on the right" : "the page scrolls sideways"}: its content is ${wide} px wide, the screen ${width} px${widths ? ` (${widths})` : ""}`);
    for (const e of out) ring(e.getBoundingClientRect());
  }

  // Cut off: a text or a control that its own box, a box around it, or the edge of the page cuts
  const CONTROL = "a[href],button,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=switch]";
  const cut: string[] = [];
  for (const e of Array.from(doc.querySelectorAll("body *"))) {
    const own = Array.from(e.childNodes).some((n) => n.nodeType === 3 && clean(n.textContent));
    if ((!own && !e.matches(CONTROL)) || hidden(e)) continue;
    const s = style(e);
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    let why = "";
    if (s.display !== "inline" && clips(s.overflowX) && e.scrollWidth > e.clientWidth + 1) why = `is cut: ${e.clientWidth} px wide, its content needs ${e.scrollWidth} px`;
    else if (s.display !== "inline" && clips(s.overflowY) && e.scrollHeight > e.clientHeight + 1) why = `is cut: ${e.clientHeight} px high, its content needs ${e.scrollHeight} px`;
    else if (r.left + scrollX < -1 && r.right + scrollX > 0) why = "is cut off by the left edge of the page";
    else if (r.top + scrollY < -1 && r.bottom + scrollY > 0) why = "is cut off by the top of the page";
    else {
      for (let a = e.parentElement; a && a !== doc.body && a !== doc.documentElement; a = a.parentElement) {
        const as = style(a);
        if (!clips(as.overflowX) && !clips(as.overflowY)) continue;
        const ar = a.getBoundingClientRect();
        const left = ar.left + a.clientLeft;
        const top = ar.top + a.clientTop;
        const inside = r.right > left && r.left < left + a.clientWidth && r.bottom > top && r.top < top + a.clientHeight;
        const outX = clips(as.overflowX) && (r.left < left - 1 || r.right > left + a.clientWidth + 1);
        const outY = clips(as.overflowY) && (r.top < top - 1 || r.bottom > top + a.clientHeight + 1);
        // Only partly hidden: a part out of the box entirely (a closed menu, the next slide) is hidden on purpose
        if (inside && (outX || outY)) {
          why = `is cut off by the box around it (${describe(a)})`;
          break;
        }
      }
    }
    if (!why) continue;
    cut.push(`${describe(e)} ${why}`);
    ring(r);
  }

  // Overlapping: lines of two different texts drawn over each other. Fixed and sticky bars are
  // left out: they cover the page by design as it scrolls.
  const fixedHosts = new Map<Element, boolean>();
  const fixed = (e: Element | null): boolean => {
    if (!e) return false;
    let known = fixedHosts.get(e);
    if (known === undefined) {
      const position = style(e).position;
      known = position === "fixed" || position === "sticky" || fixed(e.parentElement);
      fixedHosts.set(e, known);
    }
    return known;
  };
  // The part of the screen where an element can show: the boxes around it that cut what sticks out
  type Area = { left: number; top: number; right: number; bottom: number };
  const areas = new Map<Element, Area>();
  const area = (e: Element | null): Area => {
    if (!e || e === doc.body || e === doc.documentElement) return { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
    let known = areas.get(e);
    if (!known) {
      known = { ...area(e.parentElement) };
      const s = style(e);
      const r = e.getBoundingClientRect();
      if (clips(s.overflowX)) {
        known.left = Math.max(known.left, r.left + e.clientLeft);
        known.right = Math.min(known.right, r.left + e.clientLeft + e.clientWidth);
      }
      if (clips(s.overflowY)) {
        known.top = Math.max(known.top, r.top + e.clientTop);
        known.bottom = Math.min(known.bottom, r.top + e.clientTop + e.clientHeight);
      }
      areas.set(e, known);
    }
    return known;
  };
  const lines: { r: Area; node: number; text: string }[] = [];
  const walker = doc.createTreeWalker(doc.body ?? doc.documentElement, NodeFilter.SHOW_TEXT);
  let count = 0;
  for (let node = walker.nextNode(); node && lines.length < 4000; node = walker.nextNode()) {
    const host = node.parentElement;
    const text = clean(node.textContent);
    if (!host || !text || hidden(host) || fixed(host)) continue;
    const range = doc.createRange();
    range.selectNodeContents(node);
    count++;
    // Only the part of each line that shows: a box that cuts a text hides the rest of it
    const shows = area(host);
    for (const line of Array.from(range.getClientRects())) {
      const r = { left: Math.max(line.left, shows.left), top: Math.max(line.top, shows.top), right: Math.min(line.right, shows.right), bottom: Math.min(line.bottom, shows.bottom) };
      if (r.right - r.left >= 2 && r.bottom - r.top >= 2) lines.push({ r, node: count, text });
    }
  }
  lines.sort((a, b) => a.r.top - b.r.top);
  const pairs = new Set<string>();
  const overlaps: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const a = lines[i] as (typeof lines)[number];
    for (let j = i + 1; j < lines.length && (lines[j] as (typeof lines)[number]).r.top < a.r.bottom; j++) {
      const b = lines[j] as (typeof lines)[number];
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      // A quarter of the smaller line at least: letters that touch at a line's edge do not count
      const size = (r: Area): number => (r.right - r.left) * (r.bottom - r.top);
      if (a.node === b.node || w <= 0 || h <= 0 || w * h < 0.25 * Math.min(size(a.r), size(b.r))) continue;
      const key = `${Math.min(a.node, b.node)} ${Math.max(a.node, b.node)}`;
      if (pairs.has(key)) continue;
      pairs.add(key);
      overlaps.push(`the texts ${quote(a.text)} and ${quote(b.text)} are drawn over each other`);
      ring(a.r);
      ring(b.r);
    }
  }

  // A long list is cut short: the screenshot shows the rest
  const listed = (found: string[]): string[] => (found.length > 8 ? [...found.slice(0, 7), `and ${found.length - 7} more like these`] : found);
  problems.push(...listed(cut), ...listed(overlaps));
  const size = `${width} x ${innerHeight} px`;
  return { measured: problems.length ? `${size}: ${cut.length + overlaps.length + (wide > width + 1 ? 1 : 0)} problem(s)` : `${size}: no sideways scrolling, nothing cut off, no texts over each other`, problems, boxes: boxes.slice(0, 40) };
}

/**
 * The motion still going on once the person asked for less (prefers-reduced-motion: reduce, which
 * the caller emulates first). It counts the CSS animations, the CSS transitions and the animations
 * started by script that run and move, turn or resize something (a change of opacity or colour is
 * not motion), and the videos that play. On the whole page (wholePage), smooth scrolling too.
 * Motion drawn by a script frame by frame, without the Web Animations API, is not seen.
 */
async function motion(el: Element, wholePage: boolean): Promise<Measure> {
  const doc = el.ownerDocument;
  const view = doc.defaultView as Window;
  // The page answers the new setting on its next frames: measure after them
  await new Promise((done) => view.requestAnimationFrame(() => view.requestAnimationFrame(done)));
  const clean = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();
  const quote = (s: string): string => `"${s.length > 40 ? `${s.slice(0, 39)}...` : s}"`;
  const describe = (e: Element): string => {
    const text = clean((e as HTMLElement).innerText || e.getAttribute("aria-label"));
    return `${e.localName}${text ? ` ${quote(text)}` : ""}`;
  };
  const MOVES = /^(transform|translate|rotate|scale|offset[A-Z]|left|right|top|bottom|inset|margin|width|height|min[WH]|max[WH]|textIndent|backgroundPosition|objectPosition|perspective)/;
  const kebab = (p: string): string => p.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  const seconds = (ms: number): string => `${Math.round(ms / 100) / 10} s`;
  const problems: string[] = [];
  const boxes: Measure["boxes"] = [];
  const ring = (e: Element): void => {
    const r = e.getBoundingClientRect();
    boxes.push({ x: r.left, y: r.top, w: r.width, h: r.height });
  };
  for (const a of wholePage ? doc.getAnimations() : el.getAnimations({ subtree: true })) {
    const effect = a.effect as KeyframeEffect | null;
    if (a.playState !== "running" || !effect || typeof effect.getKeyframes !== "function") continue;
    const timing = effect.getComputedTiming();
    const duration = typeof timing.duration === "number" ? timing.duration : 0;
    // Too short to see: a reduced-motion style often keeps an animation but makes it last 0.01 ms
    if (duration < 100) continue;
    const moved = [...new Set(effect.getKeyframes().flatMap((k) => Object.keys(k)))].filter((p) => MOVES.test(p));
    if (!moved.length) continue;
    const what = "animationName" in a ? `the animation "${(a as CSSAnimation).animationName}"` : "transitionProperty" in a ? "a transition" : "an animation started by script";
    const target = effect.target;
    const repeats = timing.iterations === Infinity ? ", repeats forever" : (timing.iterations ?? 1) > 1 ? `, ${timing.iterations} times` : "";
    problems.push(`${what} moves ${target ? describe(target) : "an element"}${effect.pseudoElement ? ` (${effect.pseudoElement})` : ""} (${moved.map(kebab).join(", ")}, ${seconds(duration)}${repeats})`);
    if (target) ring(target);
  }
  const scope: Element[] = wholePage ? Array.from(doc.querySelectorAll("video")) : [el, ...Array.from(el.querySelectorAll("video"))];
  for (const v of scope.filter((e) => e.localName === "video") as HTMLVideoElement[]) {
    if (v.paused || v.ended || v.readyState < 3) continue;
    problems.push(`a video plays${v.loop ? " in a loop" : ""}: ${describe(v)}`);
    ring(v);
  }
  if (wholePage && view.getComputedStyle(doc.documentElement).scrollBehavior === "smooth") {
    problems.push("the page scrolls smoothly (scroll-behavior: smooth): it slides at every jump to a part of the page");
  }
  return {
    measured: problems.length ? `${problems.length} thing(s) still move with reduced motion on` : "nothing moves with reduced motion on: no animation, transition or video",
    problems,
    boxes: boxes.slice(0, 40),
  };
}
