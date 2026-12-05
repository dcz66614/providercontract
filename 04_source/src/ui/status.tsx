/**
 * P040 ProviderContract — status rendering (T010, book §5.2).
 *
 * Every status is rendered as a text label PLUS an icon — never color
 * alone (§5.3). EXPECTED_UNSUPPORTED and NOT_APPLICABLE are their own
 * grey statuses and are NEVER rendered as PASS.
 */

import type { FixtureVerdict } from "./types.js";

export interface StatusMeta {
  /** Text label, always shown. */
  label: string;
  /** Icon character, shown next to the label (never the only signal). */
  icon: string;
  /** One-line meaning, used in the legend. */
  meaning: string;
}

export const STATUS_META: Record<FixtureVerdict, StatusMeta> = {
  PASS: {
    label: "PASS",
    icon: "✓",
    meaning: "Actual request / response satisfies the fixture's provider-specific contract.",
  },
  CONTRACT_VIOLATION: {
    label: "CONTRACT_VIOLATION",
    icon: "✕",
    meaning: "Field lost, wrong value, header-policy error, response-parse error, or silent downgrade.",
  },
  EXPECTED_UNSUPPORTED: {
    label: "EXPECTED_UNSUPPORTED",
    icon: "⊘",
    meaning: "Adapter explicitly refuses this mode, matching the fixture declaration. Not a failure, not a pass.",
  },
  NOT_APPLICABLE: {
    label: "NOT_APPLICABLE",
    icon: "–",
    meaning: "This adapter does not expose this mode. Not a failure, not a pass.",
  },
  HARNESS_ERROR: {
    label: "HARNESS_ERROR",
    icon: "⚠",
    meaning: "Local capture / mock / SDK startup failed. Cannot be judged PASS.",
  },
  INCONCLUSIVE: {
    label: "INCONCLUSIVE",
    icon: "?",
    meaning: "Observation incomplete; no pass conclusion can be drawn.",
  },
};

/** Status badge: icon + text label, with a CSS class per status for colour (secondary only). */
export function StatusBadge({ status }: { status: FixtureVerdict }) {
  const meta = STATUS_META[status];
  return (
    <span className={`status-badge status-${status.toLowerCase()}`}>
      <span aria-hidden="true">{meta.icon}</span> {meta.label}
    </span>
  );
}

/** Full status legend (book §5.2): all six statuses with icon, label and meaning. */
export function StatusLegend() {
  const order: FixtureVerdict[] = [
    "PASS",
    "CONTRACT_VIOLATION",
    "EXPECTED_UNSUPPORTED",
    "NOT_APPLICABLE",
    "HARNESS_ERROR",
    "INCONCLUSIVE",
  ];
  return (
    <section aria-label="Status legend" className="legend">
      <h2>Status legend</h2>
      <ul>
        {order.map((status) => (
          <li key={status}>
            <StatusBadge status={status} /> — {STATUS_META[status].meaning}
          </li>
        ))}
      </ul>
      <p className="legend-note">
        Statuses are shown with an icon and a text label, never by colour alone.
        EXPECTED_UNSUPPORTED and NOT_APPLICABLE are legitimate outcomes, not passes.
      </p>
    </section>
  );
}
