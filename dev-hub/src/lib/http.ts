import { z } from "zod";
import { AppError } from "./workflow";

export async function readMutation(request: Request, maxBytes = 96_000): Promise<unknown> {
  const host = request.headers.get("host"); const origin = request.headers.get("origin");
  if (!host || !origin) throw new AppError("A same-origin local request is required", 403);
  let hostname: string; let originHost: string;
  try { hostname = new URL(`http://${host}`).hostname; originHost = new URL(origin).host; }
  catch { throw new AppError("Invalid request origin", 403); }
  if (!["127.0.0.1", "localhost", "[::1]"].includes(hostname) || originHost !== host) throw new AppError("This alpha accepts local same-origin changes only", 403);
  if (!request.headers.get("content-type")?.includes("application/json")) throw new AppError("Use a JSON request", 415);
  const reader = request.body?.getReader(); if (!reader) throw new AppError("Missing request body");
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.byteLength;
    if (size > maxBytes) { await reader.cancel(); throw new AppError(`Request exceeds the ${maxBytes / 1000} KB limit`, 413); }
    chunks.push(value);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new AppError("The request contains invalid JSON"); }
}
export function errorResponse(error: unknown) {
  if (error instanceof z.ZodError) return Response.json({ error: error.issues.map((issue) => `${issue.path.join(".") || "Input"}: ${issue.message}`).slice(0, 4).join(". ") }, { status: 400 });
  if (error instanceof AppError) return Response.json({ error: error.message }, { status: error.status });
  console.error("Dev Hub operation failed:", error instanceof Error ? error.name : "Unknown error");
  return Response.json({ error: "The operation could not be completed. Your existing data is unchanged." }, { status: 500 });
}
