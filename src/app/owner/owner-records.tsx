"use client";

import { useState } from "react";
import type { OwnerMetrics } from "@/lib/owner-metrics";
import { formatDate, formatLatency, formatNumber, formatPercent } from "./format";

type Study = OwnerMetrics["studies"][number];
type Log = OwnerMetrics["recentLogs"][number];

function StudyDetails({ study }: { study: Study }) {
  return (
    <details className="owner-record">
      <summary>
        <span><strong>{study.name || "Untitled study"}</strong><small>{study.category} · {formatDate(study.date)} UTC</small></span>
        <span className="owner-status" data-status={study.status}>{study.status}</span>
        <span className="owner-record-counts">{study.completedPersonas}/{study.personaSlots} personas · {study.humanCount} human</span>
      </summary>
      <div className="owner-record-body">
        <dl className="owner-facts">
          <div><dt>Creator</dt><dd>{study.ownerEmail}</dd></div>
          <div><dt>Visible claims</dt><dd>{study.visibleClaims}</dd></div>
          <div><dt>Design cues</dt><dd>{study.designCues}</dd></div>
          <div><dt>Unclear details</dt><dd>{study.unclearDetails}</dd></div>
          <div><dt>Visual grounding</dt><dd>{formatPercent(study.groundingRate)}</dd></div>
          <div><dt>Persona score SD</dt><dd>{formatNumber(study.scoreSD)}</dd></div>
          <div><dt>AI vs. human MAE</dt><dd>{formatNumber(study.alignmentMAE)}</dd></div>
          <div><dt>Latest run time</dt><dd>{study.legacyRun ? "Legacy run" : formatLatency(study.latencyMs)}</dd></div>
          <div><dt>Fallback recorded</dt><dd>{study.fallback ? "Yes" : study.legacyRun ? "Unknown" : "No"}</dd></div>
        </dl>
        <a className="button outline" href={`/#study/${encodeURIComponent(study.id)}/findings`}>Open study</a>
      </div>
    </details>
  );
}

function StudyList({ studies }: { studies: Study[] }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const statuses = [...new Set(studies.map(study => study.status))].sort();
  const query = search.trim().toLowerCase();
  const matches = studies.filter(study => (!status || study.status === status) &&
    [study.name, study.ownerEmail, study.category].some(text => text.toLowerCase().includes(query)));
  return (
    <section className="owner-section" aria-labelledby="evaluations">
      <h2 id="evaluations">Study evaluation</h2>
      <div className="owner-filters">
        <label>Search studies<input type="search" placeholder="Title, creator, or category" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <label>Status<select value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">All statuses</option>
          {statuses.map(value => <option key={value} value={value}>{value}</option>)}
        </select></label>
      </div>
      <p className="owner-match-count" role="status">{matches.length} of {studies.length} studies</p>
      {matches.length ? matches.map(study => <StudyDetails key={study.id} study={study} />)
        : <p className="owner-empty">{studies.length ? "No studies match these filters." : "No studies yet."}</p>}
    </section>
  );
}

function LogList({ logs }: { logs: Log[] }) {
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("");
  const stages = [...new Set(logs.map(log => log.stage))].sort();
  const query = search.trim().toLowerCase();
  const matches = logs.map((log, index) => ({ log, index })).filter(({ log }) => (!stage || log.stage === stage) &&
    [log.study_name, log.message, log.model].some(text => text.toLowerCase().includes(query)));
  return (
    <section className="owner-section" aria-labelledby="logs">
      <h2 id="logs">Recent errors and fallbacks</h2>
      <div className="owner-filters">
        <label>Search logs<input type="search" placeholder="Study, model, or message" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <label>Stage<select value={stage} onChange={event => setStage(event.target.value)}>
          <option value="">All stages</option>
          {stages.map(value => <option key={value} value={value}>{value}</option>)}
        </select></label>
      </div>
      <p className="owner-match-count" role="status">{matches.length} of {logs.length} entries</p>
      {matches.length ? matches.map(({ log, index }) => (
        <details className="owner-record owner-log" key={index}>
          <summary><span><strong>{log.message}</strong><small>{log.study_name || "Untitled study"} · {formatDate(log.created_at, true)} UTC</small></span>
            <span className="owner-status">{log.stage}</span></summary>
          <div className="owner-record-body"><dl className="owner-facts"><div><dt>Model</dt><dd>{log.model}</dd></div></dl></div>
        </details>
      )) : <p className="owner-empty">{logs.length ? "No logs match these filters." : "No errors or fallbacks recorded."}</p>}
    </section>
  );
}

export function OwnerRecords({ studies, logs }: { studies: Study[]; logs: Log[] }) {
  return <><StudyList studies={studies} /><LogList logs={logs} /></>;
}
