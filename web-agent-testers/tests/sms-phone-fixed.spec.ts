// Fixed-behavior regression spec for the Twilio/dev SMS phone verification flow.
// Run: WAT_PROFILE_NADIA_EMAIL=... WAT_PROFILE_NADIA_PASSWORD=... BASE_URL=http://localhost:3000 npx playwright test web-agent-testers/tests/sms-phone-fixed.spec.ts
import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["Desktop Chrome"],
  locale: "en-GB",
  baseURL: process.env.BASE_URL ?? "http://localhost:3000",
});

function param(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`Set ${name} to replay this test`);
  return value;
}

async function devCodeFromSection(page: import("@playwright/test").Page): Promise<string> {
  const section = page
    .getByRole("heading", { name: "Phone", exact: true })
    .locator("xpath=ancestor::section[1]");
  const text = await section.textContent();
  const match = text?.match(/verification code:\s*(\d{6})/i);
  if (!match) throw new Error(`Dev verification code not visible in Phone section: ${text}`);
  return match[1];
}

test("phone verification: errors stay inline, wrong codes retry, cancel keeps old phone", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByRole("textbox", { name: "Email, username, or phone", exact: true }).fill(
    param("WAT_PROFILE_NADIA_EMAIL")
  );
  await page.getByLabel("Password", { exact: true }).fill(param("WAT_PROFILE_NADIA_PASSWORD"));
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);

  await page.goto("/");
  await page.getByRole("button", { name: "Open settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await page.getByRole("heading", { name: "Phone", exact: true }).scrollIntoViewIfNeeded();

  const phoneSection = page
    .getByRole("heading", { name: "Phone", exact: true })
    .locator("xpath=ancestor::section[1]");
  const phoneButton = page.getByRole("button", { name: /(Change|Add) phone number/ });

  // Wrong password stays on the phone form with an inline error.
  await page.getByLabel("Phone number", { exact: true }).fill("+12025550151");
  await page.getByLabel("Current password for phone change", { exact: true }).fill("wrong-pass-987");
  await phoneButton.click();
  await expect(page.getByText("Incorrect password", { exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Phone verification code", exact: true })).toHaveCount(0);

  // Correct password opens code screen with destination, resend/back, and dev code.
  await page.getByLabel("Current password for phone change", { exact: true }).fill(
    param("WAT_PROFILE_NADIA_PASSWORD")
  );
  await phoneButton.click();
  await expect(page.getByRole("textbox", { name: "Phone verification code", exact: true })).toBeVisible();
  await expect(phoneSection).toContainText("+12025550151");
  await expect(page.getByRole("button", { name: "Resend code", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Back", exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Phone verification code", exact: true })).toBeFocused();
  const code = await devCodeFromSection(page);

  // Wrong code keeps the retry form, inline error, clears and refocuses code input.
  const codeInput = page.getByRole("textbox", { name: "Phone verification code", exact: true });
  await codeInput.fill("000000");
  await page.getByRole("button", { name: "Verify phone", exact: true }).click();
  await expect(page.getByText("Incorrect or expired code", { exact: true })).toBeVisible();
  await expect(codeInput).toBeVisible();
  await expect(codeInput).toHaveValue("");
  await expect(codeInput).toBeFocused();

  // Correct code verifies and promotes pending number.
  await codeInput.fill(code);
  await page.getByRole("button", { name: "Verify phone", exact: true }).click();
  await expect(page.getByText("Phone verified.", { exact: true }).last()).toBeVisible();
  await expect(phoneSection).toContainText("Verified");

  // Back cancels a pending change and leaves the verified number untouched.
  await page.getByLabel("Phone number", { exact: true }).fill("+12025550152");
  await page.getByLabel("Current password for phone change", { exact: true }).fill(
    param("WAT_PROFILE_NADIA_PASSWORD")
  );
  await phoneButton.click();
  await expect(codeInput).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByText("Phone verification cancelled.", { exact: true })).toBeVisible();
  await expect(phoneSection).toContainText("+12025550151");
  await expect(phoneSection).not.toContainText("+12025550152");
  await expect(codeInput).toHaveCount(0);

  // Removing the verified phone requires the password and updates locally.
  await page.getByLabel("Current password to remove phone", { exact: true }).fill(
    param("WAT_PROFILE_NADIA_PASSWORD")
  );
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText("Phone removed.", { exact: true })).toBeVisible();
  await expect(phoneSection).toContainText("No phone added");
});
