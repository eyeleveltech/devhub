import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { accounts, appOrigin, authConfigured, SESSION_COOKIE } from "@/lib/access";
import { errorResponse } from "@/lib/http";
import { AppError } from "@/lib/workflow";

export const runtime = "nodejs";

/** Reasons shown on /login (see SIGN_IN_ERRORS there). Never echo provider text or query values back to the page. */
type SignInError = "cancelled" | "expired" | "not-granted" | "github" | "busy" | "unavailable";

function reason(error: unknown): SignInError {
  if (error instanceof z.ZodError) return "expired";
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "TypeError")) return "github"; // network failure or timeout
  if (!(error instanceof AppError)) return "unavailable";
  if (error.status === 403) return "not-granted";
  if (error.status === 429) return "busy";
  if (error.status === 502) return "github";
  return "expired";
}

function finish(origin: string, location: string) {
  const response = NextResponse.redirect(origin + location, 303);
  // Exact-match the path the start route used, so the one-use browser binding is removed.
  response.cookies.set("devhub_oauth_browser", "", { httpOnly: true, secure: origin.startsWith("https:"), sameSite: "lax", path: "/api/auth", maxAge: 0 });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export async function GET(request: NextRequest) {
  let origin: string;
  try {
    if (!authConfigured()) throw new AppError("GitHub OAuth is not configured", 503);
    origin = appOrigin();
  } catch (error) { return errorResponse(error); }
  try {
    // GitHub sends ?error=access_denied when the person cancels on the consent screen.
    if (request.nextUrl.searchParams.has("error")) return finish(origin, "/login?error=cancelled");
    const query = z.object({ code: z.string().min(1).max(500), state: z.string().min(20).max(100) }).parse(Object.fromEntries(request.nextUrl.searchParams));
    const store = accounts(), browser = request.cookies.get("devhub_oauth_browser")?.value ?? "";
    const verifier = store.consumeOAuth(query.state, browser);
    const response = await fetch("https://github.com/login/oauth/access_token", { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: process.env.GITHUB_CLIENT_ID!, client_secret: process.env.GITHUB_CLIENT_SECRET!, code: query.code, redirect_uri: origin + "/api/auth/callback", code_verifier: verifier }), cache: "no-store", signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new AppError("GitHub could not finish sign-in. Start again.", 502);
    const token = z.object({ access_token: z.string().min(1).max(2000) }).safeParse(await response.json());
    if (!token.success) throw new AppError("GitHub did not issue a sign-in token", 502);
    const user = await fetch("https://api.github.com/user", { headers: { Authorization: `Bearer ${token.data.access_token}`, Accept: "application/vnd.github+json", "User-Agent": "Dev-Hub" }, cache: "no-store", signal: AbortSignal.timeout(15000) });
    if (!user.ok) throw new AppError("GitHub identity could not be verified", 502);
    const identity = z.object({ id: z.number().int().positive(), login: z.string() }).safeParse(await user.json());
    if (!identity.success) throw new AppError("GitHub identity could not be verified", 502);
    const session = store.createSession(identity.data.id); // privilege comes only from the provisioned immutable ID
    const result = finish(origin, "/");
    result.cookies.set(SESSION_COOKIE, session.token, { httpOnly: true, secure: origin.startsWith("https:"), sameSite: "lax", path: "/", maxAge: 7 * 86400 });
    return result;
  } catch (error) {
    const code = reason(error);
    if (code === "unavailable" || code === "github") console.error("Dev Hub sign-in failed:", error instanceof Error ? error.name : "Unknown error");
    return finish(origin, `/login?error=${code}`);
  }
}
