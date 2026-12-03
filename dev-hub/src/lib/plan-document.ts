import { z } from "zod";
import { contentSchema, isoDate, platformSchema } from "./model";

export const PLAN_FILE_LIMIT = 500_000;
export const PLAN_REQUEST_LIMIT = 512_000;
const textList = z.array(z.string().trim().min(3).max(600)).max(30);
const targets = z.array(platformSchema).min(1).max(5);

export const importedFeatureSchema = z.strictObject({
  id: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/),
  name: z.string().trim().min(2).max(160),
  module: z.string().trim().min(2).max(120),
  description: z.string().trim().min(5).max(2400),
  priority: z.enum(["must", "should", "later"]),
  scope: z.enum(["included", "later", "excluded"]),
  platformWork: z.array(z.strictObject({ platform: platformSchema, intent: z.enum(["build", "complete", "fix", "verify", "none"]), gaps: textList })).min(1).max(5),
  requirements: textList,
  userFlow: textList,
  acceptanceCriteria: z.array(z.string().trim().min(5).max(300)).min(1).max(8),
  dependencies: z.array(z.string()).max(200),
  evidence: textList,
});
export type ImportedFeature = z.infer<typeof importedFeatureSchema>;

const milestone = contentSchema.shape.milestones.element;
const deliverable = milestone.shape.deliverables.element;
export const importedPlanSchema = contentSchema.extend({
  milestones: z.array(milestone.extend({ deliverables: z.array(deliverable.extend({ featureIds: z.array(z.string()).max(200) })).min(1).max(12) })).min(2).max(20),
});

/** Shared, portable file shape. Graph and coverage validation runs on the server. */
export const planDocumentSchema = z.strictObject({
  format: z.literal("dev-hub.plan"),
  schemaVersion: z.literal(1),
  revisionOf: z.strictObject({ projectId: z.string().uuid(), projectVersion: z.number().int().positive(), planFingerprint: z.string().regex(/^[a-f0-9]{64}$/) }).optional(),
  project: z.strictObject({
    title: z.string().trim().min(3).max(100), brief: z.string().trim().min(30).max(8000),
    workType: z.enum(["new", "improvement"]), platforms: targets,
    mobileCodebase: z.enum(["shared", "separate"]), launchStrategy: z.enum(["together", "staggered"]),
    launchOrder: targets,
    startDate: z.union([isoDate, z.literal("")]), targetDate: z.union([isoDate, z.literal("")]),
    holidays: z.array(isoDate).max(120), repositoryUrl: z.string().trim().max(240),
  }),
  features: z.array(importedFeatureSchema).min(1).max(200),
  risks: textList, questions: textList,
  plan: importedPlanSchema,
});
export type PlanDocument = z.infer<typeof planDocumentSchema>;
export const importRequestSchema = z.strictObject({ document: planDocumentSchema, fileName: z.string().trim().min(1).max(180) });

export function planFileSchema() {
  return z.toJSONSchema(planDocumentSchema, { target: "draft-2020-12", io: "input" });
}
