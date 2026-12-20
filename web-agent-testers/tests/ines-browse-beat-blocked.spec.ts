// Compiled by web-agent-testers from an Explore-Compile-Replay trace.
// https://github.com/pierridotite/web-agent-testers
// Trace: ines-browse-beat-blocked
// Trace hash: sha256:5e01bf2eef3f2543196427edfe2b12bd73b9aa535481a1730227047e10647747
// Do not edit by hand. Change the trace and compile again.
// Run: BASE_URL=https://your.site npx playwright test <this file>
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Desktop Firefox"],
  locale: "es-ES",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

test("ines: Do the main action end to end, and report anything that looks broken or does not respond in Firefox.", async ({ page }) => {
  await test.step("s1: Open the site", async () => {
    await page.goto("/explore");
  });
  await test.step("s2: open the beat", async () => {
    await page.getByRole("heading", { name: "Rec Beat G5K4", exact: true }).click();
  });
  await test.step("s3: quiero comprar", async () => {
    await page.getByText("from $19", { exact: true }).click();
  });
  await test.step("s4", async () => {
    await page.evaluate(() => window.scrollBy(0, Math.round(window.innerHeight * 0.6)));
  });
  await test.step("s5: abrir el beat/productor", async () => {
    await page.getByRole("button", { name: "RE rec_producer_1 beat · 0 streams", exact: true }).click();
  });
});
