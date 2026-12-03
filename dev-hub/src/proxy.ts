import { NextResponse, type NextRequest } from "next/server";
export function proxy(request: NextRequest) {
  const host = request.headers.get("host");
  try { if (!host || !["localhost", "127.0.0.1", "[::1]"].includes(new URL(`http://${host}`).hostname)) return new NextResponse("Dev Hub local alpha only accepts localhost requests.", { status: 403 }); }
  catch { return new NextResponse("Invalid local host", { status: 403 }); }
  return NextResponse.next();
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
