import { test, expect } from "@playwright/test";

test.describe("smoke — public surface", () => {
  test("home page renders and exposes primary navigation", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/CyberMobilePenTest|Mobile|Security/i);
    // Sanity: at least one visible link to a main workspace section.
    const nav = page.getByRole("link").first();
    await expect(nav).toBeVisible();
  });

  test("auth page loads and shows sign-in form", async ({ page }) => {
    await page.goto("/auth");
    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByLabel(/password/i)).toBeVisible();
  });

  test("threat intelligence page renders CVE list", async ({ page }) => {
    await page.goto("/threat-intel");
    // Text present in the enriched CVE dataset (heading or table cell).
    await expect(page.getByText(/CVE-/).first()).toBeVisible({ timeout: 15_000 });
  });
});
