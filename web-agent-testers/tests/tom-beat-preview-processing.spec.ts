// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: tom-beat-preview-processing
// Trace hash: sha256:0301964241fa931af92abc736a2375a2476adc4ef15fb88c0e3cdcf18e722e9e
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

test("tom: Find out what the site offers and how to get in touch, in under two minutes.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_TOM_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_TOM_PASSWORD"));
  });
  await test.step("s5", async () => {
    await page.keyboard.press("Enter");
    await expect(page.getByText("Open PROD4ME", { exact: true })).toBeVisible(); // s5-visible-1
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/explore");
  });
  await test.step("s7", async () => {
    await scrollArea(page.getByRole("button", { name: "watp_ines beat · 0 streams", exact: true }).nth(0), "down");
  });
  await test.step("s8", async () => {
    await scrollArea(page.getByText("IO", { exact: true }).nth(1), "down");
  });
  await test.step("s9", async () => {
    await scrollArea(page.getByText("WP", { exact: true }).nth(0), "down");
  });
  await test.step("s10", async () => {
    await page.getByRole("link", { name: "Window Own Art Beat", exact: true }).click();
    await expect(page.getByText("50 streams", { exact: true })).toBeVisible(); // s10-visible-1
    // Known bug s10-notVisible-2: this check was false when the path was recorded.
    await knownBug("s10-notVisible-2", async () => {
      await expect(page.getByText("Preview is processing…", { exact: true }).filter({ visible: true })).toHaveCount(0, { timeout: 2000 });
    });
  });
});
