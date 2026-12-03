import { getStore } from "@/lib/store";
export const runtime = "nodejs";
export async function GET() {
  return Response.json(getStore().exportData(), { headers: { "Content-Disposition": `attachment; filename="dev-hub-workspace-${new Date().toISOString().slice(0, 10)}.json"`, "Cache-Control": "no-store" } });
}
