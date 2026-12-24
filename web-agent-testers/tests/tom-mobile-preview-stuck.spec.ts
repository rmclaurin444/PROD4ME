// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: tom-mobile-preview-stuck
// Trace hash: sha256:8a33318eacdbe1fe1a0818ebd2a8bc1d4dc92453498873324baa23d129a627db
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator } from "@playwright/test";

test.use({
  ...devices["iPhone SE"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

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

test("tom: Find out what the site offers and how to get in touch, in under two minutes.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: turn sound on for the beat", async () => {
    await page.getByRole("button").nth(4).click();
  });
  await test.step("s3: try turning sound on again", async () => {
    await page.getByRole("button", { name: "Unmute beat", exact: true }).nth(0).click();
    await expect(page.getByRole("button", { name: "Mute beat", exact: true })).toBeVisible(); // s3-visible-1
  });
  await test.step("s4: move to the next beat in the feed", async () => {
    await scrollArea(page.getByText("IO", { exact: true }).nth(0), "down");
  });
  await test.step("s5: try to play the next beat by tapping its waveform", async () => {
    await page.getByRole("slider", { name: "Seek within beat", exact: true }).nth(1).click();
  });
  await test.step("s6: toggle sound off", async () => {
    await page.getByRole("button", { name: "Mute beat", exact: true }).click();
  });
  await test.step("s7: turn sound back on to play this beat", async () => {
    await page.getByRole("button", { name: "Unmute beat", exact: true }).nth(1).click();
  });
  await test.step("s8: go to the next beat", async () => {
    await scrollArea(page.getByText("IO", { exact: true }).nth(1), "down");
    // Known bug s8-visible-1: this check was false when the path was recorded.
    await knownBug("s8-visible-1", async () => {
      await expect(page.getByText("Mute beat", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
});
