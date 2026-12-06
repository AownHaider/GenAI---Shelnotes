import "server-only";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getServerEnv } from "@/lib/env";

type FirebaseAdminState =
  | { mode: "configured"; app: App; db: Firestore }
  | { mode: "unavailable"; db: null; reason: "missing-or-invalid-config" | "initialization-failed" };

export function getFirebaseAdmin(): FirebaseAdminState {
  const { firebase } = getServerEnv();
  if (!firebase) return { mode: "unavailable", db: null, reason: "missing-or-invalid-config" };
  try {
    // Named singleton survives Next.js development hot reloads.
    const name = "shelfnotes-admin";
    const app = getApps().find((candidate) => candidate.name === name) ??
      initializeApp({ credential: cert(firebase), projectId: firebase.projectId }, name);
    return { mode: "configured", app, db: getFirestore(app) };
  } catch {
    // Never silently substitute a fake persistent database or expose SDK errors.
    return { mode: "unavailable", db: null, reason: "initialization-failed" };
  }
}
