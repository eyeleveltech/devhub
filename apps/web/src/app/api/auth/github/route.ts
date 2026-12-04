import { NextResponse } from "next/server";
import { accounts, appOrigin, authConfigured } from "@/lib/access";
import { errorResponse } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";
import { AppError } from "@/lib/workflow";

export const runtime = "nodejs";

export async function GET() {
  let origin: string;
  try {
    if (!authConfigured()) throw new AppError("GitHub sign-in needs its OAuth client ID, secret and app origin configured on the server", 503);
    origin = appOrigin();
  } catch (error) { return errorResponse(error); }
  try {
    enforceLimit("signIn", "all");
    const flow = accounts().startOAuth();
    const url = new URL("https://github.com/login/oauth/authorize");
    url.search = new URLSearchParams({ client_id: process.env.GITHUB_CLIENT_ID!, redirect_uri: origin + "/api/auth/callback", scope: "read:user", state: flow.state, code_challenge: flow.challenge, code_challenge_method: "S256", allow_signup: "false" }).toString();
    const response = NextResponse.redirect(url);
    response.cookies.set("devhub_oauth_browser", flow.browser, { httpOnly: true, secure: origin.startsWith("https:"), sameSite: "lax", path: "/api/auth", maxAge: 600 });
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  } catch (error) {
    const busy = error instanceof AppError && error.status === 429;
    if (!busy) console.error("Dev Hub sign-in start failed:", error instanceof Error ? error.name : "Unknown error");
    return NextResponse.redirect(`${origin}/login?error=${busy ? "busy" : "unavailable"}`, 303);
  }
}
