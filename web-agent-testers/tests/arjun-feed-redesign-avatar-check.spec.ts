// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-feed-redesign-avatar-check
// Trace hash: sha256:bb51b3026d68d1ef66bdd0876c264b803b0ccfcf1fc6e940a2bc4d37a51ef109
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_TARGET_ARJUN_EMAIL=... WAT_TARGET_ARJUN_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices, type Locator } from "@playwright/test";

test.use({
  ...devices["Galaxy S24"],
  locale: "en-IN",
  contrast: "more",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

/** A value given at replay time, never stored in the test. */
function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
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

test("arjun: Reach the main action of the site as fast as possible and report what slows him down.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2", async () => {
    await page.goto("/login");
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_TARGET_ARJUN_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_TARGET_ARJUN_PASSWORD"));
  });
  await test.step("s5", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
    await expect(page.getByText("For You", { exact: true })).toBeVisible(); // s6-visible-1
    await expect(page.getByText("Only artist accounts can buy licenses", { exact: true }).nth(0)).toBeVisible(); // s6-visible-2
  });
  await test.step("s7: look at the next producer avatar", async () => {
    await scrollArea(page.getByText("D8", { exact: true }).nth(0), "down");
  });
  await test.step("s8: look at another producer avatar", async () => {
    await scrollArea(page.getByText("D9", { exact: true }), "down");
    await expect(page.getByText("Only artist accounts can buy licenses", { exact: true }).nth(2)).toBeVisible(); // s8-visible-1
  });
  await test.step("s9: check Following feed avatars", async () => {
    await page.getByRole("button", { name: "Following", exact: true }).click();
    await expect(page.getByText("Following", { exact: true })).toBeVisible(); // s9-visible-1
  });
});
