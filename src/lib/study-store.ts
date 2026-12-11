import "server-only";
import { randomUUID } from "node:crypto";
import type { DocumentReference, Transaction } from "firebase-admin/firestore";
import { getFirebaseAdmin } from "@/lib/firebase-admin";
import type { AuthenticatedUser } from "@/lib/auth-server";
import {
  GeminiStageError, PipelineError, evaluateMultiDesignComparison, generateFocusGroupQuestions, generateFocusGroupReplies, generateHumanFollowup,
  blindFounderText, redactDiagnostic, requireModelConfig, runStudyPipeline, synthesizeHumanComparison, type AiAttemptObserver,
} from "@/lib/ai-pipeline";
import { getN8nEnv, getServerEnv } from "@/lib/env";
import { callNn8nWebhook, N8nWebhookError, n8nModel } from "@/lib/n8n-client";
import { parseN8nComparison, parseN8nEvaluation, parseN8nFocusTurn } from "@/lib/n8n-results";
import { computeOwnerMetrics, type MetricHuman, type MetricStudy, type OwnerLog } from "@/lib/owner-metrics";
import type {
  FocusGroupTurn, FullStudyReport, GeminiDiagnostic, HumanMcqQuestion, HumanRatingsInput, HumanRatingSummary, HumanResponse, ImageExtraction,
  PersonaEvaluationResult, PublicStudy, SavedStudy, StudyBrief, StudyVariant, TelemetryEntry, VariantId,
} from "@/types/study";

export class StudyError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export const maxImageDataUrlBytes = 750 * 1024;
const leaseMs = 5 * 60_000;

type StudyDocument = Omit<SavedStudy, "id"> & {
  lease?: { token: string; expiresAt: number } | null;
  extraction?: ImageExtraction | null;
  checkpoints?: PersonaEvaluationResult[];
  runModel?: string;
  humanTotals?: HumanTotals;
  humanComparisonReportAt?: string | null;
  focusSuggestionsReportAt?: string;
  variantLabels?: Partial<Record<VariantId, string>>;
  comparisonVersions?: string;
  variantLabel?: string;
  variant_id?: VariantId;
  human_mcq_questions?: HumanMcqQuestion[];
  deleting?: boolean;
  deleteLease?: { token: string; expiresAt: number } | null;
};

function designRef(id: string, variant: VariantId = "A") {
  const study = firestore().collection("studies").doc(id);
  return variant === "A" ? study : study.collection("variants").doc(variant);
}

function requireStudyOwner(data: StudyDocument | undefined, uid?: string) {
  if (!data) throw new StudyError("Study not found.", 404);
  if (uid !== undefined && data.owner_uid !== uid) throw new StudyError("This study does not belong to your account.", 403);
  return data;
}

function requireActiveStudy(data: StudyDocument | undefined, uid?: string) {
  data = requireStudyOwner(data, uid);
  if (data.deleting) throw new StudyError("Study deletion is in progress. Return to the Library.", 409);
  return data;
}

async function requireActiveRoot(tx: Transaction, id: string, variant: VariantId, uid?: string) {
  if (variant !== "A") requireActiveStudy((await tx.get(designRef(id))).data() as StudyDocument | undefined, uid);
}

type HumanTotals = { count: number; clarity: number; appeal: number; credibility: number };
const emptyHumanTotals = { count: 0, clarity: 0, appeal: 0, credibility: 0 };

function humanRatings(totals: HumanTotals): HumanRatingSummary {
  const average = (sum: number) => totals.count ? sum / totals.count : 0;
  return {
    participant_count: totals.count, avg_clarity: average(totals.clarity),
    avg_appeal: average(totals.appeal), avg_credibility: average(totals.credibility),
  };
}

function comparisonIsCurrent(study: StudyDocument) {
  return !!study.humanComparison &&
    study.humanComparison.participant_count === study.humanTotals?.count &&
    study.humanComparisonReportAt === (study.report?.generated_at ?? null);
}

function firestore() {
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    throw new StudyError("Remove FIRESTORE_EMULATOR_HOST to use the required Firebase Firestore database.", 503);
  }
  const firebase = getFirebaseAdmin();
  if (!firebase.db) {
    const message = firebase.reason === "missing-or-invalid-config"
      ? "Firebase Firestore requires valid FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY values."
      : "Firebase Admin could not initialize. Check the Firestore service account configuration.";
    throw new StudyError(message, 503);
  }
  return firebase.db;
}

async function fire<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof StudyError || error instanceof PipelineError) throw error;
    const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
    if (code === "7" || code === "16") {
      throw new StudyError("Firebase Firestore denied access. Check the service account permissions.", 503);
    }
    throw new StudyError("Firebase Firestore request failed. Check that the database exists and is reachable.", 503);
  }
}

type TelemetryOutcome = Pick<TelemetryEntry, "status" | "error_summary"> & { stage?: string };

function publicDiagnostic(message: string) {
  return redactDiagnostic(message.split(" Response excerpt:")[0], 400);
}

