import type { SavedStudy, TelemetryEntry, HumanResponse, VariantId } from "@/types/study";

export type MetricStudy = Pick<SavedStudy, "id" | "title" | "createdAt" | "status"> & {
  category: string;
  ownerEmail?: string;
  report?: Pick<NonNullable<SavedStudy["report"]>, "extraction" | "persona_results" | "models_attempted"> | null;
  focus_group_turns?: unknown[];
  variants?: { id: VariantId; report: MetricStudy["report"] }[];
};

export type MetricHuman = Pick<HumanResponse, "study_id" | "variant_id" | "clarity_score" | "appeal_score" | "credibility_score">;

export interface OwnerLog {
  created_at: string;
  study_name: string;
  stage: string;
  model: string;
  message: string;
}

const dimensions = ["clarity", "appeal", "credibility"] as const;
const average = (numbers: number[]) => numbers.length ? numbers.reduce((total, n) => total + n, 0) / numbers.length : null;
const percentage = (part: number, total: number) => total ? 100 * part / total : null;
const isScore = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5;
const isRun = (entry: TelemetryEntry) => entry.operation === "study_run" || entry.operation === "retry_run";

function groupByStudy<T extends { study_id: string }>(items: T[]) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(item.study_id);
    if (group) group.push(item);
    else groups.set(item.study_id, [item]);
  }
  return groups;
}

function usage(entries: TelemetryEntry[]) {
  return entries.reduce((totals, entry) => {
    totals.primaryCalls += entry.primary_calls ?? 0;
    totals.fallbackCalls += entry.fallback_calls ?? 0;
    totals.retries += entry.retry_attempts ?? 0;
    return totals;
  }, { primaryCalls: 0, fallbackCalls: 0, retries: 0 });
}

function evaluateDesign(report: MetricStudy["report"], people: MetricHuman[]) {
  const personas = report?.persona_results?.filter(persona => persona.status === "completed") ?? [];
  let grounded = 0;
  let rated = 0;
  for (const persona of personas) {
    for (const key of dimensions) {
      // A missing cue on a valid legacy rating counts as ungrounded.
      if (!isScore(persona[`${key}_score`])) continue;
      rated++;
      const cue = persona[`${key}_cue`];
      if (typeof cue === "string" && cue.trim()) grounded++;
    }
  }
  const personaMeans = personas.flatMap(persona => {
    const scores = dimensions.map(key => persona[`${key}_score`]).filter(isScore);
    return scores.length === dimensions.length ? [average(scores)!] : [];
  });
  const panelMean = average(personaMeans);
  const scoreSD = personaMeans.length >= 2 && panelMean !== null
    ? Math.sqrt(average(personaMeans.map(mean => (mean - panelMean) ** 2))!) : null;
  const differences = dimensions.flatMap(key => {
    const ai = average(personas.map(persona => persona[`${key}_score`]).filter(isScore));
    const human = average(people.map(person => person[`${key}_score`]).filter(isScore));
    return ai === null || human === null ? [] : [Math.abs(ai - human)];
  });
  const extraction = report?.extraction;
  return {
    completedPersonas: personas.length, grounded, rated, scoreSD,
    alignmentMAE: differences.length === dimensions.length ? average(differences) : null,
    visibleClaims: extraction?.visible_claims?.length ?? 0, designCues: extraction?.design_cues?.length ?? 0,
    unclearDetails: extraction?.unclear_details?.length ?? 0,
  };
}

function evaluate(study: MetricStudy, people: MetricHuman[], entries: TelemetryEntry[]) {
  const variants = study.variants ?? [{id:"A" as const,report:study.report}];
  const evaluations = variants.map(variant => evaluateDesign(variant.report, people.filter(person => (person.variant_id ?? "A") === variant.id)));
  const sum = (key: "grounded" | "rated" | "completedPersonas" | "visibleClaims" | "designCues" | "unclearDetails") =>
    evaluations.reduce((total, row) => total + row[key], 0);
  const runs = entries.filter(isRun);
  const latestRun = runs.reduce<TelemetryEntry | undefined>((latest, run) =>
    !latest || run.created_at > latest.created_at ? run : latest, undefined);
  const terminal = study.status === "completed" || study.status === "partial" || study.status === "failed";
  const legacy = terminal && !latestRun;
  const counts = { completed: 0, partial: 0, failed: 0 };
  for (const run of runs) counts[run.status]++;
  if (legacy) counts[study.status as keyof typeof counts]++;
  return {
    id: study.id, date: study.createdAt, name: study.title, category: study.category, status: study.status,
    ownerEmail: study.ownerEmail ?? "Legacy (unassigned)",
    completedPersonas: sum("completedPersonas"), personaSlots: variants.length * 5,
    humanCount: people.length, focusTurns: study.focus_group_turns?.length ?? 0,
    visibleClaims: sum("visibleClaims"), designCues: sum("designCues"), unclearDetails: sum("unclearDetails"),
    grounded: sum("grounded"), rated: sum("rated"), groundingRate: percentage(sum("grounded"), sum("rated")),
    scoreSD: average(evaluations.flatMap(row => row.scoreSD ?? [])),
    alignmentMAE: average(evaluations.flatMap(row => row.alignmentMAE ?? [])),
    latencyMs: latestRun?.latency_ms ?? null, legacyRun: legacy,
    fallback: entries.some(entry => entry.fallback_triggered) ||
      variants.some(variant => (variant.report?.models_attempted?.length ?? 0) > 1),
    counts, ...usage(entries),
  };
}

