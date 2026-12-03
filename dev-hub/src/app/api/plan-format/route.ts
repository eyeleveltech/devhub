import { completeCodexKit, codexPlanInstructions, planFormatExample } from "@/lib/plan-format";
import { planFileSchema } from "@/lib/plan-document";
import { readFileSync } from "node:fs";
import path from "node:path";

export const runtime = "nodejs";
export function GET(request: Request) {
  const file = new URL(request.url).searchParams.get("file") || "kit";
  if (file === "validator" || file === "bundle") {
    const name = file === "validator" ? "validate-dev-hub-plan.mjs" : "dev-hub-planning-kit.zip";
    const bytes = readFileSync(path.join(process.cwd(), "public", "downloads", name));
    return new Response(Uint8Array.from(bytes), { headers: { "Content-Type": file === "bundle" ? "application/zip" : "text/javascript; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  }
  const files: Record<string, { name: string; type: string; body: () => string }> = {
    kit: { name: "CODEX-PLAN-FORMAT.md", type: "text/markdown", body: completeCodexKit },
    instructions: { name: "CODEX-PLAN-PROMPT.md", type: "text/markdown", body: () => codexPlanInstructions },
    template: { name: "dev-hub-plan.template.json", type: "application/json", body: () => JSON.stringify(planFormatExample, null, 2) },
    schema: { name: "dev-hub-plan.schema.json", type: "application/json", body: () => JSON.stringify(planFileSchema(), null, 2) },
  };
  if (!Object.hasOwn(files, file)) return Response.json({ error: "Unknown planning format file" }, { status: 404 });
  const selected = files[file];
  return new Response(selected.body(), { headers: { "Content-Type": `${selected.type}; charset=utf-8`, "Content-Disposition": `attachment; filename="${selected.name}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