async function recordOperation<T>(
  study: { id: string; title: string; variant?: VariantId },
  operation: TelemetryEntry["operation"],
  stage: string,
  execute: (observe: AiAttemptObserver) => Promise<T>,
  model?: string,
  outcome: (value: T) => TelemetryOutcome = () => ({ status: "completed" }),
  external = false,
): Promise<T> {
  const { openRouter, gemini } = getServerEnv();
  const primaryModel = model ?? (openRouter.apiKey ? openRouter.model : gemini.model);
  const start = performance.now();
  const models = new Set<string>(external ? [primaryModel] : []);
  let primaryCalls = 0;
  let fallbackCalls = 0;
  let retries = 0;
  let reportedCost = 0;
  let billedResponses = 0;
  let latestStage = stage;
  let fallbackStage: string | undefined;
  let result: TelemetryOutcome = { status: "failed" };
  try {
    const observe: AiAttemptObserver = (used, kind, calledStage) => {
      models.add(used);
      latestStage = calledStage;
      if (kind === "fallback") {
        fallbackCalls++;
        fallbackStage = calledStage;
      }
      else primaryCalls++;
      if (kind === "retry") retries++;
    };
    observe.recordCost = usd => {
      reportedCost += usd;
      billedResponses++;
    };
    const value = await execute(observe);
    result = outcome(value);
    return value;
  } catch (error) {
    result = {
      status: "failed",
      error_summary: error instanceof GeminiStageError
        ? `Model request failed${error.diagnostic.provider_status === null ? "" : ` (HTTP ${error.diagnostic.provider_status})`}. ` +
          publicDiagnostic(error.diagnostic.provider_message)
        : error instanceof Error ? publicDiagnostic(error.message) : "Operation failed.",
      ...(error instanceof GeminiStageError ? { stage: error.stage } : {}),
    };
    throw error;
  } finally {
    const id = randomUUID();
    const cost = billedResponses ? { cost_usd: Math.round(reportedCost * 1e12) / 1e12, billed_responses: billedResponses } : {};
    const entry: TelemetryEntry = {
      id, created_at: new Date().toISOString(), study_id: study.id, study_name: study.title, operation,
      status: result.status, primary_model: primaryModel, models_used: [...models],
      fallback_triggered: fallbackCalls > 0, retry_attempts: retries,
      primary_calls: primaryCalls, fallback_calls: fallbackCalls,
      stage: result.stage ?? (result.status === "completed" ? fallbackStage : undefined) ?? latestStage,
      latency_ms: Math.round(performance.now() - start),
      ...cost,
      ...(study.variant ? { variant_id: study.variant } : {}),
      ...(result.error_summary ? { error_summary: publicDiagnostic(result.error_summary) } : {}),
    };
    if (billedResponses && (operation === "study_run" || operation === "retry_run")) {
      console.info("ShelfNotes OpenRouter usage", {
        study_id: study.id, operation, variant_id: study.variant ?? null,
        model: primaryModel, status: result.status, requests: primaryCalls + fallbackCalls, ...cost,
      });
    }
    try {
      const db = firestore();
      await db.runTransaction(async tx => {
        const root = (await tx.get(designRef(study.id))).data();
        if (root && !root.deleting) tx.create(db.collection("telemetry_logs").doc(id), entry);
      });
    } catch {
      console.warn("ShelfNotes could not save operation telemetry.", { operation });
    }
  }
}

function present(id: string, data: StudyDocument): SavedStudy {
  const { lease, extraction, checkpoints, runModel, humanTotals, humanComparisonReportAt,
    focusSuggestionsReportAt, suggested_followup_questions, variantLabels, comparisonVersions, variantLabel,
    variant_id, human_mcq_questions, deleting, deleteLease, ...study } = data;
  const suggestions = suggested_followup_questions && focusSuggestionsReportAt === data.report?.generated_at
    ? { suggested_followup_questions } : {};
  const human = humanTotals ? {
    humanRatings: humanRatings(humanTotals), humanComparisonCurrent: comparisonIsCurrent(data),
  } : {};
  if (study.status === "running" && (!lease || lease.expiresAt <= Date.now())) {
    return {
      ...study, ...human, ...suggestions, id, status: "failed", stage: null,
      error: "This run was interrupted. Retry to resume from its saved progress.",
    };
  }
  return { ...study, ...human, ...suggestions, id };
}

export function parseStudyImage(imageDataUrl: string) {
  if (Buffer.byteLength(imageDataUrl) > maxImageDataUrlBytes) {
    throw new StudyError("Compressed image exceeds 750 KiB including base64. Choose a smaller packaging image.", 413);
  }
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(imageDataUrl);
  if (!match) throw new StudyError("Expected a JPEG, PNG, or WebP base64 image data URL.", 400);
  const [, mimeType, imageBase64] = match;
  const bytes = Buffer.from(imageBase64, "base64");
  const validSignature = mimeType === "image/jpeg" ? bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
    : mimeType === "image/png" ? bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
    : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  if (!validSignature || bytes.toString("base64") !== imageBase64) {
    throw new StudyError("Image data does not match its encoding or media type.", 400);
  }
  return { imageBase64, mimeType };
}

export async function createStudy(brief: StudyBrief, id: string, user: AuthenticatedUser) {
  const { designs, ...base } = brief;
  parseStudyImage(brief.imageDataUrl);
  for (const design of designs ?? []) {
    if (designs!.length > 1 && Buffer.byteLength(design.image_data_url) > 240 * 1024) {
      throw new StudyError("Compress each design to 240 KiB or less before creating a comparison.", 413);
    }
    parseStudyImage(design.image_data_url);
  }
  const db = firestore();
  const ref = db.collection("studies").doc(id);
  const owner = { owner_uid: user.uid, ...(user.email ? { owner_email: user.email } : {}) };
  const variantLabels = designs && (designs.length > 1 || designs[0].label !== "Design A")
    ? Object.fromEntries(designs.map(design => [design.id, design.label])) : undefined;
  const data: StudyDocument = {
    ...base, ...owner, ...(variantLabels ? { variantLabels } : {}),
    createdAt: new Date().toISOString(), status: "pending", stage: null,
    evaluatedCount: 0, report: null, error: null,
  };
  await fire(() => db.runTransaction(async (tx) => {
    const existing = await tx.get(ref);
    if (existing.exists) {
      const saved = requireActiveStudy(existing.data() as StudyDocument, user.uid);
      if (saved.title !== brief.title || saved.productCategory !== brief.productCategory ||
          saved.intendedMessage !== brief.intendedMessage || saved.imageDataUrl !== brief.imageDataUrl ||
          (saved.target_shopper ?? "") !== (brief.target_shopper ?? "") ||
          (["A", "B", "C"] as const).some(key => saved.variantLabels?.[key] !== variantLabels?.[key]) ||
          saved.personas.some((persona, i) => Object.entries(persona).some(
            ([key, value]) => brief.personas[i][key as keyof typeof persona] !== value,
          ))) {
        throw new StudyError("This study ID is already in use. Start a new study for the changed brief.", 409);
      }
      for (const design of designs?.slice(1) ?? []) {
        const previous = await tx.get(ref.collection("variants").doc(design.id));
        if (previous.data()?.imageDataUrl !== design.image_data_url) {
          throw new StudyError("This study ID already has different packaging designs.", 409);
        }
      }
      return;
    }
    tx.create(ref, data);
    for (const design of designs?.slice(1) ?? []) {
      tx.create(ref.collection("variants").doc(design.id), {
        ...base, ...owner, imageDataUrl: design.image_data_url, createdAt: data.createdAt,
        status: "pending", stage: null, evaluatedCount: 0, report: null, error: null,
        variant_id: design.id, variantLabel: design.label,
      });
    }
  }));
  return getStudy(id, user.uid);
}

