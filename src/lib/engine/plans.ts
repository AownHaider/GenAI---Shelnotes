// Plans and their limits. Kept apart from api.ts (which is server-only) so that engine code and
// scripts can read the limits too. Prices are in Pakistani rupees per month; the upgrade is in test
// mode: it changes the plan in the database and takes no payment.
export const PLANS = {
  free: { label: "Free", price_pkr: 0, studies_per_30d: 5, max_per_design: 50, max_designs: 3, asks_per_study: 10, human_responses: 30, redesigns_per_study: 2, redesigns_per_30d: 4 },
  pro: { label: "Pro", price_pkr: 4999, studies_per_30d: 50, max_per_design: 200, max_designs: 3, asks_per_study: 50, human_responses: 300, redesigns_per_study: 10, redesigns_per_30d: 60 },
  owner: { label: "Owner", price_pkr: 0, studies_per_30d: 1000, max_per_design: 200, max_designs: 3, asks_per_study: 1000, human_responses: 300, redesigns_per_study: 100, redesigns_per_30d: 1000 },
} as const;
export type PlanId = keyof typeof PLANS;

export interface UserDoc { plan?: PlanId; studies?: string[]; redesigns?: string[]; plan_changed_at?: string } // redesigns: ISO times of suggested redesigns // studies: ISO times of study creations

export function isOwnerEmail(email: string | null | undefined) {
  const owners = (process.env.SHELFNOTES_OWNER_EMAILS ?? "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  return !!email && owners.includes(email.toLowerCase());
}

export function planId(doc: UserDoc | null, email: string | null | undefined): PlanId {
  return isOwnerEmail(email) ? "owner" : doc?.plan === "pro" ? "pro" : "free";
}

/** The refusal shown when a limit is reached: says the limit and that Pro lifts it. */
export function limitMessage(plan: PlanId, what: string) {
  const p = PLANS[plan];
  return plan === "free"
    ? `The Free plan allows ${what}. Upgrade to Pro on the Pricing page to raise this limit.`
    : `Your ${p.label} plan allows ${what}.`;
}
