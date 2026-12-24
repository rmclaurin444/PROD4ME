// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-explore-guest-preview
// Trace hash: sha256:8c9c8610c970601ecefa3f9eadd7b5a67ab8378427cd2dec725eef01ff9d6a45
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator } from "@playwright/test";

test.use({
  ...devices["Galaxy S24"],
  locale: "en-IN",
  contrast: "more",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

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

test("arjun: Reach the main action of the site as fast as possible and report what slows him down.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: tap unmute on the first beat", async () => {
    await page.getByRole("button", { name: "Unmute beat", exact: true }).nth(0).click();
  });
  await test.step("s3: move to the next beat", async () => {
    await scrollArea(page.getByText("IO", { exact: true }).nth(0), "down");
  });
  await test.step("s4: unmute the next beat preview", async () => {
    await page.getByRole("button").nth(10).click();
  });
  await test.step("s5: tap sound control again on tone a", async () => {
    await page.getByRole("button", { name: "Unmute beat", exact: true }).nth(1).click();
    await expect(page.getByText("Preview unavailable", { exact: true }).filter({ visible: true })).toHaveCount(0); // s5-notVisible-1
    await expect(page.getByText("tone a", { exact: true })).toBeVisible(); // s5-visible-2
    await expect(page.getByRole("button", { name: "Mute beat", exact: true })).toBeVisible(); // s5-visible-3
  });
});
