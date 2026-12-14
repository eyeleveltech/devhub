import { AppError } from "./workflow";

// Fixed-window, in-process limiter. Dev Hub runs as one Node process, so memory is the
// shared state; a restart clears the counters, which is acceptable for abuse protection.
type Window = { count: number; resetAt: number };
const windows = new Map<string, Window>();
const MAX_KEYS = 5_000;

export type Limit = { limit: number; windowMs: number };
export const LIMITS = {
  /** Unauthenticated sign-in starts, shared by everyone. */
  signIn: { limit: 60, windowMs: 60_000 },
  /** AI plan drafts cost money; one viewer at a time. */
  aiPlan: { limit: 6, windowMs: 10 * 60_000 },
  /** GitHub API calls: protects the shared token's hourly quota. */
  github: { limit: 30, windowMs: 60_000 },
  /** Account changes resolve identities against GitHub. */
  accounts: { limit: 20, windowMs: 60_000 },
  /** Whole-workspace restore previews parse up to 10 MB each. */
  restore: { limit: 10, windowMs: 60_000 },
  /** Calendar and leave changes recalculate every draft plan. */
  availability: { limit: 30, windowMs: 60_000 },
  /** Each manual backup copies the whole database. */
  backup: { limit: 5, windowMs: 10 * 60_000 },
  /** Bug reports and updates. */
  bugs: { limit: 60, windowMs: 60_000 },
  /** Project notes and team rules edits. */
  notes: { limit: 30, windowMs: 60_000 },
  /** Booking overdue work again reschedules whole projects. */
  rebook: { limit: 30, windowMs: 60_000 },
  /** Calls from one agent key. */
  agent: { limit: 120, windowMs: 60_000 },
  /** Plans added or revised by one agent key; each one validates and schedules a whole plan. */
  agentPlan: { limit: 10, windowMs: 10 * 60_000 },
  /** Task suggestions made in the browser and the Lead's decisions on them. */
  suggestions: { limit: 30, windowMs: 10 * 60_000 },
  /** Creating and revoking agent keys. */
  agentKeys: { limit: 20, windowMs: 60_000 },
} satisfies Record<string, Limit>;

export function takeToken(key: string, { limit, windowMs }: Limit, now = Date.now()): { allowed: boolean; retryAfter: number } {
  let window = windows.get(key);
  if (!window || window.resetAt <= now) {
    if (!window && windows.size >= MAX_KEYS) {
      for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
      if (windows.size >= MAX_KEYS) windows.delete(windows.keys().next().value!);
    }
    window = { count: 0, resetAt: now + windowMs };
    windows.set(key, window);
  }
  window.count++;
  return { allowed: window.count <= limit, retryAfter: Math.max(1, Math.ceil((window.resetAt - now) / 1000)) };
}

/** Throws a 429 AppError when the caller is over the limit for this bucket. */
export function enforceLimit(bucket: keyof typeof LIMITS, subject: string) {
  const result = takeToken(`${bucket}:${subject}`, LIMITS[bucket]);
  if (!result.allowed) throw new AppError(`Too many requests. Try again in ${result.retryAfter} seconds.`, 429);
}

export function resetRateLimits() { windows.clear(); }
