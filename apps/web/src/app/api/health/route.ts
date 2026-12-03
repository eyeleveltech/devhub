import { isPublicHostingConfigured } from "@/lib/http";

export async function GET() {
  return Response.json(
    {
      application: "Dev Hub",
      mode: isPublicHostingConfigured() ? "hosted" : "local",
      testWorkspace: process.env.DEV_HUB_TEST_MODE === "1",
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
