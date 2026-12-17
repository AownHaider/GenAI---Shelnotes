// A customer's own activity, week by week, for the usage charts on the Studies page.
// Everything is counted from stored records: studies, their follow-up questions and real shoppers.
import { store } from "./store";
import { COL } from "./service";

interface Row { _id: string; created_at: string; n_planned?: number; n_per_design?: number; config?: { designs?: unknown[] }; status?: string }

const weekStart = (t: string) => { const d = new Date(t); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };

// A draft has not interviewed anyone yet.
const interviewed = (st: Row) => st.status === "draft" ? 0 : st.n_planned ?? (st.n_per_design ?? 0) * (st.config?.designs?.length ?? 1);

export async function myUsage(uid: string, weeks = 12) {
  const db = await store();
  const studies = await db.list<Row>(COL, { field: "owner_uid", value: uid }, 500, ["created_at", "n_planned", "n_per_design", "config.designs", "status"]);
  const [asks, humans] = await Promise.all([
    Promise.all(studies.map(s => db.list<{ created_at: string }>(`${COL}/${s._id}/asks`, undefined, 1000, ["created_at"]))),
    Promise.all(studies.map(s => db.list<{ created_at: string }>(`${COL}/${s._id}/humans`, undefined, 1000, ["created_at"]))),
  ]);
  // the last `weeks` Mondays, oldest first
  const now = weekStart(new Date().toISOString());
  const keys = Array.from({ length: weeks }, (_, i) => { const d = new Date(now); d.setUTCDate(d.getUTCDate() - 7 * (weeks - 1 - i)); return d.toISOString().slice(0, 10); });
  const blank = () => Object.fromEntries(keys.map(k => [k, 0])) as Record<string, number>;
  const s = blank(), c = blank(), q = blank(), h = blank();
  const add = (m: Record<string, number>, t: string, v = 1) => { const k = weekStart(t); if (k in m) m[k] += v; };
  studies.forEach((st, i) => {
    add(s, st.created_at);
    add(c, st.created_at, interviewed(st));
    asks[i].forEach(a => add(q, a.created_at));
    humans[i].forEach(x => add(h, x.created_at));
  });
  const series = (m: Record<string, number>) => keys.map(k => ({ week: k, value: m[k] }));
  return {
    weeks: keys,
    totals: { studies: studies.length, consumers: studies.reduce((t, st) => t + interviewed(st), 0),
      questions: asks.reduce((t, a) => t + a.length, 0), real_shoppers: humans.reduce((t, x) => t + x.length, 0) },
    studies: series(s), consumers: series(c), questions: series(q), real_shoppers: series(h),
  };
}
