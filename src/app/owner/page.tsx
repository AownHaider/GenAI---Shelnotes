import { getOwnerMetrics } from "@/lib/study-store";
import type { OwnerMetrics } from "@/lib/owner-metrics";
import { OwnerRecords } from "./owner-records";
import { formatNumber, formatPercent, formatLatency } from "./format";
import "./owner.css";

export const metadata = { title: "Owner Dashboard · ShelfNotes" };
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function Summary({ summary }: { summary: OwnerMetrics["summary"] }) {
  const outcomes = ["completed", "partial", "failed"] as const;
  const totalRuns = outcomes.reduce((total, status) => total + summary.runCounts[status], 0);
  const activity = [
    ["Studies", summary.totalStudies],
    ["Human submissions", summary.totalHumanResponses],
    ["Focus group turns", summary.totalFocusTurns],
    ["Average run time", formatLatency(summary.averageRunLatencyMs)],
  ];
  return (
    <section className="owner-section" aria-labelledby="usage">
      <h2 id="usage">Activity</h2>
      <dl className="owner-stats">
        {activity.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <div className="owner-outcomes">
        <h3>Run outcomes <span>{totalRuns} total</span></h3>
        {totalRuns > 0 && <div className="owner-bar" aria-hidden="true">
          {outcomes.map(status => <span key={status} data-status={status} style={{ flexGrow: summary.runCounts[status] }} />)}
        </div>}
        <dl className="owner-outcome-legend">
          {outcomes.map(status => <div key={status}><dt><i data-status={status} />{status}</dt><dd>{summary.runCounts[status]}</dd></div>)}
        </dl>
      </div>
      <details className="owner-disclosure">
        <summary>Model usage and evaluation metrics</summary>
        <dl className="owner-facts">
          <div><dt>Primary calls</dt><dd>{summary.primaryCalls} ({formatPercent(summary.primaryShare)})</dd></div>
          <div><dt>Fallback calls</dt><dd>{summary.fallbackCalls} ({formatPercent(summary.fallbackShare)})</dd></div>
          <div><dt>Retries</dt><dd>{summary.retries}</dd></div>
          <div><dt>Visual grounding rate</dt><dd>{formatPercent(summary.groundingRate)}</dd></div>
          <div><dt>Average persona score SD</dt><dd>{formatNumber(summary.averagePersonaSD)}</dd></div>
          <div><dt>Overall AI vs. human MAE</dt><dd>{formatNumber(summary.overallAlignmentMAE)}</dd></div>
        </dl>
        <p className="owner-help">Grounding is the share of ratings that cite a visible cue. SD measures how much persona scores vary. MAE is the average absolute difference between the AI panel and human ratings.</p>
        <p className="owner-help">Run totals include one inferred outcome per finished legacy study without telemetry. Run time and call share use recorded telemetry.</p>
      </details>
    </section>
  );
}

export default async function OwnerPage() {
  const metrics = await getOwnerMetrics().catch(() => null);
  return (
    <main className="container workspace owner-dashboard">
      <a className="crumb" href="/#library">Back to Study Library</a>
      <div className="study-header">
        <h1>Owner Dashboard</h1>
        {metrics && <a className="button dark" href="/api/owner/metrics?format=csv" download>Export evaluation CSV</a>}
      </div>
      {metrics ? <>
        <Summary summary={metrics.summary} />
        <OwnerRecords studies={metrics.studies} logs={metrics.recentLogs} />
      </> : <section className="owner-section"><p role="alert">Could not load the dashboard from Firestore.</p>
        <a className="button outline" href="/owner">Try again</a></section>}
    </main>
  );
}
