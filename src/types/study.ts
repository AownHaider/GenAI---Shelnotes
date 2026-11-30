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
}