export async function listStudies(uid: string) {
  return fire(async () => {
    const db = firestore();
    const snapshot = await db.collection("studies").where("owner_uid", "==", uid).get();
    const owned = snapshot.docs.sort((a, b) => String(b.get("createdAt")).localeCompare(String(a.get("createdAt"))));
    return Promise.all(owned.map(async doc => {
      const data = doc.data() as StudyDocument;
      const study = present(doc.id, data);
      const ids = (["B", "C"] as const).filter(key => data.variantLabels?.[key]);
      if (!ids.length) return study;
      const children = await db.getAll(...ids.map(key => designRef(doc.id, key)), {
        fieldMask: ["status", "lease.expiresAt", "report.generated_at", "report.completed_count"],
      });
      const reports = [data, ...children.map(child => child.data() as StudyDocument | undefined)];
      const status = combinedDesignStatus(reports.map(item => ({
        report: item?.report ?? null, status: item ? present(doc.id, item).status : "pending",
      })), data.comparisonVersions === reports.map(item => item?.report?.generated_at ?? "").join("|"));
      return { ...study, status };
    }));
  });
}

export async function getOwnerMetrics() {
  return fire(async () => {
    const db = firestore();
    const [studyDocs, humanDocs, telemetryDocs, errorDocs] = await Promise.all([
      db.collection("studies").select("title", "createdAt", "productCategory", "status", "lease.expiresAt",
        "report.extraction", "report.persona_results", "report.models_attempted", "report.generated_at",
        "focus_group_turns", "variantLabels", "comparisonVersions", "owner_email", "owner_uid").get(),
      db.collectionGroup("human_responses").select("study_id", "variant_id", "clarity_score", "appeal_score", "credibility_score").get(),
      db.collection("telemetry_logs").get(),
      db.collection("run_logs").orderBy("createdAt", "desc").limit(25)
        .select("createdAt", "studyId", "stage", "model", "message", "provider_message").get(),
    ]);
    const studies = await Promise.all(studyDocs.docs.map(async doc => {
      const data = doc.data() as StudyDocument;
      const keys = (["B", "C"] as const).filter(key => data.variantLabels?.[key]);
      const children = keys.length ? await db.getAll(...keys.map(key => designRef(doc.id, key)), {
        fieldMask: ["status", "lease.expiresAt", "report.extraction", "report.persona_results",
          "report.models_attempted", "report.generated_at", "report.completed_count"],
      }) : [];
      const variants = keys.length ? [
        {id:"A" as const, status:present(doc.id, data).status, report:data.report},
        ...children.map((child, index) => {
          const saved = child.data() as StudyDocument | undefined;
          return {id:keys[index], status:saved ? present(doc.id, saved).status : "pending", report:saved?.report ?? null} as const;
        }),
      ] : undefined;
      return {
        id: doc.id, title: data.title, createdAt: data.createdAt,
        ownerEmail: data.owner_email ?? (data.owner_uid ? "Email not available" : "Legacy (unassigned)"),
        category: data.productCategory, status: variants
          ? combinedDesignStatus(variants, data.comparisonVersions === variants.map(variant => variant.report?.generated_at ?? "").join("|"))
          : present(doc.id, data).status,
        report: data.report, focus_group_turns: data.focus_group_turns,
        variants,
      } satisfies MetricStudy;
    }));
    const names = new Map(studies.map(study => [study.id, study.title]));
    const humans = humanDocs.docs.map(doc => doc.data() as MetricHuman).filter(response => names.has(response.study_id));
    const telemetry = telemetryDocs.docs.map(doc => doc.data() as TelemetryEntry).map(entry => ({
      ...entry, ...(entry.error_summary ? { error_summary: publicDiagnostic(entry.error_summary) } : {}),
    }));
    const errors = errorDocs.docs.map(doc => {
      const data = doc.data();
      return {
        created_at: data.createdAt, study_name: names.get(data.studyId) ?? "Unknown study",
        stage: data.stage ?? "Run", model: data.model ?? "Unknown",
        message: publicDiagnostic(data.message || data.provider_message || "Run step failed."),
      } satisfies OwnerLog;
    });
    return computeOwnerMetrics(studies, humans, telemetry, errors);
  });
}

export async function getStudy(id: string, uid: string) {
  return fire(async () => {
    const doc = await firestore().collection("studies").doc(id).get();
    if (!doc.exists) throw new StudyError("Study not found.", 404);
    const data = requireActiveStudy(doc.data() as StudyDocument, uid);
    const study: SavedStudy = {
      ...present(doc.id, data), ...(getN8nEnv().evaluateUrl ? { evaluation_backend: "n8n" } : {}),
    };
    if (!data.variantLabels?.B) {
      return data.variantLabels?.A ? { ...study, variants: await readDesigns(id, data) } : study;
    }
    const variants = await readDesigns(id, data);
    const currentComparison = data.comparisonVersions === designVersions(variants) ? study.multi_design_comparison : undefined;
    const { multi_design_comparison, ...base } = study;
    return {
      ...base, variants, status: combinedDesignStatus(variants, !!currentComparison),
      ...(currentComparison ? { multi_design_comparison: currentComparison } : {}),
    };
  });
}

