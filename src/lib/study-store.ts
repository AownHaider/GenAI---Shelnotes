import "server-only";
import { randomUUID } from "node:crypto";
import { getFirebaseAdmin } from "@/lib/firebase-admin";
import { GeminiStageError, PipelineError, requireGeminiConfig, runStudyPipeline } from "@/lib/ai-pipeline";
import type { FullStudyReport, GeminiDiagnostic, ImageExtraction, PersonaEvaluationResult, SavedStudy, StudyBrief } from "@/types/study";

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
};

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

function present(id: string, data: StudyDocument): SavedStudy {
  const { lease, extraction, checkpoints, runModel, ...study } = data;
  if (study.status === "running" && (!lease || lease.expiresAt <= Date.now())) {
    return {
      ...study, id, status: "failed", stage: null,
      error: "This run was interrupted. Retry to resume from its saved progress.",
    };
  }
  return { ...study, id };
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

export async function createStudy(brief: StudyBrief, id: string) {
  parseStudyImage(brief.imageDataUrl);
  const db = firestore();
  const ref = db.collection("studies").doc(id);
  const data: StudyDocument = {
    ...brief, createdAt: new Date().toISOString(), status: "pending", stage: null,
    evaluatedCount: 0, report: null, error: null,
  };
  return fire(() => db.runTransaction(async (tx) => {
    const existing = await tx.get(ref);
    if (existing.exists) {
      const saved = existing.data() as StudyDocument;
      if (saved.title !== brief.title || saved.productCategory !== brief.productCategory ||
          saved.intendedMessage !== brief.intendedMessage || saved.imageDataUrl !== brief.imageDataUrl ||
          saved.personas.some((persona, i) => Object.entries(persona).some(
            ([key, value]) => brief.personas[i][key as keyof typeof persona] !== value,
          ))) {
        throw new StudyError("This study ID is already in use. Start a new study for the changed brief.", 409);
      }
      return present(ref.id, saved);
    }
    tx.create(ref, data);
    return present(ref.id, data);
  }));
}

export async function listStudies() {
  return fire(async () => {
    const snapshot = await firestore().collection("studies").orderBy("createdAt", "desc").get();
    return snapshot.docs.map((doc) => present(doc.id, doc.data() as StudyDocument));
  });
}

export async function getStudy(id: string) {
  return fire(async () => {
    const doc = await firestore().collection("studies").doc(id).get();
    if (!doc.exists) throw new StudyError("Study not found.", 404);
    return present(doc.id, doc.data() as StudyDocument);
  });
}

type Failure = Partial<GeminiDiagnostic> & {
  stage: "extraction" | "persona" | "synthesis";
  message: string;
  persona_id?: string;
};

async function writeRun(id: string, token: string, update: (data: StudyDocument) => Partial<StudyDocument>, failure?: Failure) {
  const db = firestore();
  const ref = db.collection("studies").doc(id);
  const log = failure ? db.collection("run_logs").doc() : null;
  return fire(() => db.runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data() as StudyDocument | undefined;
    if (current?.lease?.token !== token) throw new StudyError("This run no longer owns the study.", 409);
    const patch = update(current);
    tx.update(ref, patch);
    if (failure && log) tx.create(log, { ...failure, studyId: id, runId: token, createdAt: new Date().toISOString() });
    return present(id, { ...current, ...patch });
  }));
}

export function updateStudyReport(id: string, token: string, report: FullStudyReport) {
  const status = report.completed_count === 5 ? "completed" : report.completed_count ? "partial" : "failed";
  return writeRun(id, token, () => ({
    report, status, stage: null, error: null, lease: null, extraction: null, checkpoints: [],
    evaluatedCount: report.persona_results.length,
  }), report.comparison_error ? {
    stage: "synthesis", message: report.comparison_error, ...report.comparison_diagnostic,
  } : undefined);
}

export async function runSavedStudy(id: string, retry: boolean) {
  const db = firestore();
  const ref = db.collection("studies").doc(id);
  const token = randomUUID();
  const study = await fire(() => db.runTransaction(async (tx) => {
    const data = (await tx.get(ref)).data() as StudyDocument | undefined;
    if (!data) throw new StudyError("Study not found.", 404);
    const view = present(id, data);
    if (view.status === "running") throw new StudyError("A run is already in progress for this study.", 409);
    const recoverable = view.status === "partial" || view.status === "failed" || !!data.report?.comparison_error;
    if (retry ? !recoverable : view.status !== "pending") {
      throw new StudyError(retry ? "This study has no failed steps to retry." : "This study already ran. Open its findings or retry a failed step.", 409);
    }
    const configured = requireGeminiConfig();
    const extraction = data.extraction ?? data.report?.extraction;
    const model = extraction ? data.runModel ?? data.report?.model_used ?? configured.model : configured.model;
    const previous = [...(data.report?.persona_results ?? []), ...(data.checkpoints ?? [])];
    const completed = new Set(previous.filter((result) => result.status === "completed").map((result) => result.persona_id));
    tx.update(ref, {
      status: "running", stage: extraction ? "personas" : "extraction", error: null,
      lease: { token, expiresAt: Date.now() + leaseMs }, evaluatedCount: completed.size, runModel: model,
    });
    return { data, extraction, previous, completed, model };
  }));

  try {
    const report = await runStudyPipeline({
      ...parseStudyImage(study.data.imageDataUrl),
      productCategory: study.data.productCategory, intendedMessage: study.data.intendedMessage,
      personas: study.data.personas,
    }, {
      model: study.model,
      extraction: study.extraction,
      previousResults: study.previous,
      onExtracted: async (extraction) => {
        await writeRun(id, token, () => ({ extraction, stage: "personas" }));
      },
      onPersona: async (result) => {
        study.completed.add(result.persona_id);
        await writeRun(id, token, (current) => ({
          checkpoints: [...(current.checkpoints ?? []).filter((item) => item.persona_id !== result.persona_id), result],
          evaluatedCount: study.completed.size,
        }), result.status === "failed" ? {
          stage: "persona", persona_id: result.persona_id, message: result.error_message ?? "Persona evaluation failed.",
          ...result.error_diagnostic,
        } : undefined);
      },
      onSynthesis: async () => {
        await writeRun(id, token, () => ({ stage: "synthesis" }));
      },
    });
    return await updateStudyReport(id, token, report);
  } catch (error) {
    if (!(error instanceof GeminiStageError) || error.stage !== "extraction") throw error;
    return writeRun(id, token, () => ({
      status: "failed", stage: null, error: error.message, lease: null,
    }), { stage: error.stage, message: error.message, ...error.diagnostic });
  }
}
