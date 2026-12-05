/**
 * P040 ProviderContract — cell detail view (T010, book §5.1–§5.2).
 *
 * Shows, for one selected fixture: fixture / SDK version / capability
 * (mode + resolution), Expected Request vs Actual Request, the JSON
 * path diff (Oracle findings plus a recomputed expected-vs-actual
 * body diff), the Header policy diff, the synthetic response, and the
 * normalized SDK result / error. JSON diff kinds are MISSING /
 * UNEXPECTED / VALUE_CHANGED / TYPE_CHANGED; header names compare
 * case-insensitively.
 */

import { useMemo } from "react";
import type { GoldenAdapter, RunReportEntryLike } from "./types.js";
import { ADAPTER_LABELS } from "./types.js";
import { StatusBadge } from "./status.js";
import { diffHeaders, diffJson } from "./json-diff.js";

function JsonBlock({ value, label }: { value: unknown; label: string }) {
  return (
    <div className="json-block">
      <h4>{label}</h4>
      <pre>{value === undefined || value === null ? "(none)" : JSON.stringify(value, null, 2)}</pre>
    </div>
  );
}

export function CellDetail({
  entry,
  golden,
  fixturesInCell,
  onSelectFixture,
}: {
  entry: RunReportEntryLike;
  golden: GoldenAdapter | undefined;
  fixturesInCell: RunReportEntryLike[];
  onSelectFixture: (fixtureId: string) => void;
}) {
  const contract = golden?.contracts[entry.fixture_id] ?? undefined;
  const observation = entry.observation;

  const bodyDiff = useMemo(() => {
    if (contract === undefined || contract === null || observation === null) return [];
    return diffJson(contract.body, observation.requestBody);
  }, [contract, observation]);

  const headerDiff = useMemo(() => {
    if (contract === undefined || contract === null || observation === null) return [];
    return diffHeaders(
      contract.headers ?? {},
      contract.absentHeaders ?? [],
      observation.headers,
    );
  }, [contract, observation]);

  return (
    <section aria-label="Selected cell detail" className="detail">
      <h2>
        Selected fixture: <code>{entry.fixture_id}</code>
      </h2>
      <dl className="detail-meta">
        <div>
          <dt>Adapter</dt>
          <dd>
            {ADAPTER_LABELS[entry.adapter.id]} (<code>{entry.adapter.id}</code>)
          </dd>
        </div>
        <div>
          <dt>SDK version</dt>
          <dd>{entry.adapter.sdk_version}</dd>
        </div>
        <div>
          <dt>Mode</dt>
          <dd>{entry.verdict.mode}</dd>
        </div>
        <div>
          <dt>Verdict</dt>
          <dd>
            <StatusBadge status={entry.status} />
          </dd>
        </div>
        <div>
          <dt>Normalized response class</dt>
          <dd>{entry.verdict.normalizedCategory ?? "(none — no observation)"}</dd>
        </div>
        <div>
          <dt>Adapter claim</dt>
          <dd>{entry.verdict.adapterClaim ?? "(none)"}</dd>
        </div>
        <div>
          <dt>Resolution</dt>
          <dd>{entry.verdict.resolution ?? "(none)"}</dd>
        </div>
        <div>
          <dt>Duration</dt>
          <dd>{entry.durationMs} ms</dd>
        </div>
      </dl>

      {entry.verdict.mode === "json_object" ? (
        <p className="mode-note detail-note">
          只检查 JSON 模式映射，不保证 Schema 约束 (JSON-mode mapping only — Schema adherence is
          not guaranteed.)
        </p>
      ) : null}

      {entry.droppedIntentFields !== undefined &&
      entry.droppedIntentFields.length > 0 ? (
        <p className="mode-note detail-note">
          Dropped intent: {entry.droppedIntentFields.join(", ")} — this fixture declares{" "}
          {entry.droppedIntentFields.join(", ")} but the pinned SDK has no public entry point
          for it, so the field was dropped on the wire (ADR-007). The verdict stands per the
          recorded ADR-007 exception to the blanket silent-drop rule (ADR-017); the drop is
          shown here and in the run report rather than silently passed.
        </p>
      ) : null}

      {fixturesInCell.length > 1 ? (
        <div className="fixture-picker">
          <label htmlFor="fixture-select">Fixtures in this cell:</label>{" "}
          <select
            id="fixture-select"
            value={entry.fixture_id}
            onChange={(event) => onSelectFixture(event.target.value)}
          >
            {fixturesInCell.map((candidate) => (
              <option key={candidate.fixture_id} value={candidate.fixture_id}>
                {candidate.fixture_id} — {candidate.status}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {entry.harnessError !== undefined ? (
        <p role="alert" className="error-box">
          Harness error: {entry.harnessError}
        </p>
      ) : null}

      {observation === null ? (
        <p className="na-box">
          No request was made for this fixture: the adapter does not expose this mode
          (NOT_APPLICABLE). There is no expected or actual request to compare.
        </p>
      ) : (
        <>
          <div className="request-compare">
            <JsonBlock
              value={
                contract === null || contract === undefined
                  ? "(no golden contract)"
                  : { method: contract.method, path: contract.path, body: contract.body }
              }
              label="Expected Request (golden contract)"
            />
            <JsonBlock
              value={{
                method: observation.method,
                path: observation.path,
                body: observation.requestBody,
              }}
              label="Actual Request (captured)"
            />
          </div>

          <h3>JSON path diff</h3>
          {entry.findings.length === 0 && bodyDiff.length === 0 ? (
            <p>No differences: expected and actual requests match.</p>
          ) : (
            <table className="diff-table">
              <thead>
                <tr>
                  <th scope="col">Path</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Expected</th>
                  <th scope="col">Actual</th>
                  <th scope="col">Finding code</th>
                </tr>
              </thead>
              <tbody>
                {entry.findings.map((finding, index) => (
                  <tr key={`${finding.code}-${finding.path}-${index}`}>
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
                    <td>
                      <code>{finding.code}</code>
                    </td>
                  </tr>
                ))}
                {bodyDiff
                  .filter(
                    (row) =>
                      !entry.findings.some(
                        (finding) => finding.path === row.path && finding.kind === row.kind,
                      ),
                  )
                  .map((row) => (
                    <tr key={`computed-${row.path}-${row.kind}`}>
                      <td>
                        <code>{row.path}</code>
                      </td>
                      <td>{row.kind}</td>
                      <td>
                        <code>{row.expected}</code>
                      </td>
                      <td>
                        <code>{row.actual}</code>
                      </td>
                      <td>(recomputed body diff)</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}

          <h3>Header diff</h3>
          <p className="hint">
            Header names are case-insensitive; header values are compared strictly.
          </p>
          <table className="diff-table">
            <thead>
              <tr>
                <th scope="col">Header</th>
                <th scope="col">Expected</th>
                <th scope="col">Actual</th>
                <th scope="col">Result</th>
              </tr>
            </thead>
            <tbody>
              {headerDiff.map((row) => (
                <tr key={row.name}>
                  <td>
                    <code>{row.name}</code>
                  </td>
                  <td>
                    <code>{row.expected ?? "(any)"}</code>
                  </td>
                  <td>
                    <code>{row.actual ?? "(absent)"}</code>
                  </td>
                  <td>{row.result}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3>Synthetic response</h3>
          <JsonBlock
            value={{ status: observation.responseStatus, body: observation.responseBody }}
            label={`Synthetic response — HTTP ${observation.responseStatus}`}
          />

          <h3>Normalized SDK result / error</h3>
          <JsonBlock value={observation.normalizedResult ?? "(none)"} label="Normalized result" />
          <JsonBlock value={observation.normalizedError ?? "(none)"} label="Normalized error" />
        </>
      )}
    </section>
  );
}