export async function deleteStudy(id: string, uid: string) {
  const db = firestore();
  const root = designRef(id);
  const token = randomUUID();
  await fire(() => db.runTransaction(async tx => {
    const study = await tx.get(root);
    const data = requireStudyOwner(study.data() as StudyDocument | undefined, uid);
    const [b, c] = await tx.getAll(root.collection("variants").doc("B"), root.collection("variants").doc("C"));
    const now = Date.now();
    if (data.deleteLease && data.deleteLease.expiresAt > now) {
      throw new StudyError("This study is already being deleted.", 409);
    }
    if (!data.deleting && [study, b, c].some(doc => {
      const saved = doc.data() as StudyDocument | undefined;
      return saved?.status === "running" && !!saved.lease && saved.lease.expiresAt > now;
    })) throw new StudyError("Wait for the study run to finish before deleting it.", 409);
    tx.update(root, { deleting: true, deleteLease: { token, expiresAt: now + leaseMs } });
  }));

  try {
    await fire(async () => {
      const variants = await root.collection("variants").listDocuments();
      const related = await Promise.all([
        ...[root, ...variants].map(ref => ref.collection("human_responses").listDocuments()),
        db.collection("human_responses").where("study_id", "==", id).select().get().then(result => result.docs.map(doc => doc.ref)),
        db.collection("human_responses").where("studyId", "==", id).select().get().then(result => result.docs.map(doc => doc.ref)),
        db.collection("run_logs").where("studyId", "==", id).select().get().then(result => result.docs.map(doc => doc.ref)),
        db.collection("run_logs").where("study_id", "==", id).select().get().then(result => result.docs.map(doc => doc.ref)),
        db.collection("telemetry_logs").where("study_id", "==", id).select().get().then(result => result.docs.map(doc => doc.ref)),
      ]);
      const byPath = new Map<string, DocumentReference>();
      for (const ref of [...related.flat(), ...variants]) byPath.set(ref.path, ref);
      const docs = [...byPath.values()];
      // Delete descendants first. Retaining the root on failure makes cleanup retryable.
      for (let index = 0; index < docs.length; index += 400) {
        const batch = db.batch();
        for (const ref of docs.slice(index, index + 400)) batch.delete(ref);
        await batch.commit();
      }
      await db.runTransaction(async tx => {
        const data = requireStudyOwner((await tx.get(root)).data() as StudyDocument | undefined, uid);
        if (data.deleteLease?.token !== token) throw new StudyError("Deletion was interrupted. Retry from the Library.", 409);
        tx.delete(root);
      });
    });
  } catch (error) {
    await fire(() => db.runTransaction(async tx => {
      const data = (await tx.get(root)).data() as StudyDocument | undefined;
      if (data?.deleteLease?.token === token) tx.update(root, { deleteLease: null });
    })).catch(() => undefined);
    throw error;
  }
  return { ok: true, deletedId: id };
}

function combinedDesignStatus(variants: Pick<StudyVariant, "status" | "report">[], compared: boolean): SavedStudy["status"] {
  if (variants.some(variant => variant.status === "running")) return "running";
  if (variants.some(variant => variant.status === "pending")) return "pending";
  if (variants.every(variant => variant.status === "completed") && compared) return "completed";
  return variants.some(variant => variant.report?.completed_count ||
    variant.report?.persona_results?.some(persona => persona.status === "completed")) ? "partial" : "failed";
}

async function readDesigns(id: string, data: StudyDocument): Promise<StudyVariant[]> {
  const ids = (["A", "B", "C"] as const).filter(key => key === "A" || data.variantLabels?.[key]);
  return Promise.all(ids.map(async variant => {
    const snapshot = variant === "A" ? null : await designRef(id, variant).get();
    const saved = variant === "A" ? data : snapshot?.data() as StudyDocument | undefined;
    if (!saved) throw new StudyError("Design " + variant + " is unavailable.", 404);
    requireStudyOwner(saved, data.owner_uid);
    const view = present(id, saved);
    const { report } = view;
    return {
      id: variant, label: data.variantLabels?.[variant] ?? "Design " + variant, image_data_url: view.imageDataUrl,
      status: view.status, report, stage: view.stage, error: view.error, evaluatedCount: view.evaluatedCount,
      ...(report ? { extraction: report.extraction, persona_evaluations: report.persona_results, synthesis: report.comparison } : {}),
      ...(view.humanRatings ? { humanRatings: view.humanRatings, humanComparisonCurrent: view.humanComparisonCurrent } : {}),
      ...(view.humanComparison ? { human_comparison: view.humanComparison } : {}),
    };
  }));
}

const designVersions = (variants: StudyVariant[]) => variants.map(variant => variant.report?.generated_at ?? "").join("|");

