import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOTS_DIR = path.resolve(__dirname, "..", "..", "screenshots");

test("FlowForge AI visual DAG canvas, validation, execution, approval gate, leads, and vault E2E", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
  });

  await page.goto("/login");
  await expect(page.getByText("Sign in to FlowForge Studio")).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "01-login.png") });
  await page.getByRole("button", { name: "Launch Studio" }).click();

  await page.waitForURL("**/workflows");
  await expect(page.getByText("Qualify inbound website leads")).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "02-workflows-catalog.png") });

  await page.getByText("Qualify inbound website leads").first().click();
  await expect(page.getByRole("button", { name: "Validate DAG" })).toBeVisible();
  await page.getByRole("button", { name: "Validate DAG" }).click();
  await expect(page.getByText(/DAG Validation: PASS/)).toBeVisible();
  await page.getByRole("button", { name: "n8n JSON" }).click();
  await expect(page.getByText("n8n Export JSON")).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "03-visual-dag-studio.png") });

  await page.goto("/approvals");
  await expect(page.getByText("Human-in-the-Loop Approvals")).toBeVisible();
  await page.getByRole("button", { name: /Approve & Resume Workflow/ }).first().click();
  await expect(page.getByText(/Execution resumed \(SUCCEEDED\)/)).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "04-approvals-resumed.png") });

  await page.goto("/leads");
  await expect(page.getByText("Elena Rostova")).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "05-crm-leads.png") });

  await page.goto("/credentials");
  await expect(page.getByText("Production Resend Mailer")).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "06-credential-vault.png") });

  expect(consoleErrors).toEqual([]);
  expect(serverErrors).toEqual([]);
});
