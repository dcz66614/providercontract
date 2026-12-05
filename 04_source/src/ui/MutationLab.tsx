/**
 * P040 ProviderContract — Mutation Lab (T010, book §5.1–§5.2, §6.6).
 *
 * Fixed selector of the 18 frozen mutations — no arbitrary code
 * execution, no free-text injection. "Inject" selects one mutation;
 * "Re-run" replays the frozen judged mutation run
 * (`mutations-report.json`, the T008 Oracle judgement over the frozen
 * mutation fixtures) for that mutation and shows whether the expected
 * finding code was produced (DETECTED) or not (MISSED). This is an
 * offline replay of frozen judged data: the UI does not execute a live
 * adapter run, and the panel says so.
 */

import { useState } from "react";
import type { MutationCatalogEntry, RunReportEntryLike } from "./types.js";
import { StatusBadge } from "./status.js";

export function MutationLab({
  catalog,
  judged,
}: {
  catalog: MutationCatalogEntry[];
  judged: RunReportEntryLike[];
}) {
  const [selectedId, setSelectedId] = useState<string>(catalog[0]?.mutation_id ?? "");
  const [injectedId, setInjectedId] = useState<string | null>(null);
  const [result, setResult] = useState<RunReportEntryLike | null>(null);
  const [ranAll, setRanAll] = useState(false);

  const selected = catalog.find((entry) => entry.mutation_id === selectedId);

  const handleInject = () => {
    setInjectedId(selectedId);
    setResult(null);
    setRanAll(false);
  };

  const handleReRun = () => {
    const id = injectedId ?? selectedId;
    const entry = judged.find((candidate) => candidate.mutation_id === id);
    setResult(entry ?? null);
    setRanAll(false);
  };

  const handleRunAll = () => {
    setRanAll(true);
    setResult(null);
    setInjectedId(null);
  };

  const detectedCount = judged.filter((entry) => {
    const expected = catalog.find((item) => item.mutation_id === entry.mutation_id)
      ?.expected_finding_code;
    return expected !== undefined && entry.findings.some((f) => f.code === expected);
  }).length;

  return (
    <section aria-label="Mutation Lab" className="mutation-lab">
      <h2>Mutation Lab</h2>
      <p>
        Fixed mutation selector only — no arbitrary code execution. Injecting a mutation replays
        the frozen judged mutation run (T008 Oracle judgement over the 18 frozen mutation
        fixtures); it does not execute a live adapter run.
      </p>
      <div className="mutation-controls">
        <label htmlFor="mutation-select">Mutation:</label>{" "}
        <select
          id="mutation-select"
          value={selectedId}
          onChange={(event) => {
            setSelectedId(event.target.value);
            setInjectedId(null);
            setResult(null);
            setRanAll(false);
          }}
        >
          {catalog.map((entry) => (
            <option key={entry.mutation_id} value={entry.mutation_id}>
              {entry.mutation_id} — {entry.adapter_id} — {entry.mutation}
            </option>
          ))}
        </select>{" "}
        <button type="button" onClick={handleInject}>
          Inject
        </button>{" "}
        <button type="button" onClick={handleReRun} disabled={injectedId === null}>
          Re-run
        </button>{" "}
        <button type="button" onClick={handleRunAll}>
          Re-run all 18
        </button>
      </div>

      {selected !== undefined ? (
        <dl className="detail-meta">
          <div>
            <dt>Selected mutation</dt>
            <dd>
              <code>{selected.mutation_id}</code>
            </dd>
          </div>
          <div>
            <dt>Adapter</dt>
            <dd>
              <code>{selected.adapter_id}</code>
            </dd>
          </div>
          <div>
            <dt>Base fixture</dt>
            <dd>
              <code>{selected.base_fixture_id}</code>
            </dd>
          </div>
          <div>
            <dt>Description</dt>
            <dd>{selected.description}</dd>
          </div>
          <div>
            <dt>Expected finding code</dt>
            <dd>
              <code>{selected.expected_finding_code}</code>
            </dd>
          </div>
          <div>
            <dt>Injected</dt>
            <dd>{injectedId === null ? "No — press Inject first." : `Yes: ${injectedId}`}</dd>
          </div>
        </dl>
      ) : null}

      {result !== null && injectedId !== null ? (
        <div className="mutation-result" role="status">
          <h3>
            Re-run result: <code>{injectedId}</code>
          </h3>
          <p>
            Verdict: <StatusBadge status={result.status} />
          </p>
          <p>
            Expected finding code{" "}
            <code>
              {
                catalog.find((item) => item.mutation_id === injectedId)
                  ?.expected_finding_code
              }
            </code>{" "}
            {result.findings.some(
              (f) =>
                f.code ===
                catalog.find((item) => item.mutation_id === injectedId)
                  ?.expected_finding_code,
            ) ? (
              <strong>— DETECTED ✓</strong>
            ) : (
              <strong>— MISSED ✕</strong>
            )}
          </p>
          <table className="diff-table">
            <thead>
              <tr>
                <th scope="col">Finding code</th>
                <th scope="col">Path</th>
                <th scope="col">Kind</th>
                <th scope="col">Expected</th>
                <th scope="col">Actual</th>
              </tr>
            </thead>
            <tbody>
              {result.findings.map((finding, index) => (
                <tr key={`${finding.code}-${index}`}>
                  <td>
                    <code>{finding.code}</code>
                  </td>
                  <td>
                    <code>{finding.path}</code>
                  </td>
                  <td>{finding.kind}</td>
                  <td>
                    <code>{finding.expected}</code>
                  </td>
                  <td>
                    <code>{finding.actual ?? "null"}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {result.observation !== null ? (
            <details>
              <summary>Mutated observation (request / response)</summary>
              <pre>{JSON.stringify(result.observation, null, 2)}</pre>
            </details>
          ) : null}
        </div>
      ) : null}

      {ranAll ? (
        <p role="status" className="mutation-result">
          All 18 frozen mutations re-run: <strong>{detectedCount}/18 detected</strong> (expected
          finding code produced for each). Missed:{" "}
          {judged
            .filter((entry) => {
              const expected = catalog.find(
                (item) => item.mutation_id === entry.mutation_id,
              )?.expected_finding_code;
              return (
                expected !== undefined && !entry.findings.some((f) => f.code === expected)
              );
            })
            .map((entry) => entry.mutation_id)
            .join(", ") || "none"}
          .
        </p>
      ) : null}
    </section>
  );
}
