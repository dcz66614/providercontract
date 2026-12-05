/**
 * P040 ProviderContract — React matrix UI root (T010, book §5).
 *
 * Loads a `provider-contract.report/v1` run report (bundled sample:
 * the live T009 core run, 28 PASS / 2 NOT_APPLICABLE, or the frozen
 * T008/T009 mutation run, 18/18 detected) or an imported JSON file.
 * Import parses + schema-validates only and never executes content.
 * Export downloads the current report as JSON and as Markdown.
 * All assets are local: no remote fonts, CDN, third-party scripts or
 * external images (§5.3). All state is deterministic data, no LLM
 * explanation is generated.
 */

import { useMemo, useRef, useState } from "react";
import type { RunReportLike } from "./types.js";
import { ADAPTER_ORDER, MODE_ORDER } from "./types.js";
import runReportData from "./data/run-report.json" with { type: "json" };
import mutationsReportData from "./data/mutations-report.json" with { type: "json" };
import goldensData from "./data/goldens.json" with { type: "json" };
import mutationsCatalogData from "./data/mutations.json" with { type: "json" };
import { parseAndValidateReport } from "./report-validate.js";
import { renderMarkdownReport } from "./report-md.js";
import { StatusBadge, StatusLegend } from "./status.js";
import { Matrix, cellEntries, type CellKey } from "./Matrix.js";
import { CellDetail } from "./CellDetail.js";
import { MutationLab } from "./MutationLab.js";
import type { GoldenAdapter, MutationCatalogEntry } from "./types.js";

const BUNDLED_CORE = runReportData as unknown as RunReportLike;
const BUNDLED_MUTATIONS = mutationsReportData as unknown as RunReportLike;
const GOLDENS = goldensData as unknown as Record<string, GoldenAdapter>;
const MUTATION_CATALOG = mutationsCatalogData as unknown as MutationCatalogEntry[];

type ReportSource = "core" | "mutations" | "imported";

