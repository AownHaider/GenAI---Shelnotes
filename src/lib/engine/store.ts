// Minimal document store: Firestore in production; a JSON-file store for local
// development and tests (SHELFNOTES_DEV_STORE=1, never in production).
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export interface DocStore {
  get<T>(col: string, id: string): Promise<T | null>;
  set(col: string, id: string, data: object): Promise<void>;
  merge(col: string, id: string, data: object): Promise<void>;
  list<T>(col: string, where?: { field: string; value: string }, limit?: number, fields?: string[]): Promise<(T & { _id: string })[]>;
  ids(col: string): Promise<string[]>;
  remove(col: string, id: string): Promise<void>;
  /** Deletes a document and every subcollection under it. */
  removeTree(col: string, id: string): Promise<void>;
}

const devRoot = path.join(process.cwd(), ".data");
const safe = (s: string) => s.replace(/[^a-zA-Z0-9_\-/]/g, "_");

const fileStore: DocStore = {
  async get(col, id) {
    try { return JSON.parse(await readFile(path.join(devRoot, safe(col), safe(id) + ".json"), "utf8")); } catch { return null; }
  },
  async set(col, id, data) {
    const dir = path.join(devRoot, safe(col));
    await mkdir(dir, { recursive: true });
    const tmp = path.join(dir, `.${safe(id)}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`);
    await writeFile(tmp, JSON.stringify(data));
    await rename(tmp, path.join(dir, safe(id) + ".json")); // atomic replace
  },
  async merge(col, id, data) {
    const cur = (await fileStore.get<object>(col, id)) ?? {};
    await fileStore.set(col, id, { ...cur, ...data });
  },
  async list(col, where, limit = 200) {
    const dir = path.join(devRoot, safe(col));
    let files: string[] = [];
    try { files = (await readdir(dir)).filter(f => f.endsWith(".json")); } catch { return []; }
    const out = [];
    for (const f of files) {
      const d = JSON.parse(await readFile(path.join(dir, f), "utf8"));
      if (!where || d[where.field] === where.value) out.push({ ...d, _id: f.replace(/\.json$/, "") });
    }
    return out.slice(0, limit);
  },
  async remove(col, id) { await rm(path.join(devRoot, safe(col), safe(id) + ".json"), { force: true }); },
  async removeTree(col, id) {
    await rm(path.join(devRoot, safe(col), safe(id)), { recursive: true, force: true }); // subcollections first, so a failure can be retried
    await fileStore.remove(col, id);
  },
  async ids(col) {
    try { return (await readdir(path.join(devRoot, safe(col)))).filter(f => f.endsWith(".json")).map(f => f.replace(/\.json$/, "")); } catch { return []; }
  },
};

async function firestoreStore(): Promise<DocStore> {
  const { getFirebaseAdmin } = await import("@/lib/firebase-admin");
  const admin = getFirebaseAdmin();
  if (admin.mode !== "configured") throw new StoreError("Storage is not configured on the server.", 503);
  const db = admin.db;
  const clean = (d: object) => JSON.parse(JSON.stringify(d)); // drop undefined
  return {
    async get(col, id) { const s = await db.collection(col).doc(id).get(); return s.exists ? (s.data() as never) : null; },
    async set(col, id, data) { await db.collection(col).doc(id).set(clean(data)); },
    async merge(col, id, data) { await db.collection(col).doc(id).set(clean(data), { merge: true }); },
    async list(col, where, limit = 200, fields) {
      let q: FirebaseFirestore.Query = db.collection(col);
      if (where) q = q.where(where.field, "==", where.value);
      if (fields?.length) q = q.select(...fields); // only the fields asked for, not whole documents
      const snap = await q.limit(limit).get();
      return snap.docs.map(d => ({ ...(d.data() as object), _id: d.id }) as never);
    },
    async remove(col, id) { await db.collection(col).doc(id).delete(); },
    async removeTree(col, id) { await db.recursiveDelete(db.collection(col).doc(id)); },
    async ids(col) { return (await db.collection(col).listDocuments()).map(d => d.id); },
  };
}

export class StoreError extends Error {
  constructor(message: string, readonly status = 500) { super(message); }
}

export function devMode() {
  return process.env.SHELFNOTES_DEV_STORE === "1" && process.env.NODE_ENV !== "production";
}

let cached: DocStore | null = null;
export async function store(): Promise<DocStore> {
  if (cached) return cached;
  cached = devMode() ? fileStore : await firestoreStore();
  return cached;
}
