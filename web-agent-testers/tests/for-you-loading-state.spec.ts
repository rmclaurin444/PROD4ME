// Loading / deep-link regression spec: signed-in cold load must say "Loading
// your feed…" (never "No beats yet"), and a beat deep link must not flash a
// different feed beat while the requested beat is being fetched.
import { test, expect, devices } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
}

test.setTimeout(60000);

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function fillLogin(page: import("@playwright/test").Page) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(400);
  await page.getByLabel("Email, username, or phone").fill(param("WAT_TRAP_EMAIL"));
  await page.getByLabel("Password", { exact: true }).fill(param("WAT_TRAP_PASSWORD"));
}

test("signed-in cold load shows loading state, never misleading no-beats empty state", async ({ page }) => {
  let releaseFeed!: () => void;
  const feedGate = new Promise<void>(resolve => { releaseFeed = resolve; });
  let markFeedStarted!: () => void;
  const feedStarted = new Promise<void>(resolve => { markFeedStarted = resolve; });
  let started = false;
  await page.route("**/api/feed*", async route => {
    if (!started) {
      started = true;
      markFeedStarted();
    }
    await feedGate;
    await route.continue().catch(() => {});
  });
  try {
    await fillLogin(page);
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.waitForTimeout(900);
    await page.waitForURL(u => u.pathname === "/", { timeout: 15000 });
    await feedStarted;
    await expect(page.getByText("Loading your feed…", { exact: true })).toBeVisible({ timeout: 2000 });
    await expect(page.getByText("No beats yet", { exact: true })).toHaveCount(0);
  } finally {
    releaseFeed();
  }
  await expect(page.getByRole("button", { name: "Next beat", exact: true })).toBeVisible({ timeout: 10000 });
});

test("beat deep link shows a loading placeholder instead of another beat", async ({ page }) => {
  const beat = await prisma.beat.findFirst({
    where: { exclusiveSold: false },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true },
  });
  expect(beat?.id).toBeTruthy();

  await fillLogin(page);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.waitForTimeout(900);
  await page.waitForURL(u => u.pathname === "/", { timeout: 15000 });
  await page.getByRole("button", { name: "Next beat", exact: true }).waitFor({ timeout: 10000 });

  let releaseBeat!: () => void;
  const beatGate = new Promise<void>(resolve => { releaseBeat = resolve; });
  let markBeatStarted!: () => void;
  const beatStarted = new Promise<void>(resolve => { markBeatStarted = resolve; });
  let started = false;
  await page.route(`**/api/beats/${beat!.id}`, async route => {
    if (!started) {
      started = true;
      markBeatStarted();
    }
    await beatGate;
    await route.continue().catch(() => {});
  });
  try {
    await page.goto(`/?open=beat&id=${beat!.id}`, { waitUntil: "domcontentloaded" });
    await beatStarted;
    await expect(page.getByText("Loading beat…", { exact: true })).toBeVisible({ timeout: 3000 });
  } finally {
    releaseBeat();
  }
  await expect(page.getByText(beat!.title, { exact: true }).first()).toBeVisible({ timeout: 10000 });
});