function download(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function App() {
  const [report, setReport] = useState<RunReportLike>(BUNDLED_CORE);
  const [source, setSource] = useState<ReportSource>("core");
  const [selectedCell, setSelectedCell] = useState<CellKey>({
    adapter: "openai-node",
    mode: "json_schema",
  });
  const [selectedFixtureId, setSelectedFixtureId] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importOk, setImportOk] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const entriesInCell = useMemo(
    () => cellEntries(report.results, selectedCell.adapter, selectedCell.mode),
    [report, selectedCell],
  );

  const selectedEntry = useMemo(() => {
    if (entriesInCell.length === 0) return null;
    if (selectedFixtureId !== null) {
      const found = entriesInCell.find((entry) => entry.fixture_id === selectedFixtureId);
      if (found !== undefined) return found;
    }
    return entriesInCell[0] ?? null;
  }, [entriesInCell, selectedFixtureId]);

  const handleSelectCell = (cell: CellKey) => {
    setSelectedCell(cell);
    setSelectedFixtureId(null);
  };

  const loadBundled = (which: "core" | "mutations") => {
    setReport(which === "core" ? BUNDLED_CORE : BUNDLED_MUTATIONS);
    setSource(which);
    setSelectedCell({ adapter: "openai-node", mode: "json_schema" });
    setSelectedFixtureId(null);
    setImportErrors([]);
    setImportOk(null);
  };

  const handleImportFile = async (file: File) => {
    const text = await file.text();
    const validation = parseAndValidateReport(text);
    if (!validation.ok || validation.report === null) {
      setImportErrors(validation.errors);
      setImportOk(null);
      return;
    }
    setReport(validation.report);
    setSource("imported");
    setSelectedCell({ adapter: "openai-node", mode: "json_schema" });
    setSelectedFixtureId(null);
    setImportErrors([]);
    setImportOk(
      `Imported ${file.name}: run ${validation.report.run_id}, ${validation.report.summary.total} fixtures, status ${validation.report.status}.`,
    );
  };

  const exportJson = () => {
    download(`${report.run_id}.json`, `${JSON.stringify(report, null, 2)}\n`, "application/json");
  };

  const exportMarkdown = () => {
    download(`${report.run_id}.md`, renderMarkdownReport(report), "text/markdown");
  };

  const summary = report.summary;
  const sourceLabel =
    source === "core"
      ? "Bundled sample: live core run (T009)"
      : source === "mutations"
        ? "Bundled sample: frozen mutation run (T008/T009)"
        : "Imported report file";

  return (
    <div className="app">
      <header>
        <h1>ProviderContract</h1>
        <p className="subtitle">
          Offline cross-provider structured-output contract testing — SPEC 1.0.0. Synthetic data
          only: no real model, no real API key, loopback Mock Provider only.
        </p>
        <div className="toolbar" role="toolbar" aria-label="Report actions">
          <button type="button" onClick={() => loadBundled("core")}>
            Load core run
          </button>{" "}
          <button type="button" onClick={() => loadBundled("mutations")}>
            Load mutations run
          </button>{" "}
          <button type="button" onClick={() => fileInputRef.current?.click()}>
            Import report (JSON)
          </button>{" "}
          <button type="button" onClick={exportJson}>
            Export JSON
          </button>{" "}
          <button type="button" onClick={exportMarkdown}>
            Export Markdown
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="visually-hidden"
            aria-label="Import report JSON file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file !== undefined) void handleImportFile(file);
              event.target.value = "";
            }}
          />
        </div>
        <p className="source-line">
          Source: {sourceLabel} — run <code>{report.run_id}</code>, generated{" "}
          {report.generatedAtUtc}, suite <code>{report.suite}</code>, run hash{" "}
          <code>{report.runHash.slice(0, 16)}…</code>
        </p>
      </header>

      {importErrors.length > 0 ? (
        <div role="alert" className="error-box">
          <strong>Import rejected — report failed schema validation:</strong>
          <ul>
            {importErrors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {importOk !== null ? (
        <p role="status" className="ok-box">
          {importOk}
        </p>
      ) : null}

      <section aria-label="Run summary" className="summary-bar">
        <span>
          Adapters{" "}
          <strong>
            {new Set(report.results.map((r) => r.adapter.id)).size}/3
          </strong>
        </span>
        <span>
          {report.suite === "mutations"
            ? `Mutants ${summary.total}/18`
            : `Clean fixtures ${summary.total}/30`}
        </span>
        <span>
          Mutation catalogue{" "}
          <strong>
            {report.suite === "mutations" &&
            report.mutationSummary !== undefined
              ? `${report.mutationSummary.detected}/${report.mutationSummary.total} detected`
              : `${MUTATION_CATALOG.length} entries`}
          </strong>
        </span>
        <span>
          Offline <strong>✓</strong>
        </span>
        <span>
          Run status: <StatusBadge status={report.status} />
        </span>
        <span>
          {summary.pass} PASS · {summary.contractViolation} CONTRACT_VIOLATION ·{" "}
          {summary.expectedUnsupported} EXPECTED_UNSUPPORTED · {summary.notApplicable}{" "}
          NOT_APPLICABLE · {summary.harnessError} HARNESS_ERROR · {summary.inconclusive}{" "}
          INCONCLUSIVE
        </span>
      </section>

      <StatusLegend />

      <Matrix results={report.results} selected={selectedCell} onSelectCell={handleSelectCell} />

      {selectedEntry !== null ? (
        <CellDetail
          entry={selectedEntry}
          golden={GOLDENS[selectedEntry.adapter.id]}
          fixturesInCell={entriesInCell}
          onSelectFixture={setSelectedFixtureId}
        />
      ) : (
        <p>No fixtures in the selected cell.</p>
      )}

      <MutationLab catalog={MUTATION_CATALOG} judged={BUNDLED_MUTATIONS.results} />

      <section aria-label="Report" className="report-section">
        <h2>Report</h2>
        <p>
          Run SHA-256 (canonical verdicts): <code>{report.runHash}</code>
        </p>
        {report.selfHash !== undefined ? (
          <p>
            Report self-hash (SHA-256): <code>{report.selfHash}</code>
          </p>
        ) : null}
        <p>
          Adapters in this report:{" "}
          {report.adapters
            .map((adapter) => `${adapter.id} — ${adapter.sdkName} ${adapter.sdkVersion}`)
            .join("; ")}
        </p>
        <p className="hint">
          Import parses JSON and schema-validates it only; imported content is never executed.
          Exports are generated locally from the loaded report.
        </p>
      </section>

      <footer>
        <p>
          ProviderContract P040 · SPEC 1.0.0 · Adapters: {ADAPTER_ORDER.join(", ")} · Modes:{" "}
          {MODE_ORDER.join(", ")}
        </p>
      </footer>
    </div>
  );
}
