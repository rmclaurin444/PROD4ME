// Small a11y/header regression spec for the feed's comment send button and
// signed-in /explore header.
import { test, expect, devices } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const email = "for-you-a11y@example.com";
const username = "foryou_a11y";

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3100",
});

test.afterAll(async () => {
  await prisma.user.deleteMany({ where: { OR: [{ email }, { username }] } });
  await prisma.$disconnect();
});

test("comment send button is named and signed-in explore header hides auth links", async ({ page }) => {
  await prisma.user.deleteMany({ where: { OR: [{ email }, { username }] } });
  await prisma.user.create({
    data: {
      email,
      username,
      name: "For You A11y",
      role: "ARTIST",
      password: await bcrypt.hash("password123", 4),
      emailVerifiedAt: new Date(),
    },
  });
  const beat = await prisma.beat.findFirst({
    where: { exclusiveSold: false },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true },
  });
  expect(beat?.id).toBeTruthy();

  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(400);
  await page.getByLabel("Email, username, or phone").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.waitForURL(u => u.pathname === "/", { timeout: 15000 });
  await page.getByRole("button", { name: "Next beat", exact: true }).waitFor({ timeout: 10000 });

  await page.goto(`/?open=beat&id=${beat!.id}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByText(beat!.title, { exact: true }).first()).toBeVisible({ timeout: 10000 });
  await page.locator('button[aria-label^="Comment on beat"]').first().click();
  await expect(page.getByRole("button", { name: "Post comment", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close comments" }).click();

  await page.goto("/explore", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("link", { name: "Log in", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Sign up", exact: true })).toHaveCount(0);
});