export async function runN8nEvaluation(id: string, uid: string, url: string,
  options: { retry?: boolean; compare?: boolean; requestedVariant?: VariantId } = {}) {
  const db = firestore();
  const root = designRef(id);
  const token = randomUUID();
  const snapshot = await fire(() => db.runTransaction(async tx => {
    const data = requireActiveStudy((await tx.get(root)).data() as StudyDocument | undefined, uid);
    const ids = (["A", "B", "C"] as const).filter(key => key === "A" || data.variantLabels?.[key]);
    const refs = ids.map(key => designRef(id, key));
    const children = refs.length > 1 ? await tx.getAll(...refs.slice(1)) : [];
    const docs = [data, ...children.map(doc => requireActiveStudy(doc.data() as StudyDocument | undefined, uid))];
    const views = docs.map(doc => present(id, doc));
    if (options.requestedVariant && !ids.includes(options.requestedVariant)) throw new StudyError("Design not found.", 404);
    if (views.some(view => view.status === "running")) throw new StudyError("A run is already in progress for this study.", 409);
    if (options.compare && ids.length < 2) throw new StudyError("Upload at least two designs to compare them.", 409);
    const version = views.map(v => v.report?.generated_at ?? "").join("|");
    const compared = !!data.multi_design_comparison && data.comparisonVersions === version;
    const retryable = views.some(view => view.status === "partial" || view.status === "failed" || view.report?.comparison_error);
    const pending = views.some(view => view.status === "pending");
    if (options.compare && views.some(view => view.status !== "completed")) {
      throw new StudyError("Finish all five independent evaluations for every design before voting.", 409);
    }
    if (options.requestedVariant && !options.retry && !options.compare &&
        views[ids.indexOf(options.requestedVariant)].status !== "pending") return null;
    if (!pending && (compared || (!options.retry && !options.compare) ||
      (!retryable && (ids.length < 2 || views.some(view => view.status !== "completed"))))) return null;
    const variants = docs.map((doc, i) => {
      const extraction = doc.extraction ?? doc.report?.extraction;
      const previous = [...(doc.report?.persona_results ?? []), ...(doc.checkpoints ?? [])];
      const locked = [...new Map(previous.filter(r => r.status === "completed").map(r => [r.persona_id, r])).values()];
      return { id: ids[i], label: data.variantLabels?.[ids[i]] ?? "Design " + ids[i], image_data_url: doc.imageDataUrl,
        extraction, locked, questions: doc.human_mcq_questions, view: views[i] };
    });
    refs.forEach((ref, i) => tx.update(ref, {
      status: "running", stage: variants[i].extraction ? "personas" : "extraction", error: null,
      lease: { token, expiresAt: Date.now() + leaseMs }, evaluatedCount: variants[i].locked.length,
    }));
    return { data, refs, variants };
  }));
  if (!snapshot) return getStudy(id, uid);
  const { data, refs, variants } = snapshot;
  const operation = options.retry ? "retry_run" : "study_run";
  const stage = options.compare ? "variant-vote" : "extraction";
  const runLog = (tx: Transaction, variant_id: VariantId, stage: string, message: string, persona_id?: string) => {
    tx.create(db.collection("run_logs").doc(), {
      studyId: id, variant_id, runId: token, stage, message: publicDiagnostic(message),
      model: n8nModel, createdAt: new Date().toISOString(), ...(persona_id ? { persona_id } : {}),
    });
  };
  const verifyRun = async (tx: Transaction) => {
    const documents = await tx.getAll(...refs);
    return documents.map(doc => {
      const current = requireActiveStudy(doc.data() as StudyDocument | undefined, uid);
      if (current.lease?.token !== token) throw new StudyError("This run no longer owns the study.", 409);
      return current;
    });
  };
  await recordOperation({ id, title: data.title, ...(variants.length === 1 ? { variant: "A" as const } : {}) },
    operation, stage, async () => {
      try {
        const upstream = await callNn8nWebhook<unknown>(url, {
          study_id: id, product_category: data.productCategory, intended_message: data.intendedMessage,
          target_shopper: data.target_shopper, personas: data.personas,
          variants: variants.map(({ id, label, image_data_url, extraction, locked, questions }) => ({
            id, label, image_data_url, extraction, persona_evaluations: locked, human_mcq_questions: questions,
          })),
        }, 270_000);
        const result = parseN8nEvaluation(upstream, id, data.personas, variants);
        await fire(() => db.runTransaction(async tx => {
          const current = await verifyRun(tx);
          result.variants.forEach((variant, i) => {
            const { report } = variant;
            const error = variant.error || (i === 0 && !result.comparison ? result.error : null);
            tx.update(refs[i], {
              status: variant.status, stage: null, lease: null, error, report, extraction: null, checkpoints: [],
              evaluatedCount: report?.persona_results.length ?? 0, runModel: report?.model_used ?? n8nModel,
              ...(!current[i].human_mcq_questions?.length && variant.questions.length ? { human_mcq_questions: variant.questions } : {}),
              ...(i === 0 && result.comparison ? {
                multi_design_comparison: result.comparison,
                comparisonVersions: result.variants.map(v => v.report?.generated_at ?? "").join("|"),
              } : {}),
            });
            if (!report && error) runLog(tx, variant.id, "extraction", error);
            if (report?.comparison_error) runLog(tx, variant.id, "synthesis", report.comparison_error);
            for (const persona of report?.persona_results ?? []) {
              if (persona.status === "failed") runLog(tx, variant.id, "persona", persona.error_message ?? "Persona evaluation failed.", persona.persona_id);
            }
          });
          if (result.error && variants.length > 1 && result.variants.every(v => v.status === "completed")) {
            runLog(tx, "A", "variant-vote", result.error);
          }
        }));
        return result;
      } catch (error) {
        await fire(() => db.runTransaction(async tx => {
          await verifyRun(tx);
          const message = error instanceof Error ? error.message : "The n8n evaluation failed.";
          variants.forEach(({ view }, i) => {
            tx.update(refs[i], {
              status: view.status === "pending" ? "failed" : view.status, stage: null, lease: null,
              evaluatedCount: view.evaluatedCount, error: view.status === "completed" && i !== 0 ? view.error : message,
            });
          });
          runLog(tx, "A", stage, message);
        })).catch(() => undefined);
        throw error;
      }
    }, n8nModel, result => ({
      status: combinedDesignStatus(result.variants, variants.length === 1 || !!result.comparison) as TelemetryEntry["status"],
      error_summary: result.error ?? result.variants.find(v => v.error)?.error ?? undefined,
      stage: variants.length > 1 && result.variants.every(v => v.status === "completed") ? "variant-vote" : undefined,
    }), true);
  return getStudy(id, uid);
}

