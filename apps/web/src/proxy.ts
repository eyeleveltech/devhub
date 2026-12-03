import { NextResponse, type NextRequest } from "next/server";
import { parseAllowedHost } from "@/lib/http";

export function proxy(request: NextRequest) {
  const allowedHost = parseAllowedHost(request.headers.get("host"));
  if (!allowedHost) {
    return new NextResponse("This Dev Hub host is not allowed. Configure DEV_HUB_ALLOWED_HOSTS for domain access.", { status: 403 });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
