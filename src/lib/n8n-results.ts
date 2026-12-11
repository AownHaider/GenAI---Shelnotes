import "server-only";
import { isDeepStrictEqual } from "node:util";
import { N8nWebhookError } from "@/lib/n8n-client";
import type {
  FocusGroupTurn, FullStudyReport, HumanComparisonSummary, HumanMcqQuestion, HumanRatingSummary,
  ImageExtraction, MultiDesignComparison, PersonaEvaluationResult, PersonaInput, StudyComparison, StudyVariant, VariantId,
} from "@/types/study";

function invalid(): never {
  throw new N8nWebhookError("The n8n webhook returned an invalid ShelfNotes result. Check that the current workflow is published.", 502);
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  return value as Record<string, unknown>;
}

function text(value: unknown, max = 3000): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) return invalid();
  return value;
}

function array(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) return invalid();
  return value;
}

const texts = (value: unknown, max = 20) => array(value, max).map(item => text(item, 800));
const date = (value: unknown) => {
  const iso = text(value, 40);
  return Number.isFinite(Date.parse(iso)) ? iso : invalid();
};

function rating(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 5) return invalid();
  return value;
}

function parseExtraction(value: unknown): ImageExtraction {
  const row = object(value);
  return { visible_claims: texts(row.visible_claims), prominent_text: texts(row.prominent_text),
    design_cues: texts(row.design_cues), unclear_details: texts(row.unclear_details) };
}

function parseComparison(value: unknown): StudyComparison {
  const row = object(value);
  return { intent_vs_perception_summary: text(row.intent_vs_perception_summary), agreements: texts(row.agreements),
    disagreements: texts(row.disagreements), suggested_revisions: texts(row.suggested_revisions) };
}

function parseReport(value: unknown, personas: PersonaInput[], locked: PersonaEvaluationResult[]): FullStudyReport {
  const row = object(value);
  const entries = array(row.persona_results, personas.length);
  if (entries.length !== personas.length) return invalid();
  const persona_results = personas.map((persona, i): PersonaEvaluationResult => {
    const entry = object(entries[i]);
    if (entry.persona_id !== persona.id || entry.persona_name !== persona.name) return invalid();
    const identity = { persona_id: persona.id, persona_name: persona.name };
    const previous = locked.find(result => result.persona_id === persona.id);
    if (previous) {
      if (!isDeepStrictEqual(entry, previous)) return invalid();
      return previous;
    }
    if (entry.status === "failed") return { ...identity, status: "failed", error_message: text(entry.error_message, 800) };
    if (entry.status !== "completed") return invalid();
    return { ...identity, status: "completed", caught_eye: text(entry.caught_eye, 800),
      perceived_product_and_promise: text(entry.perceived_product_and_promise, 800),
      supports_or_weakens_promise: text(entry.supports_or_weakens_promise, 800),
      consider_or_reject_reason: text(entry.consider_or_reject_reason, 800),
      clarity_score: rating(entry.clarity_score), clarity_cue: text(entry.clarity_cue, 800),
      appeal_score: rating(entry.appeal_score), appeal_cue: text(entry.appeal_cue, 800),
      credibility_score: rating(entry.credibility_score), credibility_cue: text(entry.credibility_cue, 800) };
  });
  const completed_count = persona_results.filter(result => result.status === "completed").length;
  const failed_count = persona_results.length - completed_count;
  if (row.completed_count !== completed_count || row.failed_count !== failed_count) return invalid();
  return { extraction: parseExtraction(row.extraction), persona_results, comparison: parseComparison(row.comparison),
    completed_count, failed_count, generated_at: date(row.generated_at), model_used: text(row.model_used, 120),
    ...(row.comparison_error ? { comparison_error: text(row.comparison_error, 800) } : {}) };
}

function parseQuestions(value: unknown): HumanMcqQuestion[] {
  if (value === undefined) return [];
  const questions = array(value, 6).map(item => {
    const q = object(item);
    const options = array(q.options, 4).map(option => text(option, 160));
    if (options.length !== 4 || new Set(options).size !== 4) return invalid();
    return { question: text(q.question, 240), options };
  });
  return questions.length === 6 ? questions : invalid();
}

