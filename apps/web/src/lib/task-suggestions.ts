import { z } from "zod";
import { skills, type Skill } from "./model";

/**
 * Work someone (or their agent) found that the plan does not cover. Only a Lead turns a suggestion into a task,
 * and it enters the plan through a normal plan revision, so capacity and schedule checks still apply.
 */
export type SuggestionStatus = "pending" | "accepted" | "dismissed";
export type TaskSuggestion = {
  id: string; projectId: string; number: number; key: string;
  title: string; why: string;
  deliverableId: string | null; relatedTaskId: string | null;
  skill: Skill | null; lowHours: number | null; highHours: number | null;
  suggestedBy: string; suggestedByMemberId: string | null; via: string | null;
  status: SuggestionStatus; createdAt: string;
  decidedAt: string | null; decidedBy: string | null; decisionNote: string; taskKey: string | null;
};

export const MAX_PENDING_PER_PROJECT = 50;
export const MAX_PENDING_PER_PERSON = 10;
export const MAX_SUGGESTIONS = 5_000;

const hours = z.number().min(0.5).max(240);
export const suggestionInput = z.strictObject({
  title: z.string().trim().min(3, "Give the task a title of at least 3 characters").max(160),
  why: z.string().trim().min(10, "Say in a sentence why this work is needed").max(1800),
  deliverableId: z.string().max(80).nullable().default(null),
  relatedTaskId: z.string().max(80).nullable().default(null),
  skill: z.enum(skills).nullable().default(null),
  lowHours: hours.nullable().default(null),
  highHours: hours.nullable().default(null),
}).refine((s) => s.lowHours === null || s.highHours === null || s.highHours >= s.lowHours, { message: "The high estimate must be at least the low estimate", path: ["highHours"] });
export type SuggestionInput = z.infer<typeof suggestionInput>;

/** What a Lead confirms when turning a suggestion into a task. */
export const suggestionDecision = z.discriminatedUnion("decision", [
  z.strictObject({
    decision: z.literal("accept"), version: z.number().int().positive(),
    deliverableId: z.string().min(1).max(80),
    title: z.string().trim().min(3).max(160), description: z.string().trim().min(5).max(1800),
    skill: z.enum(skills), lowHours: z.number().min(0.5).max(160), highHours: z.number().min(0.5).max(240),
  }).refine((s) => s.highHours >= s.lowHours, { message: "The high estimate must be at least the low estimate", path: ["highHours"] }),
  z.strictObject({ decision: z.literal("dismiss"), note: z.string().trim().max(500).default("") }),
]);
export type SuggestionDecision = z.infer<typeof suggestionDecision>;
