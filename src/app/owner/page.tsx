import type { CSSProperties } from "react";
import { getOwnerMetrics } from "@/lib/study-store";
import type { OwnerMetrics } from "@/lib/owner-metrics";

export const metadata = { title: "Owner Dashboard · ShelfNotes" };
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const card: CSSProperties = {
  background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 16,
  padding: "clamp(16px, 3vw, 28px)", marginBlock: 18,
};
const number = (value: number | null, digits = 2) => value === null ? "N/A" : value.toFixed(digits);
const percent = (value: number | null) => value === null ? "N/A" : number(value, 1) + "%";
const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const timeFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

function date(value: string, includeTime = false) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf()) ? "N/A" : (includeTime ? timeFormat : dateFormat).format(parsed);
}

function Summary({ summary }: { summary: OwnerMetrics["summary"] }) {
  const metrics = [
    ["Studies", String(summary.totalStudies)],
    ["Runs completed / partial / failed", Object.values(summary.runCounts).join(" / ")],
    ["Human submissions", String(summary.totalHumanResponses)],
    ["Focus group turns", String(summary.totalFocusTurns)],
    ["Average run latency", summary.averageRunLatencyMs === null ? "N/A" : number(summary.averageRunLatencyMs, 0) + " ms"],
    ["Primary / fallback call share", percent(summary.primaryShare) + " / " + percent(summary.fallbackShare)],
    ["Primary calls / fallback calls / retries", [summary.primaryCalls, summary.fallbackCalls, summary.retries].join(" / ")],
    ["Visual grounding rate", percent(summary.groundingRate)],
    ["Average persona score SD", number(summary.averagePersonaSD)],
    ["Overall AI vs. human MAE", number(summary.overallAlignmentMAE)],
  ];
  return (
    <section style={card} aria-labelledby="usage">
      <h2 id="usage">Usage and evaluation summary</h2>
      <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 170px), 1fr))", gap: 12 }}>
        {metrics.map(([label, value]) => (
          <div key={label} style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 12 }}>
            <dt className="field-note">{label}</dt><dd style={{ margin: 0, fontSize: 19 }}>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="field-note">Run totals include one inferred outcome for each finished legacy study without run telemetry.
        Latency and call share use recorded telemetry only.</p>
    </section>
  );
}

function Evaluations({ studies }: { studies: OwnerMetrics["studies"] }) {
  const headers = ["Study", "Creator", "Date (UTC)", "Category", "Status", "Completed personas", "Human responses",
    "Claims / design cues / unclear", "Grounded", "Score SD", "AI vs. human MAE", "Latest run latency", "Fallback"];
  return (
    <section style={card} aria-labelledby="evaluations">
      <h2 id="evaluations">Study evaluation</h2>
      <p className="field-note">Grounding measures cue coverage on saved ratings. SD compares completed shoppers’ average scores.
        MAE compares the two groups’ average ratings across clarity, appeal, and credibility.</p>
      {studies.length ? <div className="ratings-wrap" tabIndex={0} aria-label="Scrollable study evaluation table">
        <table className="ratings">
          <thead><tr>{headers.map(name => <th key={name} scope="col">{name}</th>)}</tr></thead>
          <tbody>{studies.map(study => (
            <tr key={study.id}>
              <th scope="row"><a href={`/#study/${encodeURIComponent(study.id)}/findings`}>{study.name}</a></th>
              <td>{study.ownerEmail}</td>
              <td>{date(study.date)}</td><td>{study.category}</td><td>{study.status}</td>
              <td>{study.completedPersonas}/{study.personaSlots}</td><td>{study.humanCount}</td>
              <td>{study.visibleClaims} / {study.designCues} / {study.unclearDetails}</td>
              <td>{percent(study.groundingRate)}</td><td>{number(study.scoreSD)}</td>
              <td>{number(study.alignmentMAE)}</td>
              <td>{study.latencyMs === null ? (study.legacyRun ? "Legacy run" : "N/A") : `${study.latencyMs} ms`}</td>
              <td>{study.fallback ? "Yes" : study.legacyRun ? "Unknown" : "No recorded fallback"}</td>
            </tr>
          ))}</tbody>
        </table>
      </div> : <p className="report-empty">No studies yet.</p>}
    </section>
  );
}

function RecentLogs({ logs }: { logs: OwnerMetrics["recentLogs"] }) {
  return (
    <section style={card} aria-labelledby="logs">
      <h2 id="logs">Recent errors and fallbacks</h2>
      {logs.length ? <div className="ratings-wrap" tabIndex={0} aria-label="Scrollable recent log table">
        <table className="ratings">
          <thead><tr>{["Time (UTC)", "Study", "Stage", "Model", "Message"].map(name =>
            <th key={name} scope="col">{name}</th>)}</tr></thead>
          <tbody>{logs.map((log, index) => (
            <tr key={`${log.created_at}-${index}`}><td>{date(log.created_at, true)}</td>
              <td>{log.study_name}</td><td>{log.stage}</td><td>{log.model}</td>
              <td style={{ whiteSpace: "normal", minWidth: 220, overflowWrap: "anywhere" }}>{log.message}</td>
            </tr>
          ))}</tbody>
        </table>
      </div> : <p className="report-empty">No errors or fallbacks recorded.</p>}
    </section>
  );
}

export default async function OwnerPage() {
  const metrics = await getOwnerMetrics().catch(() => null);
  return (
    <main className="container workspace">
      <a className="crumb" href="/#library">← Back to Study Library</a>
      <div className="study-header">
        <div><p className="mono">DISC 472</p><h1>Owner Dashboard</h1></div>
        {metrics && <a className="button dark" href="/api/owner/metrics?format=csv" download>Export Evaluation Report (CSV)</a>}
      </div>
      {metrics ? <>
        <Summary summary={metrics.summary} />
        <Evaluations studies={metrics.studies} />
        <RecentLogs logs={metrics.recentLogs} />
      </> : <section style={card}><p role="alert">Could not load the dashboard from Firestore.</p>
        <a className="button outline" href="/owner">Try again</a></section>}
    </main>
  );
}
