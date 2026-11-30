import { getFirebaseAdmin } from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  const firebase = getFirebaseAdmin();
  // Liveness/configuration only: this does not verify remote Firestore access.
  return Response.json(
    { status: "ok", firebase: firebase.mode },
    { headers: { "Cache-Control": "no-store" } },
  );
}
