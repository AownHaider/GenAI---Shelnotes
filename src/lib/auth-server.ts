import "server-only";
import { getAuth } from "firebase-admin/auth";
import { getFirebaseAdmin } from "@/lib/firebase-admin";

export type AuthenticatedUser = { uid: string; email: string | null; name: string | null };

export class AuthError extends Error {
  constructor(message: string, readonly status: 401 | 503) {
    super(message);
  }
}

export async function requireAuthenticatedUser(request: Request): Promise<AuthenticatedUser> {
  const token = /^Bearer ([^\s,]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) throw new AuthError("Sign in to access your studies.", 401);
  const admin = getFirebaseAdmin();
  if (admin.mode !== "configured") throw new AuthError("Firebase Authentication is not configured on the server.", 503);
  try {
    const decoded = await getAuth(admin.app).verifyIdToken(token);
    return { uid: decoded.uid, email: decoded.email ?? null, name: decoded.name ?? null };
  } catch {
    throw new AuthError("Your sign-in has expired or is invalid. Sign in again.", 401);
  }
}
