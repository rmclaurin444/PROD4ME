// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: tom-bulk-upload-apply-all
// Trace hash: sha256:7c8e461be1e455e704995cc758d108c517a717ce0fe26c29239f5bde8bebfd2c
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PRODUCER_EMAIL=... WAT_PRODUCER_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator, type Page } from "@playwright/test";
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
    // Known bug s10-targetSize-1: this check was false when the path was recorded.
    await knownBug("s10-targetSize-1", async () => {
      await expect.poll(() => problems(page.getByRole("slider", { name: "Shared price", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
    });
  });
  await test.step("s11", async () => {
    await page.getByRole("button", { name: "Price individually", exact: true }).click();
    // Known bug s11-targetSize-1: this check was false when the path was recorded.
    await knownBug("s11-targetSize-1", async () => {
      await expect.poll(() => problems(page.getByRole("combobox", { name: "Playlist to apply to all rows", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
    });
  });
  await test.step("s12", async () => {
    await page.getByRole("button", { name: "Same price for all", exact: true }).click();
  });
  await test.step("s13", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s14", async () => {
    await page.getByRole("textbox", { name: "Add a tag", exact: true }).nth(0).fill("boom");
  });
  await test.step("s15", async () => {
    await page.keyboard.press("Enter");
  });
  await test.step("s16", async () => {
    await page.getByRole("button", { name: "APPLY TAGS", exact: true }).click();
  });
  await test.step("s17", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect.poll(() => problems(page.getByRole("button", { name: "Add artwork for tone a", exact: true }), targetSize)).toEqual([]); // s17-targetSize-1
    await expect.poll(() => problems(page.getByRole("button", { name: "Add artwork for tone a", exact: true }), accessibleName)).toEqual([]); // s17-accessibleName-2
  });
  await test.step("s18", async () => {
    await page.getByRole("button", { name: "Add artwork for tone a", exact: true }).setInputFiles(fixture("avatar-square.png"));
    await expect.poll(() => problems(page.getByRole("button", { name: "Change artwork for tone a", exact: true }), targetSize)).toEqual([]); // s18-targetSize-1
    await expect.poll(() => problems(page.getByRole("button", { name: "Change artwork for tone a", exact: true }), accessibleName)).toEqual([]); // s18-accessibleName-2
    // Known bug s18-targetSize-3: this check was false when the path was recorded.
    await knownBug("s18-targetSize-3", async () => {
      await expect.poll(() => problems(page.getByRole("button", { name: "Remove artwork", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
    });
  });
  await test.step("s19", async () => {
    await page.getByRole("button", { name: "CLEAR BEAT ARTWORK", exact: true }).click();
    // Known bug s19-zoom-1: this check was false when the path was recorded.
    await knownBug("s19-zoom-1", async () => {
      await expect.poll(() => problemsAtZoom(page), { timeout: 2000 }).toEqual([]);
    });
    await expect.poll(() => problemsWithReducedMotion(page)).toEqual([]); // s19-reducedMotion-2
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
