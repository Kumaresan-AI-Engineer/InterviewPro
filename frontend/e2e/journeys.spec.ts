import { expect, test, type Page } from "@playwright/test";

const PW = "Demo@12345";
async function login(page: Page, handle: string) {
  await page.goto("/login");
  await page.getByLabel("Work email").fill(`${handle}@northwind.example`);
  await page.getByLabel("Password", { exact: true }).fill(PW);
  await page.getByRole("button", { name: /^Sign in/ }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test("auth guard redirects anonymous users and rejects bad credentials", async ({ page }) => {
  await page.goto("/companies");
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel("Work email").fill("priya.nair@northwind.example");
  await page.getByLabel("Password", { exact: true }).fill("wrong");
  await page.getByRole("button", { name: /^Sign in/ }).click();
  await expect(page.locator("[role=alert]:not(#__next-route-announcer__)")).toContainText(/incorrect/i);
});

test("SSO button explains missing configuration instead of faking it", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /ERP \/ SSO/ }).click();
  await expect(page.getByText(/isn.t configured/)).toBeVisible();
});

test("Journey 1: dashboard → company → graph → hover developer → questions → attempt → round → answers", async ({ page }) => {
  await login(page, "priya.nair");
  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening), Priya/ })).toBeVisible();
  await expect(page.getByText("Extracted questions")).toBeVisible();

  await page.getByRole("link", { name: "Client Companies" }).first().click();
  await page.getByRole("link", { name: /Quanta Telecom/ }).first().click();
  await expect(page).toHaveURL(/\/companies\/[a-f0-9]+/);

  // interactive React Flow graph with developer nodes
  const node = page.locator(".react-flow__node").filter({ has: page.locator('[aria-label*="interview attempt"]') }).first();
  await expect(node).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(2500); // let the initial fit-to-view animation settle before hovering
  await node.hover();
  const card = page.getByRole("dialog", { name: /interview summary/ });
  await expect(card).toBeVisible();
  await expect(card).toContainText(/rounds/i);
  await card.getByRole("link", { name: /View Questions/ }).click();

  // developer profile with attempt + round tabs
  await expect(page).toHaveURL(/\/developers\/[a-f0-9]+\?.*company=/);
  await expect(page.getByRole("tab", { name: /Attempt/ }).first()).toBeVisible();
  await page.getByRole("tab", { name: /Round/ }).first().click();
  const firstCard = page.locator("[data-question-id]").first();
  await firstCard.getByRole("button", { expanded: false }).first().click();
  await expect(firstCard.getByText("Original answer")).toBeVisible();
  await expect(firstCard.getByText("AI-improved answer")).toBeVisible();
});

test("Journey 2: submit (paste) → extraction → employee read-only → reviewer publishes → visible in bank", async ({ page, browser }) => {
  await login(page, "priya.nair");
  await page.goto("/submit");
  // step 1: company
  await page.getByRole("radio", { name: /Solace Energy/ }).click();
  await page.getByRole("button", { name: /Continue/ }).click();
  // step 2: details
  await page.getByLabel(/Job role|Role/).first().fill("Cloud Engineer");
  await page.locator("#interview-date").fill("2026-03-10");
  await page.locator("#experience-level").selectOption({ index: 3 });
  await page.getByRole("radio", { name: /Selected/ }).click();
  await page.getByRole("button", { name: /Continue/ }).click();
  // step 3: paste sample
  await page.getByRole("radio", { name: /Paste conversation/ }).click();
  await page.getByRole("button", { name: /sample conversation/i }).click();
  await page.getByRole("button", { name: /Continue/ }).click();
  // step 4: review + submit
  await page.getByRole("checkbox").click();
  await page.getByRole("button", { name: /Submit for extraction/ }).click();

  await expect(page).toHaveURL(/\/submit\/[a-f0-9]+/, { timeout: 20000 });
  const jobUrl = page.url();
  await expect(page.getByText(/Awaiting reviewer approval/)).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(/Demo mode/i).first()).toBeVisible(); // honest labelling
  await expect(page.getByRole("button", { name: /Publish all/ })).toHaveCount(0); // employees cannot publish

  // reviewer
  const ctx = await browser.newContext();
  const rev = await ctx.newPage();
  await login(rev, "rohan.iyer");
  await rev.goto(jobUrl);
  await rev.getByRole("button", { name: /Publish all/ }).click();
  await rev.getByRole("button", { name: /^Publish/ }).last().click();
  await expect(rev.getByText(/published/i).first()).toBeVisible({ timeout: 15000 });
  await ctx.close();

  // employee now finds the published question in the bank
  await page.goto("/questions?q=first+non-repeating+character");
  await expect(page.getByText(/first non-repeating character/i).first()).toBeVisible({ timeout: 15000 });
});

test("mobile: navigation drawer and no horizontal overflow on key pages", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await login(page, "priya.nair");
  for (const path of ["/dashboard", "/companies", "/developers", "/questions", "/analytics", "/preparation", "/mock-interviews", "/submit", "/settings"]) {
    await page.goto(path);
    await page.waitForTimeout(700);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${path} overflows horizontally`).toBeLessThanOrEqual(1);
  }
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.getByRole("link", { name: "Mock Interviews" })).toBeVisible();
  await ctx.close();
});
