import "server-only";
import { createPrivateKey } from "node:crypto";

export function getFirebaseWebConfig() {
  // Read by key so Next.js does not inline these values into a build artifact.
  const read = (key: string) => process.env[key]?.trim() || null;
  const apiKey = read("NEXT_PUBLIC_FIREBASE_API_KEY");
  const authDomain = read("NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN");
  const projectId = read("NEXT_PUBLIC_FIREBASE_PROJECT_ID");
  const appId = read("NEXT_PUBLIC_FIREBASE_APP_ID");
  const adminProject = read("FIREBASE_PROJECT_ID");
  return {
    configured: !!(apiKey && authDomain && projectId && appId && projectId === adminProject),
    apiKey, authDomain, projectId, appId,
  };
}

export function getN8nEnv() {
  return {
    secret: process.env.N8N_WEBHOOK_SECRET?.trim(),
    evaluateUrl: process.env.N8N_EVALUATE_WEBHOOK_URL?.trim() || undefined,
    focusGroupUrl: process.env.N8N_FOCUS_GROUP_WEBHOOK_URL?.trim() || undefined,
    humanCompareUrl: process.env.N8N_HUMAN_COMPARE_WEBHOOK_URL?.trim() || undefined,
  };
}

export type ServerEnv = {
  gemini: { apiKey: string | undefined; model: string; fallbackModel: string };
  openRouter: { apiKey: string | undefined; model: string };
  n8n: ReturnType<typeof getN8nEnv>;
  firebase: { projectId: string; clientEmail: string; privateKey: string } | null;
  issues: string[];
};

// Lazy validation keeps missing credentials from breaking development or builds.
// Issues name fields only; credential values must never enter logs or responses.
export function getServerEnv(): ServerEnv {
  const issues: string[] = [];
  const apiKey = process.env.GEMINI_API_KEY?.trim() || undefined;
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const fallbackModel = process.env.GEMINI_FALLBACK_MODEL?.trim() || "gemini-3.5-flash-lite";
  const openRouter = {
    apiKey: process.env.OPENROUTER_API_KEY?.trim() || undefined,
    model: process.env.OPENROUTER_MODEL?.trim() || "openai/gpt-5-nano",
  };
  const modelId = /^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/;
  if (!apiKey) issues.push("GEMINI_API_KEY is missing");
  if (!modelId.test(model)) issues.push("GEMINI_MODEL has an invalid format");
  if (!modelId.test(fallbackModel)) issues.push("GEMINI_FALLBACK_MODEL has an invalid format");

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || "";
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim() || "";
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || "").replace(/\\n/g, "\n").trim();
  const firebaseIssues: string[] = [];
  if (!projectId) firebaseIssues.push("FIREBASE_PROJECT_ID is missing");
  else if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) {
    firebaseIssues.push("FIREBASE_PROJECT_ID has an invalid format");
  }
  if (!clientEmail) firebaseIssues.push("FIREBASE_CLIENT_EMAIL is missing");
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)) {
    firebaseIssues.push("FIREBASE_CLIENT_EMAIL has an invalid format");
  }
  if (!privateKey) firebaseIssues.push("FIREBASE_PRIVATE_KEY is missing");
  else {
    try {
      if (createPrivateKey(privateKey).asymmetricKeyType !== "rsa") throw new Error();
    } catch {
      firebaseIssues.push("FIREBASE_PRIVATE_KEY must be a valid RSA PEM private key");
    }
  }
  issues.push(...firebaseIssues);
  return {
    gemini: { apiKey, model, fallbackModel },
    openRouter,
    n8n: getN8nEnv(),
    firebase: firebaseIssues.length ? null : { projectId, clientEmail, privateKey },
    issues,
  };
}
