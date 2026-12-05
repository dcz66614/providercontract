/**
 * P040 ProviderContract — 3×3 adapter × mode contract matrix (T010, book §5.1).
 *
 * One cell per adapter × mode. A cell aggregates every fixture in the
 * loaded report for that pair and shows the worst verdict (never a
 * pass when any fixture in the cell failed or is unsupported / N/A).
 * On narrow screens the table becomes one card per adapter (§5.3).
 */

import {
  ADAPTER_LABELS,
  ADAPTER_ORDER,
  MODE_ORDER,
  worstVerdict,
  type AdapterId,
  type OutputMode,
  type RunReportEntryLike,
} from "./types.js";
import { StatusBadge } from "./status.js";

export interface CellKey {
  adapter: AdapterId;
  mode: OutputMode;
}

export function cellEntries(
  results: RunReportEntryLike[],
  adapter: AdapterId,
  mode: OutputMode,
): RunReportEntryLike[] {
  return results
    .filter((entry) => entry.adapter.id === adapter && entry.verdict.mode === mode)
    .sort((a, b) => a.fixture_id.localeCompare(b.fixture_id));
}

const MODE_LABELS: Record<OutputMode, string> = {
  json_schema: "json_schema",
  json_object: "json_object",
  json_tool: "json_tool",
};

export function Matrix({
  results,
  selected,
  onSelectCell,
}: {
  results: RunReportEntryLike[];
  selected: CellKey | null;
  onSelectCell: (cell: CellKey) => void;
}) {
  const renderCell = (adapter: AdapterId, mode: OutputMode) => {
    const entries = cellEntries(results, adapter, mode);
    const isSelected = selected !== null && selected.adapter === adapter && selected.mode === mode;
    if (entries.length === 0) {
      return (
        <td key={`${adapter}-${mode}`}>
          <span className="cell-empty">— No fixtures</span>
        </td>
      );
    }
    const worst = worstVerdict(entries.map((entry) => entry.status));
    const passCount = entries.filter((entry) => entry.status === "PASS").length;
    return (
      <td key={`${adapter}-${mode}`} className={isSelected ? "cell-selected" : undefined}>
        <button
          type="button"
          className="matrix-cell"
          aria-pressed={isSelected}
          aria-label={`${ADAPTER_LABELS[adapter]}, ${mode}: ${worst}, ${passCount} of ${entries.length} fixtures PASS`}
          onClick={() => onSelectCell({ adapter, mode })}
        >
          <StatusBadge status={worst} />
          <span className="cell-count">
            {passCount}/{entries.length} PASS
          </span>
        </button>
      </td>
    );
  };

  return (
    <section aria-label="Contract matrix" className="matrix-section">
      <h2>Contract matrix</h2>
      <table className="matrix" aria-label="Contract matrix table">
        <thead>
          <tr>
            <th scope="col">Adapter / Mode</th>
            {MODE_ORDER.map((mode) => (
              <th scope="col" key={mode}>
                {MODE_LABELS[mode]}
                {mode === "json_object" ? (
                  <span className="mode-note">
                    只检查 JSON 模式映射，不保证 Schema 约束
                    <br />
                    (JSON-mode mapping only — Schema adherence is not guaranteed.)
                  </span>
                ) : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ADAPTER_ORDER.map((adapter) => (
            <tr key={adapter}>
              <th scope="row">
                {ADAPTER_LABELS[adapter]}
                <span className="adapter-id">{adapter}</span>
              </th>
              {MODE_ORDER.map((mode) => renderCell(adapter, mode))}
            </tr>
          ))}
        </tbody>
      </table>
      {/* Narrow-screen layout: one card per adapter (§5.3). */}
      <div className="matrix-cards" aria-label="Contract matrix, adapter cards">
        {ADAPTER_ORDER.map((adapter) => (
          <article key={adapter} className="adapter-card">
            <h3>
              {ADAPTER_LABELS[adapter]} <span className="adapter-id">{adapter}</span>
            </h3>
            <ul>
              {MODE_ORDER.map((mode) => {
                const entries = cellEntries(results, adapter, mode);
                if (entries.length === 0) {
                  return (
                    <li key={mode}>
                      <strong>{MODE_LABELS[mode]}</strong>: — No fixtures
                    </li>
                  );
                }
                const worst = worstVerdict(entries.map((entry) => entry.status));
                const passCount = entries.filter((entry) => entry.status === "PASS").length;
                const isSelected =
                  selected !== null && selected.adapter === adapter && selected.mode === mode;
                return (
                  <li key={mode}>
                    <button
                      type="button"
                      className="matrix-cell card-cell"
                      aria-pressed={isSelected}
                      aria-label={`${ADAPTER_LABELS[adapter]}, ${mode}: ${worst}, ${passCount} of ${entries.length} fixtures PASS`}
                      onClick={() => onSelectCell({ adapter, mode })}
                    >
                      <strong>{MODE_LABELS[mode]}</strong> <StatusBadge status={worst} />{" "}
                      {passCount}/{entries.length} PASS
                    </button>
                    {mode === "json_object" ? (
                      <span className="mode-note">
                        只检查 JSON 模式映射，不保证 Schema 约束 (JSON-mode mapping only — Schema
                        adherence is not guaranteed.)
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}
