import "server-only";
import type { HumanRatingsInput } from "@/types/study";
import { field } from "@/lib/study-api";
import { StudyError } from "@/lib/study-store";

function score(data: Record<string, unknown>, key: string) {
  const value = data[key];
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 5) {
    throw new StudyError(key + " must be an integer from 1 to 5.", 400);
  }
  return value;
}

export function parseHumanRatings(data: Record<string, unknown>): HumanRatingsInput {
  const reason = typeof data.scoreReason === "string" && !data.scoreReason.trim() ? undefined : data.scoreReason;
  return {
    first_impression: field(data, "firstImpression", 600), clarity_score: score(data, "clarityScore"),
    appeal_score: score(data, "appealScore"), credibility_score: score(data, "credibilityScore"),
    ...(reason === undefined ? {} : { score_reason: field(data, "scoreReason", 300) }),
  };
}

export function parseHumanSubmission(data: Record<string, unknown>) {
  if (typeof data.submissionId !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(data.submissionId)) {
    throw new StudyError("A valid submission ID is required.", 400);
  }
  const question = field(data, "followupQuestion", 160);
  if (!/^[^?\r\n]+\?$/.test(question)) throw new StudyError("A single follow-up question is required.", 400);
  return {
    id: data.submissionId.toLowerCase(), ...parseHumanRatings(data),
    followup_question: question, followup_answer: field(data, "followupAnswer", 600),
  };
}