export function parseN8nEvaluation(value: unknown, id: string, personas: PersonaInput[],
  designs: { id: VariantId; locked: PersonaEvaluationResult[]; extraction?: ImageExtraction }[]) {
  const row = object(value);
  if (row.id !== id) return invalid();
  const multi = designs.length > 1;
  const entries = multi ? array(row.variants, 3).map(object) : [row];
  const questions = object(row.human_mcqs_by_variant);
  if (entries.length !== designs.length) return invalid();
  const variants = designs.map(({ id, locked, extraction }, index) => {
    const entry = entries[index];
    if (multi && entry.id !== id) return invalid();
    const report = entry.report === null ? null : parseReport(entry.report, personas, locked);
    if ((locked.length && !report) || (extraction && (!report || !isDeepStrictEqual(report.extraction, extraction)))) return invalid();
    const status: StudyVariant["status"] = !report?.completed_count ? "failed"
      : report.failed_count || report.comparison_error ? "partial" : "completed";
    if (entry.status !== status) return invalid();
    return { id, status, report,
      error: entry.error == null ? null : text(entry.error, 800), questions: parseQuestions(questions[id]) };
  });
  let comparison: MultiDesignComparison | undefined;
  if (row.multi_design_comparison !== undefined) {
    if (!multi || variants.some(v => v.status !== "completed")) return invalid();
    const ballot = object(row.multi_design_comparison);
    const ids = designs.map(v => v.id);
    const designId = (value: unknown): VariantId => ids.includes(value as VariantId) ? value as VariantId : invalid();
    const votes = array(ballot.persona_votes, personas.length).map(object);
    if (votes.length !== personas.length) return invalid();
    const vote_counts: Record<string, number> = Object.fromEntries(ids.map(id => [id, 0]));
    const persona_votes = personas.map(p => {
      const vote = votes.find(v => v.persona_id === p.id);
      if (!vote || vote.persona_name !== p.name) return invalid();
      const winning_variant_id = designId(vote.winning_variant_id);
      vote_counts[winning_variant_id]++;
      return { persona_id: p.id, persona_name: p.name, winning_variant_id, reason: text(vote.reason, 800),
        tradeoff_noted: text(vote.tradeoff_noted, 800) };
    });
    const winner_variant_id = designId(ballot.winner_variant_id);
    const when_each_wins = texts(ballot.when_each_wins, 3);
    if (when_each_wins.length !== ids.length || !isDeepStrictEqual(vote_counts, object(ballot.vote_counts)) ||
      ids.some(id => vote_counts[id] > vote_counts[winner_variant_id])) return invalid();
    const tied = ballot.tied_variant_ids === undefined ? [] : array(ballot.tied_variant_ids, 3).map(designId);
    comparison = { winner_variant_id, vote_counts, persona_votes, executive_verdict: text(ballot.executive_verdict),
      when_each_wins, ...(tied.length ? { tied_variant_ids: tied } : {}) };
  }
  return { variants, comparison, error: row.error == null ? null : text(row.error, 800) };
}

export function parseN8nFocusTurn(value: unknown, target: string, question: string, selected: PersonaEvaluationResult[]):
  Pick<FocusGroupTurn, "id" | "created_at" | "replies"> {
  const row = object(value);
  if (row.target !== target || row.question !== question) return invalid();
  const id = text(row.id, 120);
  const created_at = date(row.created_at);
  const replies = array(row.replies, selected.length).map(object);
  if (replies.length !== selected.length) return invalid();
  const groundedReplies = selected.map(({ persona_id, persona_name }) => {
    const reply = replies.find(item => item.persona_id === persona_id);
    if (!reply) return invalid();
    return { persona_id, persona_name, response: text(reply.response, 600),
      ...(reply.visual_cue_referenced ? { visual_cue_referenced: text(reply.visual_cue_referenced, 140) } : {}) };
  });
  return { id, created_at, replies: groundedReplies };
}

export function parseN8nComparison(value: unknown, ratings: HumanRatingSummary): HumanComparisonSummary {
  const row = object(value);
  const { participant_count } = ratings;
  const count = row.themed_response_count;
  if (row.participant_count !== participant_count || typeof count !== "number" || !Number.isInteger(count) ||
    count < 0 || count > Math.min(100, participant_count)) return invalid();
  for (const key of ["avg_clarity", "avg_appeal", "avg_credibility"] as const) {
    const average = row[key];
    if (typeof average !== "number" || !Number.isFinite(average) || Math.abs(average - ratings[key]) > 1e-9) return invalid();
  }
  const themes = array(row.themes, 8).map(item => {
    const { theme, count: matching, sample_quote } = object(item);
    if (typeof matching !== "number" || !Number.isInteger(matching) || matching < 1 || matching > count) return invalid();
    return { theme: text(theme, 800), count: matching, sample_quote: text(sample_quote, 600) };
  });
  return { ...ratings, themes, themed_response_count: count, synthesized_at: date(row.synthesized_at),
    ai_vs_human_agreements: texts(row.ai_vs_human_agreements), ai_vs_human_differences: texts(row.ai_vs_human_differences) };
}