export function computeOwnerMetrics(studies: MetricStudy[], human: MetricHuman[], telemetry: TelemetryEntry[], errors: OwnerLog[]) {
  const humans = groupByStudy(human);
  const logs = groupByStudy(telemetry);
  const evaluations = studies.map(study => evaluate(study, humans.get(study.id) ?? [], logs.get(study.id) ?? []))
    .sort((a, b) => b.date.localeCompare(a.date));
  const runs = telemetry.filter(isRun);
  const totals = usage(telemetry);
  const totalCalls = totals.primaryCalls + totals.fallbackCalls;
  const runCounts = { completed: 0, partial: 0, failed: 0 };
  for (const run of runs) runCounts[run.status]++;
  for (const row of evaluations) if (row.legacyRun) runCounts[row.status as keyof typeof runCounts]++;
  const recent = telemetry.filter(entry => entry.status !== "completed" || entry.fallback_triggered).map(entry => ({
    created_at: entry.created_at, study_name: entry.study_name, stage: entry.stage || entry.operation,
    model: entry.models_used.join(" → ") || entry.primary_model,
    message: entry.error_summary || (entry.fallback_triggered ? "Fallback model called." : "Operation did not complete."),
  }));
  return {
    summary: {
      totalStudies: studies.length, runCounts, totalHumanResponses: human.length,
      totalFocusTurns: evaluations.reduce((n, row) => n + row.focusTurns, 0),
      averageRunLatencyMs: average(runs.map(run => run.latency_ms)),
      ...totals, primaryShare: percentage(totals.primaryCalls, totalCalls),
      fallbackShare: percentage(totals.fallbackCalls, totalCalls),
      groundingRate: percentage(evaluations.reduce((n, row) => n + row.grounded, 0),
        evaluations.reduce((n, row) => n + row.rated, 0)),
      averagePersonaSD: average(evaluations.flatMap(row => row.scoreSD ?? [])),
      overallAlignmentMAE: average(evaluations.flatMap(row => row.alignmentMAE ?? [])),
    },
    studies: evaluations,
    recentLogs: [...errors, ...recent].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 25),
  };
}

export type OwnerMetrics = ReturnType<typeof computeOwnerMetrics>;

export function evaluationCsv(metrics: OwnerMetrics) {
  const header = [
    "Study ID", "Study", "Created at (UTC)", "Category", "Status", "Completed personas", "Persona slots", "Human submissions",
    "Visible claims", "Design cues", "Unclear details", "Grounded dimensions", "Rated dimensions", "Visual grounding (%)",
    "Persona score SD", "AI vs human MAE", "Latest run latency (ms)", "Legacy run", "Fallback used",
    "Completed runs", "Partial runs", "Failed runs", "Focus group turns", "Primary calls", "Fallback calls", "Automatic retries",
  ];
  const rows = metrics.studies.map(row => [
    row.id, row.name, row.date, row.category, row.status, row.completedPersonas, row.personaSlots, row.humanCount,
    row.visibleClaims, row.designCues, row.unclearDetails, row.grounded, row.rated, row.groundingRate,
    row.scoreSD, row.alignmentMAE, row.latencyMs, row.legacyRun ? "Yes" : "No",
    row.fallback ? "Yes" : row.legacyRun ? "Unknown" : "No recorded fallback",
    row.counts.completed, row.counts.partial, row.counts.failed, row.focusTurns, row.primaryCalls, row.fallbackCalls, row.retries,
  ]);
  const cell = (value: string | number | null) => {
    if (typeof value === "number") return String(Number(value.toFixed(4)));
    const text = value ?? "";
    const safe = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
    return '"' + safe.replace(/"/g, '""') + '"';
  };
  return "\uFEFF" + [header, ...rows].map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
