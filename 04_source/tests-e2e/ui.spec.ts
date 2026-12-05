/**
 * P040 ProviderContract — UI page tests (T010, Playwright).
 *
 * Covers the book §5 acceptance surface: the 3×3 matrix, the status
 * legend (all six statuses, text + icon, never colour alone), cell
 * detail (expected/actual, JSON path diff, header diff, synthetic
 * response, normalized result/error), the json_object note,
 * NOT_APPLICABLE never shown as PASS, report import (valid + invalid
 * JSON, parse + schema-validate only), report export (JSON + Markdown
 * downloads), and the Mutation Lab (fixed selector + Inject + Re-run).
 *
 * Loopback only: the page under test is the Vite dev server on
 * 127.0.0.1:5173 (see playwright.config.ts webServer).
 */
import { expect, test } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const RUN_REPORT_PATH = join(TEST_DIR, "..", "src", "ui", "data", "run-report.json");

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "ProviderContract" })).toBeVisible();
});

test("matrix renders 3 adapters x 3 modes with status badges", async ({ page }) => {
  const matrix = page.getByRole("table", { name: /Contract matrix table/ });
  await expect(matrix).toBeVisible();
  for (const mode of ["json_schema", "json_object", "json_tool"]) {
    await expect(matrix.getByRole("columnheader", { name: new RegExp(mode) })).toBeVisible();
  }
  for (const adapter of ["LiteLLM", "Vercel", "OpenAI JS"]) {
    await expect(matrix.getByRole("rowheader", { name: new RegExp(adapter) })).toBeVisible();
  }
  // 9 matrix cells, each a button with a status badge + PASS count.
  const cells = page.locator("table.matrix button.matrix-cell");
  await expect(cells).toHaveCount(9);
  await expect(page.getByText("28 PASS").first()).toBeVisible();
  await expect(page.getByText("2 NOT_APPLICABLE").first()).toBeVisible();
});

test("status legend lists all six statuses with text labels", async ({ page }) => {
  const legend = page.getByLabel("Status legend");
  for (const status of [
    "PASS",
    "CONTRACT_VIOLATION",
    "EXPECTED_UNSUPPORTED",
    "NOT_APPLICABLE",
    "HARNESS_ERROR",
    "INCONCLUSIVE",
  ]) {
    await expect(legend.locator(".status-badge", { hasText: status }).first()).toBeVisible();
  }
  await expect(legend.getByText(/never by colour alone/)).toBeVisible();
});

test("clicking a cell shows fixture detail with expected and actual request", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: /OpenAI JS, json_schema/ })
    .first()
    .click();
  await expect(page.getByLabel("Selected cell detail")).toBeVisible();
  await expect(page.getByText("Expected Request (golden contract)")).toBeVisible();
  await expect(page.getByText("Actual Request (captured)")).toBeVisible();
  await expect(page.getByText("JSON path diff")).toBeVisible();
  await expect(page.getByText("Header diff")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Synthetic response", exact: true })).toBeVisible();
  await expect(page.getByText("Normalized SDK result / error")).toBeVisible();
  // Default selection is the first fixture of the cell, sorted by fixture id
  // (a boundary fixture sorts before the BASIC one).
  await expect(page.getByRole("heading", { name: /Selected fixture: OPENAI-/ })).toBeVisible();
});

test("json_object cells carry the schema-constraint note", async ({ page }) => {
  await expect(page.getByText("只检查 JSON 模式映射，不保证 Schema 约束").first()).toBeVisible();
  await page
    .getByRole("button", { name: /OpenAI JS, json_object/ })
    .first()
    .click();
  await expect(
    page.getByLabel("Selected cell detail").getByText("只检查 JSON 模式映射，不保证 Schema 约束"),
  ).toBeVisible();
});

test("NOT_APPLICABLE is never displayed as PASS", async ({ page }) => {
  await page
    .getByRole("button", { name: /Vercel.*json_object/ })
    .first()
    .click();
  const detail = page.getByLabel("Selected cell detail");
  await expect(detail.getByText("NOT_APPLICABLE").first()).toBeVisible();
  await expect(detail.getByText("No request was made for this fixture")).toBeVisible();
  // The cell itself must not claim a pass.
  await expect(
    page.getByRole("button", { name: /Vercel.*json_object: NOT_APPLICABLE/ }).first(),
  ).toBeVisible();
});

