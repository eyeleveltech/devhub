import { NextResponse, type NextRequest } from "next/server";
import { parseAllowedHost } from "@/lib/http";

/** Baseline headers for every response, pages and API alike. */
function secure(response: NextResponse, request: NextRequest) {
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "same-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  // Behind a TLS-terminating proxy the scheme arrives in X-Forwarded-Proto.
  const https = request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  if (https) response.headers.set("Strict-Transport-Security", "max-age=31536000");
  return response;
}

function contentSecurityPolicy(nonce: string) {
  const dev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    // Next.js applies this nonce to its own scripts during dynamic rendering (every page here is dynamic).
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // React style={{}} props render as style attributes, which nonces cannot cover.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://avatars.githubusercontent.com",
    "font-src 'self' data:",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    // Sign-in redirects through github.com.
    "form-action 'self' https://github.com",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function proxy(request: NextRequest) {
  const allowedHost = parseAllowedHost(request.headers.get("host"));
  if (!allowedHost) {
    return secure(new NextResponse("This Dev Hub host is not allowed. Configure DEV_HUB_ALLOWED_HOSTS for domain access.", { status: 403 }), request);
  }
  if (request.nextUrl.pathname.startsWith("/api/")) return secure(NextResponse.next(), request);

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = contentSecurityPolicy(nonce);
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return secure(response, request);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