export async function compareSavedDesigns(id: string, uid: string) {
  const db = firestore();
  const ref = designRef(id);
  const snapshot = await fire(() => ref.get());
  if (!snapshot.exists) throw new StudyError("Study not found.", 404);
  const data = requireActiveStudy(snapshot.data() as StudyDocument, uid);
  if (!data.variantLabels?.B) throw new StudyError("Upload at least two designs to compare them.", 409);
  const variants = await fire(() => readDesigns(id, data));
  const version = designVersions(variants);
  if (data.comparisonVersions === version && data.multi_design_comparison) return getStudy(id, uid);
  if (variants.some(variant => variant.status !== "completed" || !variant.extraction ||
      data.personas.some(persona => !variant.persona_evaluations?.some(
        result => result.persona_id === persona.id && result.status === "completed",
      )))) throw new StudyError("Finish all five independent evaluations for every design before voting.", 409);
  await recordOperation({ id, title: data.title }, "study_run", "variant-vote", async observe => {
    const comparison = await evaluateMultiDesignComparison({
      variants, images: variants.map(variant => ({ id: variant.id, image: parseStudyImage(variant.image_data_url) })),
      personas: data.personas, intendedMessage: data.intendedMessage, target_shopper: data.target_shopper, onAttempt: observe,
    });
    await fire(() => db.runTransaction(async tx => {
      const current = await tx.getAll(...variants.map(variant => designRef(id, variant.id)));
      for (const doc of current) requireActiveStudy(doc.data() as StudyDocument | undefined, uid);
      if (current.map(doc => doc.data()?.report?.generated_at ?? "").join("|") !== version ||
          current.some(doc => doc.data()?.status !== "completed")) {
        throw new StudyError("A design changed during voting. Refresh Findings and try again.", 409);
      }
      if (current[0].data()?.comparisonVersions !== version) {
        tx.update(ref, { multi_design_comparison: comparison, comparisonVersions: version });
      }
    }));
  });
  return getStudy(id, uid);
}

export async function getPublicStudy(id: string, variant: VariantId = "A"): Promise<PublicStudy> {
  return fire(async () => {
    const db = firestore();
    const refs = variant === "A" ? [designRef(id)] : [designRef(id, variant), designRef(id)];
    const [doc, root] = await db.getAll(...refs, {
      fieldMask: ["title", "productCategory", "imageDataUrl", "deleting", "human_mcq_questions",
        variant === "A" ? "variantLabels.A" : "variantLabel"],
    });
    if (root) requireActiveStudy(root.data() as StudyDocument | undefined);
    const data = requireActiveStudy(doc.data() as StudyDocument | undefined);
    return { variant_id: variant, variant_label: data.variantLabels?.A ?? data.variantLabel ?? "Design " + variant,
      study_name: data.title, product_category: data.productCategory, image_data_url: data.imageDataUrl,
      ...(data.human_mcq_questions?.length ? { human_mcq_questions: data.human_mcq_questions } : {}) };
  });
}

export async function runHumanFollowup(id: string, input: HumanRatingsInput, variant: VariantId = "A") {
  const study = await getPublicStudy(id, variant);
  return recordOperation({ id, title: study.study_name, variant }, "human_followup", "human-followup",
    observe => generateHumanFollowup(input, observe));
}

export async function saveHumanResponse(response: HumanResponse) {
  const db = firestore();
  const study = designRef(response.study_id, response.variant_id);
  const entry = study.collection("human_responses").doc(response.id);
  await fire(() => db.runTransaction(async (tx) => {
    await requireActiveRoot(tx, response.study_id, response.variant_id ?? "A");
    const [parent, existing] = await tx.getAll(study, entry);
    const saved = requireActiveStudy(parent.data() as StudyDocument | undefined);
    if (existing.exists) return; // A retry after a lost response must not inflate the totals.
    if (response.mcq_answers && (response.mcq_answers.length !== (saved.human_mcq_questions?.length ?? 0) ||
      response.mcq_answers.some((answer, index) => answer !== null && !saved.human_mcq_questions?.[index]?.options.includes(answer)))) {
      throw new StudyError("One or more answers do not match this design's test questions. Reload the test and try again.", 400);
    }
    const totals = saved.humanTotals ?? emptyHumanTotals;
    const count = totals.count + 1;
    tx.create(entry, { ...response, variant_id: response.variant_id ?? "A", sequence: count });
    tx.update(study, { humanTotals: {
      count, clarity: totals.clarity + response.clarity_score, appeal: totals.appeal + response.appeal_score,
      credibility: totals.credibility + response.credibility_score,
    } });
  }));
}

export async function refreshHumanComparison(id: string, variant: VariantId = "A", uid?: string) {
  const db = firestore();
  const ref = designRef(id, variant);
  const snapshot = await fire(async () => {
    if (variant !== "A" && uid !== undefined) {
      requireActiveStudy((await designRef(id).get()).data() as StudyDocument | undefined, uid);
    }
    return ref.get();
  });
  if (!snapshot.exists) throw new StudyError("Study not found.", 404);
  const study = requireActiveStudy(snapshot.data() as StudyDocument, uid);
  if (!study.humanTotals?.count || comparisonIsCurrent(study)) return present(id, study);
  const ratings = humanRatings(study.humanTotals);
  const reportAt = study.report?.generated_at ?? null;
  const { humanCompareUrl } = getN8nEnv();
  const query = ref.collection("human_responses").where("sequence", "<=", ratings.participant_count).orderBy("sequence", "desc");
  const entries = await fire(() => (humanCompareUrl ? query : query.limit(100)).get());
  const simulated = study.report?.persona_results.filter(result => result.status === "completed") ?? [];
  return recordOperation({ id, title: study.title, variant }, "human_comparison", "human-comparison", async observe => {
    const responses = entries.docs.map(doc => doc.data() as HumanResponse);
    const summary = humanCompareUrl
      ? parseN8nComparison(await callNn8nWebhook<unknown>(humanCompareUrl, {
        study_id: id, variant_id: variant, product_category: study.productCategory,
        ai_persona_evaluations: simulated, human_mcq_questions: study.human_mcq_questions ?? [],
        human_responses: responses.map(({ first_impression, score_reason, followup_answer, clarity_score, appeal_score, credibility_score, mcq_answers }, i) => ({
          clarity_score, appeal_score, credibility_score, mcq_answers,
          ...(i < 100 ? { first_impression, score_reason, followup_answer } : {}),
        })),
      }, 50_000), ratings)
      : await synthesizeHumanComparison(ratings, responses, simulated, observe);

    return fire(() => db.runTransaction(async (tx) => {
      await requireActiveRoot(tx, id, variant, uid);
      const current = requireActiveStudy((await tx.get(ref)).data() as StudyDocument | undefined, uid);
      if (current.humanTotals?.count !== ratings.participant_count ||
          (current.report?.generated_at ?? null) !== reportAt || comparisonIsCurrent(current)) {
        return present(id, current);
      }
      tx.update(ref, { humanComparison: summary, humanComparisonReportAt: reportAt });
      return present(id, { ...current, humanComparison: summary, humanComparisonReportAt: reportAt });
    }));
  }, humanCompareUrl ? n8nModel : undefined, undefined, !!humanCompareUrl);
}