test("import accepts a valid report and rejects invalid JSON", async ({ page }) => {
  // Valid import: the bundled core run report, re-imported as a file.
  await page.setInputFiles('input[aria-label="Import report JSON file"]', RUN_REPORT_PATH);
  await expect(page.getByText(/Imported run-report\.json/)).toBeVisible();
  await expect(page.getByText("28 PASS").first()).toBeVisible();

  // Invalid import: malformed JSON is rejected with an error, and the
  // previously loaded report stays on screen.
  const badPath = join(TEST_DIR, ".bad-report.json");
  writeFileSync(badPath, "{ not json", "utf-8");
  await page.setInputFiles('input[aria-label="Import report JSON file"]', badPath);
  await expect(page.getByRole("alert")).toContainText("Invalid JSON");
  await expect(page.getByText("28 PASS").first()).toBeVisible();
});

test("import rejects a structurally invalid report (wrong summary)", async ({ page }) => {
  const parsed = JSON.parse(readFileSync(RUN_REPORT_PATH, "utf-8")) as Record<string, unknown>;
  parsed["summary"] = { total: 999, pass: 0, contractViolation: 0, expectedUnsupported: 0, notApplicable: 0, harnessError: 0, inconclusive: 0 };
  const badPath = join(TEST_DIR, ".bad-summary.json");
  writeFileSync(badPath, JSON.stringify(parsed), "utf-8");
  await page.setInputFiles('input[aria-label="Import report JSON file"]', badPath);
  await expect(page.getByRole("alert")).toContainText("summary.total");
});

test("export downloads JSON and Markdown of the loaded report", async ({ page }) => {
  const jsonDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const jsonFile = await jsonDownload;
  const jsonPath = await jsonFile.path();
  expect(jsonPath).not.toBeNull();
  const exported = JSON.parse(readFileSync(jsonPath as string, "utf-8")) as Record<
    string,
    unknown
  >;
  expect(exported["schema_version"]).toBe("provider-contract.report/v1");
  expect(exported["run_id"]).toBe("pc-core-20261204-095829");

  const mdDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export Markdown" }).click();
  const mdFile = await mdDownload;
  const mdPath = await mdFile.path();
  expect(mdPath).not.toBeNull();
  const markdown = readFileSync(mdPath as string, "utf-8");
  expect(markdown).toContain("# ProviderContract run report — core");
  expect(markdown).toContain("28 PASS");
});

test("Mutation Lab injects a fixed mutation and re-runs to DETECTED", async ({ page }) => {
  const lab = page.getByLabel("Mutation Lab");
  await lab.getByLabel("Mutation:").selectOption("OPENAI-DROP-RESPONSE-FORMAT-01");
  await lab.getByRole("button", { name: "Inject" }).click();
  await expect(lab.getByText("Yes: OPENAI-DROP-RESPONSE-FORMAT-01")).toBeVisible();
  await lab.getByRole("button", { name: "Re-run", exact: true }).click();
  const result = lab.getByRole("status");
  await expect(result).toContainText("CONTRACT_VIOLATION");
  await expect(result).toContainText("DETECTED");
  await expect(result).toContainText("PARAM_DROPPED");
});

test("Mutation Lab re-run all reports 18/18 detected", async ({ page }) => {
  const lab = page.getByLabel("Mutation Lab");
  await lab.getByRole("button", { name: "Re-run all 18" }).click();
  await expect(lab.getByRole("status")).toContainText("18/18 detected");
});

test("mutations run loads a failure detail view", async ({ page }) => {
  await page.getByRole("button", { name: "Load mutations run" }).click();
  await expect(page.getByText("18 CONTRACT_VIOLATION").first()).toBeVisible();
  await page
    .getByRole("button", { name: /OpenAI JS, json_schema: CONTRACT_VIOLATION/ })
    .first()
    .click();
  const detail = page.getByLabel("Selected cell detail");
  await expect(detail).toContainText("CONTRACT_VIOLATION");
  await expect(detail.getByText("JSON path diff")).toBeVisible();
  await expect(detail.getByText(/PARAM_DROPPED|SCHEMA_DROPPED|MODE_SWAPPED|STRICT_FLIPPED|FIELD_WRONG_LEVEL|PROVIDER_ERROR_AS_SUCCESS/)).toBeVisible();
});

test("narrow viewport shows adapter cards instead of the table", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByLabel("Contract matrix, adapter cards")).toBeVisible();
  await expect(page.getByLabel("Contract matrix, adapter cards").getByText("LiteLLM · Z.AI")).toBeVisible();
  await page
    .getByRole("button", { name: /OpenAI JS, json_schema/ })
    .last()
    .click();
  await expect(page.getByLabel("Selected cell detail")).toBeVisible();
});
