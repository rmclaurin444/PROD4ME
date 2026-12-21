// Own-beat signal regression spec: a producer viewing their own beat must not
// emit /api/events requests or store EngagementEvent rows for that beat.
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
  ...devices["Galaxy S24"],
  locale: "en-IN",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

test("producer viewing own beat sends no /api/events and stores no EngagementEvent rows", async ({ page }) => {
  const email = param("WAT_PRODUCER_EMAIL");
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      beats: { select: { id: true, title: true }, orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  expect(user?.beats[0]).toBeTruthy();
  const beat = user!.beats[0]!;
  const started = new Date();

  const requests: Array<{ beatId?: string; type?: string }> = [];
  page.on("request", req => {
    if (!req.url().includes("/api/events")) return;
    try {
      const body = req.postDataJSON() as { beatId?: string; type?: string };
      if (body?.beatId === beat.id) requests.push(body);
    } catch {
      // ignore non-JSON
    }
  });

  await page.goto(
    `/login?callbackUrl=${encodeURIComponent(`/?open=beat&id=${beat.id}`)}`,
    { waitUntil: "domcontentloaded" },
  );
  await page.waitForTimeout(450);
  await page.getByLabel("Email, username, or phone").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(param("WAT_PRODUCER_PASSWORD"));
  await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.waitForTimeout(900);
  await expect(page.getByText(beat.title, { exact: true }).first()).toBeVisible({ timeout: 15000 });

  await page.waitForTimeout(3400); // would trigger LISTEN / PLAY_50 on own beat
  await page.locator('button[aria-label^="Like beat"]').first().click();
  await page.waitForTimeout(200);
  await page.locator('button[aria-label^="Save beat"]').first().click();
  await page.waitForTimeout(200);
  await page.locator('button[aria-label^="Share beat"]').first().click();
  const copy = page.getByRole("button", { name: /^(Copy link|Share via…)$/ });
  if (await copy.count()) await copy.click();
  await page.waitForTimeout(200);
  await page.locator('button[aria-label^="Comment on beat"]').first().click();
  await page.getByLabel("Add a comment").fill("Own beat signal regression comment");
  await page.getByLabel("Add a comment").press("Enter");
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Close comments" }).click();
  const tag = page.locator("button").filter({ hasText: /^#/ }).first();
  if (await tag.count()) await tag.click();
  await page.waitForTimeout(700);

  const rows = await prisma.engagementEvent.findMany({
    where: { userId: user!.id, beatId: beat.id, createdAt: { gte: started } },
    select: { type: true },
  });
  expect(requests, "own-beat /api/events requests").toEqual([]);
  expect(rows.map(row => row.type), "own-beat EngagementEvent rows").toEqual([]);

  // Server-side guard: even a direct /api/events call for an own beat writes nothing.
  const direct = await page.evaluate(async (beatId) => {
    const res = await fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ beatId, type: "LIKE" }),
    });
    return { status: res.status, json: await res.json() };
  }, beat.id);
  expect(direct.status).toBe(200);
  expect(direct.json).toEqual({ ok: true, ownBeat: true });
  const rowsAfterDirect = await prisma.engagementEvent.findMany({
    where: { userId: user!.id, beatId: beat.id, createdAt: { gte: started } },
    select: { type: true },
  });
  expect(rowsAfterDirect.map(row => row.type), "own-beat rows after direct API call").toEqual([]);
});