const focusGroupMaxBytes = 40 * 1024;

function focusPanel(study: StudyDocument | undefined, uid: string) {
  study = requireActiveStudy(study, uid);
  const report = study.report;
  const completed = report?.persona_results.filter(result => result.status === "completed") ?? [];
  if (!report || !completed.length) throw new StudyError("Complete at least one shopper evaluation before starting a focus group.", 409);
  if (study.status === "running" && study.lease && study.lease.expiresAt > Date.now()) {
    throw new StudyError("Wait for the study run to finish before opening the focus group.", 409);
  }
  return { study, report, completed };
}

export async function focusGroupSuggestions(id: string, uid: string) {
  const db = firestore();
  const ref = db.collection("studies").doc(id);
  const { study, report, completed } = focusPanel((await fire(() => ref.get())).data() as StudyDocument | undefined, uid);
  if (study.focusSuggestionsReportAt === report.generated_at && study.suggested_followup_questions) {
    return study.suggested_followup_questions;
  }
  return recordOperation({ id, title: study.title }, "focus_group", "focus-questions", async observe => {
    const questions = await generateFocusGroupQuestions(completed, blindFounderText(study.intendedMessage), observe);
    return fire(() => db.runTransaction(async (tx) => {
      const current = focusPanel((await tx.get(ref)).data() as StudyDocument | undefined, uid);
      if (current.report.generated_at !== report.generated_at) {
        throw new StudyError("The simulated panel changed. Reload the suggestions and try again.", 409);
      }
      if (current.study.focusSuggestionsReportAt === report.generated_at && current.study.suggested_followup_questions) {
        return current.study.suggested_followup_questions;
      }
      tx.update(ref, { suggested_followup_questions: questions, focusSuggestionsReportAt: report.generated_at });
      return questions;
    }));
  });
}

export async function askFocusGroup(id: string, question: string, target: string, uid: string) {
  const db = firestore();
  const ref = db.collection("studies").doc(id);
  const { study, report, completed } = focusPanel((await fire(() => ref.get())).data() as StudyDocument | undefined, uid);
  const designs = study.variantLabels?.B ? await fire(() => readDesigns(id, study)) : undefined;
  const votes = designs && study.comparisonVersions === designVersions(designs) ? study.multi_design_comparison?.persona_votes : undefined;
  if (designs && !votes) throw new StudyError("Finish the design vote before starting a multi-design focus group.", 409);
  const turns = study.focus_group_turns ?? [];
  const selected = target === "all" ? completed : completed.filter(result => result.persona_id === target);
  if (!selected.length) throw new StudyError("Select a shopper with a completed evaluation.", 400);
  if (Buffer.byteLength(JSON.stringify(turns)) >= focusGroupMaxBytes) {
    throw new StudyError("This study's saved focus group has reached its storage limit.", 409);
  }
  const shoppers = selected.map(evaluation => {
    const profile = study.personas.find(persona => persona.id === evaluation.persona_id);
    if (!profile) throw new StudyError("The saved shopper profile is missing.", 409);
    return { profile, evaluation };
  });
  const { focusGroupUrl } = getN8nEnv();
  return recordOperation({ id, title: study.title }, "focus_group", "focus-group", async observe => {
    const blindText = blindFounderText(study.intendedMessage);
    const turn: FocusGroupTurn = {
      id: randomUUID(), created_at: new Date().toISOString(), question, target, replies: [],
      target_label: target === "all" ? `All ${selected.length} ${selected.length === 1 ? "Shopper" : "Shoppers"}` : selected[0].persona_name,
    };
    if (focusGroupUrl) {
      const blindContext = (value: unknown) => JSON.parse(JSON.stringify(value, (key, item) =>
        typeof item === "string" && !["id", "persona_id", "status", "winning_variant_id", "image_data_url"].includes(key)
          ? blindText(item) : item));
      const variants = designs ?? [{ id: "A", label: study.variantLabels?.A ?? "Design A",
        image_data_url: study.imageDataUrl, extraction: report.extraction, persona_evaluations: report.persona_results }];
      const blindQuestion = blindText(question);
      const upstream = await callNn8nWebhook<unknown>(focusGroupUrl, {
        study_id: id, question: blindQuestion, target_persona_id: target, product_category: blindText(study.productCategory),
        variants: variants.map(({ id, label, image_data_url, extraction }) => ({ id, label: blindText(label), image_data_url, extraction: blindContext(extraction ?? null) })),
        personas: blindContext(study.personas),
        prior_evaluations: blindContext(Object.fromEntries(variants.map(v => [v.id, v.persona_evaluations ?? []]))),
        persona_votes: blindContext(votes ?? []),
        conversation_history: blindContext(turns.map(({ question, replies }) => ({ question, replies }))),
      }, 50_000);
      Object.assign(turn, parseN8nFocusTurn(upstream, target, blindQuestion, selected));
    } else {
      turn.replies = await generateFocusGroupReplies({
        image: designs ? designs.map(design => ({ id: design.id, image: parseStudyImage(design.image_data_url) })) : parseStudyImage(study.imageDataUrl),
        extraction: report.extraction, designs, votes,
        shoppers, question, history: turns, target_shopper: study.target_shopper,
        blindText, onAttempt: observe,
      });
    }
    const updated = [...turns, turn];
    if (Buffer.byteLength(JSON.stringify(updated)) > focusGroupMaxBytes) {
      throw new StudyError("This exchange would exceed the study's focus group storage limit.", 409);
    }
    return fire(() => db.runTransaction(async (tx) => {
      const current = focusPanel((await tx.get(ref)).data() as StudyDocument | undefined, uid);
      if (current.report.generated_at !== report.generated_at ||
          (current.study.focus_group_turns?.length ?? 0) !== turns.length) {
        throw new StudyError("The panel or conversation changed. Reload the findings before sending this question again.", 409);
      }
      tx.update(ref, { focus_group_turns: updated });
      return updated;
    }));
  }, focusGroupUrl ? n8nModel : undefined, undefined, !!focusGroupUrl);
}

