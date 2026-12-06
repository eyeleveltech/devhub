import { z } from "zod";
import { AppError } from "./workflow";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function parseHostEntry(entry: string): string | null {
  const trimmed = entry.trim().toLowerCase();
  if (!trimmed) return null;
  try {
    const parsed = trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? new URL(trimmed)
      : new URL(`http://${trimmed}`);
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function configuredAllowedHosts(): Set<string> {
  const raw = process.env.DEV_HUB_ALLOWED_HOSTS ?? "";
  const hosts = new Set<string>();
  for (const part of raw.split(",")) {
    const hostname = parseHostEntry(part);
    if (hostname) hosts.add(hostname);
  }
  return hosts;
}

export function allowedHosts(): Set<string> {
  return new Set([...LOCAL_HOSTS, ...configuredAllowedHosts()]);
}

export function isPublicHostingConfigured(): boolean {
  for (const host of configuredAllowedHosts()) {
    if (!LOCAL_HOSTS.has(host)) return true;
  }
  return false;
}

export function parseAllowedHost(hostHeader: string | null): { host: string; hostname: string } | null {
  if (!hostHeader) return null;
  const trimmed = hostHeader.trim();
  if (!trimmed || /[@/?#\\\s]/.test(trimmed)) return null;
  let parsed: URL;
  try {
    parsed = new URL(`http://${trimmed}`);
  } catch {
    return null;
  }
  const hostname = parsed.hostname.toLowerCase();
  if (!allowedHosts().has(hostname)) return null;
  return { host: parsed.host.toLowerCase(), hostname };
}

export async function readMutation(request: Request, maxBytes = 96_000): Promise<unknown> {
  const host = request.headers.get("host"); const origin = request.headers.get("origin");
  if (!host || !origin) throw new AppError("A same-origin local request is required", 403);
  const allowedHost = parseAllowedHost(host);
  if (!allowedHost) throw new AppError("This host is not configured for same-origin changes", 403);
  let originUrl: URL; let expectedHost: string;
  try {
    originUrl = new URL(origin);
    if (originUrl.protocol !== "http:" && originUrl.protocol !== "https:") throw new Error("Unsupported origin protocol");
    expectedHost = new URL(`${originUrl.protocol}//${host.trim()}`).host.toLowerCase();
  } catch {
    throw new AppError("Invalid request origin", 403);
  }
  if (originUrl.host.toLowerCase() !== expectedHost) {
    throw new AppError("This workspace accepts same-origin changes only", 403);
  }
  return readJsonBody(request, maxBytes);
}
/** Reads a JSON body with a size cap. Callers check who is sending it first. */
export async function readJsonBody(request: Request, maxBytes: number): Promise<unknown> {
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
