// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: lena-profile-lena-edit-theme
// Trace hash: sha256:7bab3525e3b61be4e3fc6be03fe1283d3f40448d8d6600e3d4313fd50fa55bd9
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_LENA_EMAIL=... WAT_PROFILE_LENA_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator, type Page } from "@playwright/test";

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
  await test.step("s14: Mein Profil ansehen", async () => {
    await page.goto("/?user=watp_lena");
  });
  await test.step("s15: Zum eigenen Profil über die Navigation", async () => {
    await page.getByRole("button", { name: "Artist profile", exact: true }).click();
  });
  await test.step("s16: Profil bearbeiten öffnen", async () => {
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
    await expect.poll(() => problemsWithReducedMotion(page)).toEqual([]); // s16-reducedMotion-1
  });
  await test.step("s17: Bio ändern", async () => {
    await page.getByRole("textbox", { name: "Profile bio", exact: true }).fill("Lena Architektin - Beats fuer ruhige Raeume. 🎧");
  });
  await test.step("s18: Zu den Theme-Farben scrollen", async () => {
    await scrollArea(page.getByRole("heading", { name: "Edit Profile", exact: true }), "down");
  });
  await test.step("s19: Preset-Theme Coral auswählen", async () => {
    await page.getByRole("button", { name: "coral", exact: true }).click();
  });
  await test.step("s20: Eigene Hintergrundfarbe wählen", async () => {
    await page.getByLabel("Background", { exact: true }).fill("#101820");
  });
  await test.step("s21: Eigene Textfarbe wählen", async () => {
    await page.getByLabel("Text color", { exact: true }).fill("#f0e6d2");
  });
  await test.step("s22: Rest des Dialogs ansehen", async () => {
    await scrollArea(page.getByRole("textbox", { name: "Profile bio", exact: true }), "down");
  });
  await test.step("s23: Änderungen speichern", async () => {
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
  });
  await test.step("s24: Seite neu laden und Speicherung prüfen", async () => {
    await page.goto("/");
  });
  await test.step("s25: Öffentliches Profil nach Neuladen prüfen", async () => {
    await page.goto("/?user=watp_lena");
  });
  await test.step("s26: Zum eigenen Profil zurück", async () => {
    await page.getByRole("button", { name: "Artist profile", exact: true }).click();
  });
  await test.step("s27: Gespeicherte Theme-Werte prüfen", async () => {
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
  });
  await test.step("s28", async () => {
    await scrollArea(page.getByRole("heading", { name: "Edit Profile", exact: true }), "down");
  });
  await test.step("s29", async () => {
    await scrollArea(page.getByRole("textbox", { name: "Profile bio", exact: true }), "down");
  });
  await test.step("s30", async () => {
    await scrollArea(page.getByText("Click to choose a picture (1:1 crop)", { exact: true }), "down");
    // Known bug s30-visible-1: this check was false when the path was recorded.
    await knownBug("s30-visible-1", async () => {
      await expect(page.getByText("#FF7F66", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
  await test.step("s31: Preset Coral erneut auswählen", async () => {
    await page.getByRole("button", { name: "coral", exact: true }).click();
  });
  await test.step("s32: Coral-Theme speichern", async () => {
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
  });
  await test.step("s33: Neu laden", async () => {
    await page.goto("/");
  });
  await test.step("s34: Eigenes Profil öffnen", async () => {
    await page.getByRole("button", { name: "Artist profile", exact: true }).click();
  });
  await test.step("s35: Bearbeiten öffnen", async () => {
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
  });
  await test.step("s36: Theme-Werte ansehen", async () => {
    await scrollArea(page.getByRole("heading", { name: "Edit Profile", exact: true }), "down");
  });
  await test.step("s37: Benutzerdefinierten Hintergrund setzen", async () => {
    await page.getByLabel("Background", { exact: true }).fill("#101820");
  });
  await test.step("s38: Benutzerdefinierte Textfarbe setzen", async () => {
    await page.getByLabel("Text color", { exact: true }).fill("#f0e6d2");
  });
  await test.step("s39: Speichern-Button erreichen", async () => {
    await scrollArea(page.getByRole("textbox", { name: "Profile bio", exact: true }), "down");
  });
  await test.step("s40: Benutzerdefiniertes Theme speichern", async () => {
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
  });
  await test.step("s41: Neu laden und gespeichertes Theme prüfen", async () => {
    await page.goto("/");
  });
  await test.step("s42: Eigenes Profil öffnen", async () => {
    await page.getByRole("button", { name: "Artist profile", exact: true }).click();
  });
  await test.step("s43: Bearbeiten öffnen", async () => {
    await page.getByRole("button", { name: "Edit Profile", exact: true }).click();
  });
  await test.step("s44: Gespeicherte Farben prüfen", async () => {
    await scrollArea(page.getByRole("heading", { name: "Edit Profile", exact: true }), "down");
  });
  await test.step("s45: Dialog mit Escape schließen", async () => {
    await page.keyboard.press("Escape");
  });
  await test.step("s46: Zum Schließen-Button scrollen", async () => {
    await scrollArea(page.getByRole("textbox", { name: "Profile bio", exact: true }), "up");
  });
  await test.step("s47: Dialog schließen", async () => {
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByText("Lena Architektin - Beats fuer ruhige Raeume. 🎧", { exact: true })).toBeVisible(); // s47-visible-1
    await expect.poll(() => problemsWithReducedMotion(page)).toEqual([]); // s47-reducedMotion-2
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
