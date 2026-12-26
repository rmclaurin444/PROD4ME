// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: nadia-bulk-new-playlist-standalone
// Trace hash: sha256:588738213b4c0c204a216d6b8f09f12e882b87d9e89897c6c28398390f72e593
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
  await test.step("s7: Open upload for a standalone beat plus a new-playlist row", async () => {
    await page.getByRole("button", { name: "Upload beat", exact: true }).click();
  });
  await test.step("s8", async () => {
    await page.getByRole("button", { name: "Bulk upload", exact: true }).click();
  });
  await test.step("s9: Add two beats: one standalone, one for a new playlist", async () => {
    await page.getByRole("button", { name: "Upload audio files (up to 25)", exact: true }).setInputFiles([fixture("tone-a.wav"), fixture("tone-b.wav")]);
  });
  await test.step("s10", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s11: Name the standalone beat", async () => {
    await page.getByRole("textbox", { name: "Title for tone-a.wav", exact: true }).fill("Nadia Solo QA");
  });
  await test.step("s12: Name the playlist beat", async () => {
    await page.getByRole("textbox", { name: "Title for tone-b.wav", exact: true }).fill("Nadia List QA");
  });
  await test.step("s13: Give standalone beat its own square artwork", async () => {
    await page.getByRole("button", { name: "Add artwork for Nadia Solo QA", exact: true }).setInputFiles(fixture("avatar-square.png"));
  });
  await test.step("s14", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s15: Create a new playlist from the row dropdown", async () => {
    await page.getByRole("combobox", { name: "Playlist for Nadia List QA", exact: true }).selectOption({ label: "+ New playlist…" });
  });
  await test.step("s16: Name new playlist", async () => {
    await page.getByRole("textbox", { name: "Playlist title", exact: true }).fill("Nadia Row Playlist QA");
  });
  await test.step("s17: Give new playlist a cover", async () => {
    await page.getByRole("button", { name: "Upload playlist cover artwork", exact: true }).setInputFiles(fixture("avatar-wide.png"));
  });
  await test.step("s18: Create playlist and attach to the row", async () => {
    await page.getByRole("button", { name: "Create playlist", exact: true }).click();
    await expect(page.getByText("Inherits “Nadia Row Playlist QA” artwork", { exact: true })).toBeVisible(); // s18-visible-1
    await expect(page.getByText("Custom artwork", { exact: true })).toBeVisible(); // s18-visible-2
  });
  await test.step("s19: Publish standalone beat and playlist beat", async () => {
    await page.getByRole("button", { name: "Publish · 2 beats", exact: true }).click();
  });
  await test.step("s20: Check profile immediately after publishing", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  });
  await test.step("s21", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    // Known bug s21-visible-1: this check was false when the path was recorded.
    await knownBug("s21-visible-1", async () => {
      await expect(page.getByText("Open Nadia Solo QA", { exact: true })).toBeVisible({ timeout: 2000 });
    });
  });
  await test.step("s22: Reload app and check profile now lists new beats", async () => {
    await page.goto("/");
  });
  await test.step("s23", async () => {
    await page.getByRole("button", { name: "Profile", exact: true }).click();
  });
  await test.step("s24", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect(page.getByRole("button", { name: "Open Nadia List QA", exact: true })).toBeVisible(); // s24-visible-1
    await expect(page.getByRole("button", { name: "Open Nadia Solo QA", exact: true })).toBeVisible(); // s24-visible-2
  });
  await test.step("s25", async () => {
    await page.evaluate(() => window.scrollBy(0, -Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s26: Open playlists to verify new playlist", async () => {
    await page.getByRole("button", { name: "Playlists", exact: true }).click();
  });
  await test.step("s27", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect(page.getByRole("button").nth(14)).toBeVisible(); // s27-visible-1
  });
  await test.step("s28: Open the new playlist with one inherited-artwork beat", async () => {
    await page.getByRole("button").nth(14).click();
  });
  await test.step("s29", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
    await expect(page.getByRole("button", { name: "Open Nadia List QA", exact: true })).toBeVisible(); // s29-visible-1
  });
});
