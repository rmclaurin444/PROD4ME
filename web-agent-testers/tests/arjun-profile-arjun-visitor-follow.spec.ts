// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: arjun-profile-arjun-visitor-follow
// Trace hash: sha256:eaaae69881b5887987fdf0b21736c6ca37609bb38ffd66c46dc36670838e846b
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PROFILE_ARJUN_EMAIL=... WAT_PROFILE_ARJUN_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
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
  await test.step("s2: Sign in to edit my profile", async () => {
    await page.getByRole("link", { name: "Log in", exact: true }).click();
  });
  await test.step("s3", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PROFILE_ARJUN_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_ARJUN_PASSWORD"));
  });
  await test.step("s5", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
  });
  await test.step("s6", async () => {
    await page.getByRole("link", { name: "Open PROD4ME", exact: true }).click();
  });
  await test.step("s7", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
    await expect(page.getByText("Edit Profile", { exact: true })).toBeVisible(); // s7-visible-1
  });
  await test.step("s8: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s9: Visit an empty producer profile", async () => {
    await page.goto("/?user=watt_arjun");
  });
  await test.step("s10: Check Playlists empty state", async () => {
    await page.getByRole("button", { name: "Playlists", exact: true }).click();
  });
  await test.step("s11: Follow this producer", async () => {
    await page.getByRole("button", { name: "Follow", exact: true }).click();
    await expect(page.getByText("36 followers · 4 following", { exact: true })).toBeVisible(); // s11-visible-1
  });
  await test.step("s12", async () => {
    await page.goto("/?user=watt_arjun");
  });
  await test.step("s13: Open followers list", async () => {
    await page.getByRole("button", { name: "36 followers", exact: true }).click();
  });
  await test.step("s14", async () => {
    await scrollArea(page.getByRole("heading").nth(2), "down");
  });
  await test.step("s15: Close followers list", async () => {
    await page.keyboard.press("Escape");
  });
  await test.step("s16", async () => {
    await scrollArea(page.getByRole("button", { name: "Dev Producer 5 Dev Producer 5 @dev_producer_5", exact: true }), "up");
  });
  await test.step("s17: Close followers list", async () => {
    await page.getByRole("button", { name: "Close list", exact: true }).click();
  });
  await test.step("s18: Open following list", async () => {
    await page.getByRole("button", { name: "4 following", exact: true }).click();
  });
  await test.step("s19", async () => {
    await page.getByRole("button", { name: "Close list", exact: true }).click();
  });
  await test.step("s20: Message this producer", async () => {
    await page.getByRole("button", { name: "Message", exact: true }).click();
  });
  await test.step("s21", async () => {
    await page.goto("/?user=watt_arjun");
  });
  await test.step("s22: Unfollow", async () => {
    await page.getByRole("button", { name: "Following", exact: true }).click();
    await expect(page.getByText("35 followers · 4 following", { exact: true })).toBeVisible(); // s22-visible-1
  });
  await test.step("s23", async () => {
    await page.goto("/?user=watt_arjun");
  });
  await test.step("s24", async () => {
    await page.goto("/?user=watp_arjun");
  });
  await test.step("s25: Check empty following list", async () => {
    await page.getByRole("button", { name: "0 following", exact: true }).click();
    await expect(page.getByText("Not following anyone yet.", { exact: true })).toBeVisible(); // s25-visible-1
  });
  await test.step("s26", async () => {
    await page.getByRole("button", { name: "Close list", exact: true }).click();
  });
});
