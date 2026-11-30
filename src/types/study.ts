export interface PersonaInput {
  id: string;
  name: string;
  focus_area: string;
  buying_goal: string;
  checks_first: string;
  reason_for_doubt: string;
}

export interface ImageExtraction {
  visible_claims: string[];
  prominent_text: string[];
  design_cues: string[];
  unclear_details: string[];
}

export interface GeminiDiagnostic {
  model: string;
  provider_status: number | null;
  provider_code?: string;
  provider_message: string;
  response_excerpt?: string;
}

export interface PersonaEvaluationResult {
  persona_id: string;
  persona_name: string;
  status: "completed" | "failed";
  error_message?: string;
  error_diagnostic?: GeminiDiagnostic;
  caught_eye?: string;
  perceived_product_and_promise?: string;
  supports_or_weakens_promise?: string;
  consider_or_reject_reason?: string;
  clarity_score?: number;
  clarity_cue?: string;
  appeal_score?: number;
  appeal_cue?: string;
  credibility_score?: number;
  credibility_cue?: string;
}

export interface StudyComparison {
  intent_vs_perception_summary: string;
  agreements: string[];
  disagreements: string[];
  suggested_revisions: string[];
}

export interface FullStudyReport {
  extraction: ImageExtraction;
  persona_results: PersonaEvaluationResult[];
  comparison: StudyComparison;
  completed_count: number;
  failed_count: number;
  model_used: string;
  models_attempted?: string[];
  generated_at: string;
  comparison_error?: string;
  comparison_diagnostic?: GeminiDiagnostic;
}

export interface StudyBrief {
  title: string;
  productCategory: string;
  intendedMessage: string;
  imageDataUrl: string;
  personas: PersonaInput[];
}

export interface SavedStudy extends StudyBrief {
  id: string;
  createdAt: string;
  status: "pending" | "running" | "completed" | "partial" | "failed";
  stage: "extraction" | "personas" | "synthesis" | null;
  evaluatedCount: number;
  report: FullStudyReport | null;
  error: string | null;
  humanRatings?: HumanRatingSummary;
  humanComparison?: HumanComparisonSummary;
  humanComparisonCurrent?: boolean;
  focus_group_turns?: FocusGroupTurn[];
  suggested_followup_questions?: string[];
}

export interface FocusGroupReply {
  persona_id: string;
  persona_name: string;
  response: string;
  visual_cue_referenced?: string;
}

export interface FocusGroupTurn {
  id: string;
  created_at: string;
  target: "all" | string;
  target_label: string;
  question: string;
  replies: FocusGroupReply[];
}

export interface PublicStudy {
  id: string;
  study_name: string;
  product_category: string;
  image_data_url: string;
}

export interface HumanRatingsInput {
  first_impression: string;
  clarity_score: number;
  appeal_score: number;
  credibility_score: number;
  score_reason?: string;
}

export interface HumanResponse extends HumanRatingsInput {
  id: string;
  study_id: string;
  created_at: string;
  followup_question: string;
  followup_answer: string;
}

export interface HumanRatingSummary {
  participant_count: number;
  avg_clarity: number;
  avg_appeal: number;
  avg_credibility: number;
}

export interface HumanComparisonSummary extends HumanRatingSummary {
  themes: { theme: string; count: number; sample_quote: string }[];
  themed_response_count: number;
  ai_vs_human_agreements: string[];
  ai_vs_human_differences: string[];
  synthesized_at: string;
}
