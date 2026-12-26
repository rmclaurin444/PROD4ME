// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-bulk-artwork-publish
// Trace hash: sha256:1f712f3d0b1313de58b7058fe82d12a80834489285ac0977aa0dabf03043bf40
// Do not edit by hand. Change the trace and compile again.
// Run: WAT_PRODUCER_EMAIL=... WAT_PRODUCER_PASSWORD=... BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";
import { dirname, join } from "node:path";

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

/** A value given at replay time, never stored in the test. */
function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
}

/** A file of the fixtures folder, the folder next to the one this test is in. */
function fixture(name: string): string {
  return join(dirname(test.info().file), "..", "fixtures", name);
}

test("nadia: Understand what the site offers and its price, then do the main action end to end.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/");
  });
  await test.step("s2: Sign in as test producer to upload beats", async () => {
    await page.goto("/login");
  });
  await test.step("s3: Use test producer account", async () => {
    await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(param("WAT_PRODUCER_EMAIL"));
  });
  await test.step("s4", async () => {
    await page.getByLabel("Password", { exact: true }).fill(param("WAT_PRODUCER_PASSWORD"));
  });
  await test.step("s5: Submit login", async () => {
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Sign out", { exact: true })).toBeVisible(); // s5-visible-1
  });
  await test.step("s6: Open the site, signed in", async () => {
    await page.goto("/");
  });
  await test.step("s7: Open upload area", async () => {
    await page.getByRole("button", { name: "Upload beat", exact: true }).click();
  });
  await test.step("s8: Choose bulk upload", async () => {
    await page.getByRole("button", { name: "Bulk upload", exact: true }).click();
  });
  await test.step("s9: Add three beats to upload in bulk", async () => {
    await page.getByRole("button", { name: "Upload audio files (up to 25)", exact: true }).setInputFiles([fixture("tone-a.wav"), fixture("tone-b.wav"), fixture("tone-c.wav")]);
  });
  await test.step("s10", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s11", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s12", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s13", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s14", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s15", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s16", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s17", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s18: Give tone-a its own square artwork", async () => {
    await page.getByRole("button", { name: "Add artwork for tone a", exact: true }).setInputFiles(fixture("avatar-square.png"));
  });
  await test.step("s19: Give tone-b a different replacement artwork", async () => {
    await page.getByRole("button", { name: "Add artwork for tone b", exact: true }).setInputFiles(fixture("avatar-replacement.png"));
  });
  await test.step("s20: Give tone-c a wide artwork", async () => {
    await page.getByRole("button", { name: "Add artwork for tone c", exact: true }).setInputFiles(fixture("avatar-wide.png"));
  });
  await test.step("s21: Remove tone-b custom artwork to see it return to default", async () => {
    await page.getByRole("button", { name: "Remove artwork", exact: true }).nth(1).click();
  });
  await test.step("s22: Assign tone-b to a new playlist so it can inherit its cover", async () => {
    await page.getByRole("combobox", { name: "Playlist for tone b", exact: true }).selectOption({ label: "+ New playlist…" });
  });
  await test.step("s23: Name the new playlist", async () => {
    await page.getByRole("textbox", { name: "Playlist title", exact: true }).fill("Nadia Bulk QA 1226");
  });
  await test.step("s24: Give playlist a cover image", async () => {
    await page.getByRole("button", { name: "Upload playlist cover artwork", exact: true }).setInputFiles(fixture("avatar-replacement.png"));
  });
  await test.step("s25: Create playlist", async () => {
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
  });
  await test.step("s26", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s27: Open new playlist from Apply to all", async () => {
    await page.getByRole("button", { name: "NEW PLAYLIST", exact: true }).click();
  });
  await test.step("s28", async () => {
    await page.getByRole("textbox", { name: "Playlist title", exact: true }).fill("Nadia Bulk QA 1226B");
  });
  await test.step("s29: Create playlist to apply to all rows", async () => {
    await page.getByRole("button", { name: "Create playlist", exact: true }).click();
  });
  await test.step("s30: Edit draft playlist to add its cover", async () => {
    await page.getByRole("button", { name: "Edit", exact: true }).click();
  });
  await test.step("s31: Set draft playlist cover", async () => {
    await page.getByRole("button", { name: "Upload playlist cover artwork", exact: true }).setInputFiles(fixture("avatar-replacement.png"));
  });
  await test.step("s32: Save playlist changes", async () => {
    await page.getByRole("button", { name: "Save playlist", exact: true }).click();
  });
  await test.step("s33: Apply new playlist to all rows", async () => {
    await page.getByRole("button", { name: "APPLY PLAYLIST", exact: true }).click();
  });
  await test.step("s34", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s35", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s36", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s37", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s38: Publish the three bulk-uploaded beats", async () => {
    await page.getByRole("button", { name: "Publish · 3 beats", exact: true }).click();
  });
  await test.step("s39: Check published beats on profile", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  });
  await test.step("s40", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s41", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s42", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s43: Check profile playlists", async () => {
    await page.getByRole("button", { name: "Playlists", exact: true }).click();
  });
  await test.step("s44", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s45", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s46: Check Discover feed for published beats", async () => {
    await page.getByRole("button", { name: "Discover", exact: true }).click();
  });
  await test.step("s47: Refresh feed to see newly published beats", async () => {
    await page.getByRole("button", { name: "Refresh feed", exact: true }).click();
  });
  await test.step("s48: Open Dashboard to check published beats", async () => {
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  });
  await test.step("s49: Open Studio to inspect my published beats", async () => {
    await page.getByRole("link", { name: "Studio", exact: true }).click();
  });
  await test.step("s50: Reload app to check if profile reflects published beats", async () => {
    await page.goto("/");
  });
  await test.step("s51: Check profile after full reload", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  });
  await test.step("s52", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s53", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s54: Open Playlists tab on profile", async () => {
    await page.getByRole("button", { name: "Playlists", exact: true }).click();
  });
  await test.step("s55", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s56: Open the published playlist to check its beats' artwork", async () => {
    await page.getByRole("button").nth(14).click();
  });
  await test.step("s57", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s58: Check Discover feed for the published beats and their artwork", async () => {
    await page.goto("/explore");
  });
  await test.step("s59: Browse next beat in feed to find newly published beats", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(0).click();
  });
  await test.step("s60: Browse next beat in feed to find newly published beats", async () => {
    await page.getByText("Beat 2", { exact: true }).click();
  });
  await test.step("s61: Browse next beat in feed to find newly published beats", async () => {
    await page.getByText("Beat 2", { exact: true }).click();
  });
  await test.step("s62: Browse next beat in feed to find newly published beats", async () => {
    await page.getByText("Beat 2", { exact: true }).click();
  });
  await test.step("s63: Browse next beat in feed to find newly published beats", async () => {
    await page.getByText("Beat 2", { exact: true }).click();
  });
  await test.step("s64: Browse next beat in feed to find newly published beats", async () => {
    await page.getByText("Beat 2", { exact: true }).click();
  });
  await test.step("s65: Browse next beat in feed to find newly published beats", async () => {
    await page.getByText("Beat 2", { exact: true }).click();
  });
  await test.step("s66: Browse next beat in feed to find newly published beats", async () => {
    await page.getByText("Beat 2", { exact: true }).click();
  });
  await test.step("s67: Browse next beat in feed to find newly published beats", async () => {
    await page.getByText("Beat 2", { exact: true }).click();
  });
  await test.step("s68: Browse next beat in feed to find newly published beats", async () => {
    await page.getByText("Beat 2", { exact: true }).click();
  });
  await test.step("s69: Browse next beat in feed to find newly published beats", async () => {
    await page.getByText("Beat 2", { exact: true }).click();
  });
  await test.step("s70: Browse next beat in feed to find newly published beats", async () => {
    await page.getByText("Beat 2", { exact: true }).click();
  });
  await test.step("s71: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(1).click();
  });
  await test.step("s72: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(2).click();
  });
  await test.step("s73: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(3).click();
  });
  await test.step("s74: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(4).click();
  });
  await test.step("s75: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(5).click();
  });
  await test.step("s76: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(6).click();
  });
  await test.step("s77: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(7).click();
  });
  await test.step("s78: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(8).click();
  });
  await test.step("s79: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(9).click();
  });
  await test.step("s80: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(10).click();
  });
  await test.step("s81: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(11).click();
  });
  await test.step("s82: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(12).click();
  });
  await test.step("s83: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(13).click();
  });
  await test.step("s84: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(14).click();
  });
  await test.step("s85: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(15).click();
  });
  await test.step("s86: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(16).click();
  });
  await test.step("s87: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(17).click();
  });
  await test.step("s88: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(18).click();
  });
  await test.step("s89: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(19).click();
  });
  await test.step("s90: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(20).click();
  });
  await test.step("s91: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(21).click();
  });
  await test.step("s92: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(22).click();
  });
  await test.step("s93: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(23).click();
  });
  await test.step("s94: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(24).click();
  });
  await test.step("s95: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(25).click();
  });
  await test.step("s96: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(26).click();
  });
  await test.step("s97: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(27).click();
  });
  await test.step("s98: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(28).click();
  });
  await test.step("s99: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(29).click();
  });
  await test.step("s100: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(30).click();
  });
  await test.step("s101: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(31).click();
  });
  await test.step("s102: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(32).click();
  });
  await test.step("s103: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(33).click();
  });
  await test.step("s104: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(34).click();
  });
  await test.step("s105: Next beat", async () => {
    await page.getByRole("button", { name: "Next beat", exact: true }).nth(35).click();
  });
  await test.step("s106: Return to profile to check published beats", async () => {
    await page.goto("/");
  });
  await test.step("s107: Open profile", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  });
  await test.step("s108", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect(page.getByRole("button", { name: "Open tone c", exact: true })).toBeVisible(); // s108-visible-1
    await expect(page.getByRole("button", { name: "Open tone b", exact: true })).toBeVisible(); // s108-visible-2
    await expect(page.getByRole("button", { name: "Open tone a", exact: true })).toBeVisible(); // s108-visible-3
  });
  await test.step("s109", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s110: Open profile playlists", async () => {
    await page.getByRole("button", { name: "Playlists", exact: true }).click();
  });
  await test.step("s111", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect(page.getByRole("button").nth(14)).toBeVisible(); // s111-visible-1
  });
  await test.step("s112: Open published playlist", async () => {
    await page.getByRole("button").nth(14).click();
  });
  await test.step("s113", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect(page.getByRole("button", { name: "Open tone a", exact: true })).toBeVisible(); // s113-visible-1
    await expect(page.getByRole("button", { name: "Open tone b", exact: true })).toBeVisible(); // s113-visible-2
    await expect(page.getByRole("button", { name: "Open tone c", exact: true })).toBeVisible(); // s113-visible-3
  });
});
