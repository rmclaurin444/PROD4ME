// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: lena-profile-lena-media-crop
// Trace hash: sha256:2f8aa7aa09774a26a61a2e67196b87d18bd870a7f2bd8017a97465026bfb3675
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_LENA_EMAIL=... WAT_PROFILE_LENA_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator, type Page } from "@playwright/test";
import { dirname, join } from "node:path";

test.use({
  ...devices["iPhone 15 Pro Max"],
  locale: "de-DE",
  reducedMotion: "reduce",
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

test("lena: Read the main pages fully, legal pages included, and check that nothing moves on its own.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: Anmelden, um mein Profil zu bearbeiten", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_LENA_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_LENA_PASSWORD"));
  });
  await test.step("s5", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s6: Menü öffnen, um mein Profil zu finden", async () => {
    await page.getByRole("link", { name: "Open PROD4ME", exact: true }).click();
  });
  await test.step("s7: Mein eigenes Profil öffnen", async () => {
    await page.goto("/?user=watp_lena");
  });
  await test.step("s8: Einstellungen öffnen und prüfen, ob ich angemeldet bin", async () => {
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
  });
  await test.step("s9", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s10", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s11", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s12", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect(page.getByText("Sign out", { exact: true }).nth(1)).toBeVisible(); // s12-visible-1
  });
  await test.step("s13: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s14: Zum eigenen Profil", async () => {
    await page.getByRole("button", { name: "Artist profile", exact: true }).click();
  });
  await test.step("s15: Edit Profile öffnen", async () => {
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
  });
  await test.step("s16: Profilbild hochladen und zuschneiden", async () => {
    await page.getByText("Click to choose a picture (1:1 crop)", { exact: true }).setInputFiles(fixture("avatar-square.png"));
    // Known bug s16-targetSize-1: this check was false when the path was recorded.
    await knownBug("s16-targetSize-1", async () => {
      await expect.poll(() => problems(page.getByRole("slider", { name: "Zoom", exact: true }), targetSize), { timeout: 2000 }).toEqual([]);
    });
    await expect.poll(() => problemsWithReducedMotion(page)).toEqual([]); // s16-reducedMotion-2
  });
  await test.step("s17: Zoom auf 2 erhöhen", async () => {
    await page.getByRole("slider", { name: "Zoom", exact: true }).fill("2");
  });
  await test.step("s18: Zuschnitt übernehmen", async () => {
    await page.getByRole("button", { name: "Use this crop", exact: true }).click();
  });
  await test.step("s19: Zum Banner-Abschnitt scrollen", async () => {
    await scrollArea(page.getByRole("heading", { name: "Edit Profile", exact: true }), "down");
  });
  await test.step("s20: Banner hochladen und zuschneiden", async () => {
    await page.getByText("Click to choose a banner (3:1 crop)", { exact: true }).setInputFiles(fixture("banner-wide.png"));
  });
  await test.step("s21: Banner-Zoom anpassen", async () => {
    await page.getByRole("slider", { name: "Zoom", exact: true }).fill("1.5");
  });
  await test.step("s22: Banner-Zuschnitt übernehmen", async () => {
    await page.getByRole("button", { name: "Use this crop", exact: true }).click();
  });
  await test.step("s23: Speichern-Button erreichen", async () => {
    await scrollArea(page.getByRole("textbox", { name: "Profile bio", exact: true }), "down");
  });
  await test.step("s24: Profilbild und Banner speichern", async () => {
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
  });
  await test.step("s25: Öffentliches Profil nach Medien-Speichern prüfen", async () => {
    await page.goto("/?user=watp_lena");
  });
  await test.step("s26: Eigenes Profil mit neuem Bild prüfen", async () => {
    await page.getByRole("button", { name: "Artist profile", exact: true }).click();
  });
  await test.step("s27: Gespeichertes Bild und Banner im Editor prüfen", async () => {
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
    await expect(page.getByText("Live preview", { exact: true })).toBeVisible(); // s27-visible-1
    await expect(page.getByText("Lena Architektin - Beats fuer ruhige Raeume. 🎧", { exact: true }).nth(1)).toBeVisible(); // s27-visible-2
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
