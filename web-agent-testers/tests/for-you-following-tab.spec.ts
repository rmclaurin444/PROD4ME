// Following tab regression spec: after following a producer, switching to the
// Following tab must render that producer's newest beats (not the stale empty
// state caused by a stale feedMode closure in loadFeed).
import { test, expect, devices } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const email = "for-you-followtab@example.com";
const username = "foryou_followtab";

test.setTimeout(60000);

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

test.afterAll(async () => {
  await prisma.user.deleteMany({ where: { OR: [{ email }, { username }] } });
  await prisma.$disconnect();
});

test("Following tab shows newest beats from followed producer", async ({ page }) => {
  await prisma.user.deleteMany({ where: { OR: [{ email }, { username }] } });
  const password = await bcrypt.hash("password123", 4);
  await prisma.user.create({
    data: {
      email,
      username,
      name: "For You Follow Tab",
      role: "ARTIST",
      password,
      emailVerifiedAt: new Date(),
    },
  });

  const producer = await prisma.user.findFirst({
    where: { role: "PRODUCER", beats: { some: { exclusiveSold: false } } },
    select: { id: true, username: true },
  });
  expect(producer).toBeTruthy();
  const beat = await prisma.beat.findFirst({
    where: { producerId: producer!.id, exclusiveSold: false },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { title: true },
  });
  expect(beat?.title).toBeTruthy();

  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(400);
  await page.getByLabel("Email, username, or phone").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.waitForTimeout(900);
  await page.waitForURL(u => u.pathname === "/", { timeout: 15000 });
  await page.getByRole("button", { name: "Next beat", exact: true }).waitFor({ timeout: 10000 });

  const followStatus = await page.evaluate(async (producerId) => {
    const res = await fetch(`/api/follows/${producerId}`, { method: "POST" });
    return res.status;
  }, producer!.id);
  expect(followStatus).toBe(200);

  const followingResponse = page.waitForResponse(
    res => res.url().includes("/api/feed") && res.url().includes("mode=following"),
    { timeout: 10000 },
  );
  await page.getByRole("button", { name: "Following", exact: true }).click();
  expect((await followingResponse).status()).toBe(200);
  await expect(page.getByText(beat!.title, { exact: true }).first()).toBeVisible({ timeout: 8000 });
  await expect(page.getByText("No new beats from people you follow yet", { exact: true })).toHaveCount(0);
});