type Failure = Partial<GeminiDiagnostic> & {
  stage: "extraction" | "persona" | "synthesis";
  message: string;
  persona_id?: string;
};

async function writeRun(id: string, token: string, uid: string, variant: VariantId,
  update: (data: StudyDocument) => Partial<StudyDocument>, failure?: Failure) {
  const db = firestore();
  const ref = designRef(id, variant);
  const log = failure ? db.collection("run_logs").doc() : null;
  return fire(() => db.runTransaction(async (tx) => {
    await requireActiveRoot(tx, id, variant, uid);
    const current = requireActiveStudy((await tx.get(ref)).data() as StudyDocument | undefined, uid);
    if (current?.lease?.token !== token) throw new StudyError("This run no longer owns the study.", 409);
    const patch = update(current);
    tx.update(ref, patch);
    if (failure && log) tx.create(log, { ...failure, studyId: id, variant_id: variant, runId: token, createdAt: new Date().toISOString() });
    return present(id, { ...current, ...patch });
  }));
}

function updateStudyReport(id: string, token: string, uid: string, variant: VariantId, report: FullStudyReport) {
  const status = report.completed_count === 5 ? "completed" : report.completed_count ? "partial" : "failed";
  return writeRun(id, token, uid, variant, () => ({
    report, status, stage: null, error: null, lease: null, extraction: null, checkpoints: [],
    evaluatedCount: report.persona_results.length,
  }), report.comparison_error ? {
    stage: "synthesis", message: report.comparison_error, ...report.comparison_diagnostic,
  } : undefined);
}

export async function runSavedStudy(id: string, retry: boolean, uid: string, variant: VariantId = "A") {
  const db = firestore();
  const ref = designRef(id, variant);
  const token = randomUUID();
  const study = await fire(() => db.runTransaction(async (tx) => {
    await requireActiveRoot(tx, id, variant, uid);
    const data = requireActiveStudy((await tx.get(ref)).data() as StudyDocument | undefined, uid);
    const view = present(id, data);
    if (view.status === "running") throw new StudyError("A run is already in progress for this study.", 409);
    const recoverable = view.status === "partial" || view.status === "failed" || !!data.report?.comparison_error;
    if (retry ? !recoverable : view.status !== "pending") {
      throw new StudyError(retry ? "This study has no failed steps to retry." : "This study already ran. Open its findings or retry a failed step.", 409);
    }
    const extraction = data.extraction ?? data.report?.extraction;
    const model = requireModelConfig(extraction ? data.runModel ?? data.report?.model_used : undefined).model;
    const previous = [...(data.report?.persona_results ?? []), ...(data.checkpoints ?? [])];
    const completed = new Set(previous.filter((result) => result.status === "completed").map((result) => result.persona_id));
    tx.update(ref, {
      status: "running", stage: extraction ? "personas" : "extraction", error: null,
      lease: { token, expiresAt: Date.now() + leaseMs }, evaluatedCount: completed.size, runModel: model,
    });
    return { data, extraction, previous, completed, model };
  }));

  await recordOperation({ id, title: study.data.title, variant }, retry ? "retry_run" : "study_run", "extraction", async observe => {
    try {
      const report = await runStudyPipeline({
        ...parseStudyImage(study.data.imageDataUrl),
        productCategory: study.data.productCategory, intendedMessage: study.data.intendedMessage,
        personas: study.data.personas, target_shopper: study.data.target_shopper,
      }, {
        model: study.model,
        extraction: study.extraction,
        previousResults: study.previous,
        onAttempt: observe,
        onExtracted: async (extraction) => {
          await writeRun(id, token, uid, variant, () => ({ extraction, stage: "personas" }));
        },
        onPersona: async (result) => {
          study.completed.add(result.persona_id);
          await writeRun(id, token, uid, variant, (current) => ({
            checkpoints: [...(current.checkpoints ?? []).filter((item) => item.persona_id !== result.persona_id), result],
            evaluatedCount: study.completed.size,
          }), result.status === "failed" ? {
            stage: "persona", persona_id: result.persona_id, message: result.error_message ?? "Persona evaluation failed.",
            ...result.error_diagnostic,
          } : undefined);
        },
        onSynthesis: async () => {
          await writeRun(id, token, uid, variant, () => ({ stage: "synthesis" }));
        },
      });
      return await updateStudyReport(id, token, uid, variant, report);
    } catch (error) {
      if (!(error instanceof GeminiStageError) || error.stage !== "extraction") throw error;
      return writeRun(id, token, uid, variant, () => ({
        status: "failed", stage: null, error: error.message, lease: null,
      }), { stage: error.stage, message: error.message, ...error.diagnostic });
    }
  }, study.model, result => {
    const failures = result.report?.persona_results.filter(persona => persona.status === "failed") ?? [];
    const comparisonError = result.report?.comparison_error;
    const status = result.status === "failed" ? "failed" : result.status === "partial" || comparisonError ? "partial" : "completed";
    const stage = result.error ? "extraction" : comparisonError ? "synthesis" : failures.length ? "persona" : undefined;
    const error_summary = result.error || comparisonError || failures[0]?.error_message;
    return { status, stage, error_summary };
  });
  return getStudy(id, uid);
}
