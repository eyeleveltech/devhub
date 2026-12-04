import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { accounts,SESSION_COOKIE } from "@/lib/access";
import { readMutation,errorResponse } from "@/lib/http";
export async function POST(request:Request){try{await readMutation(request);accounts().logout((await cookies()).get(SESSION_COOKIE)?.value);const response=NextResponse.json({ok:true});response.cookies.set(SESSION_COOKIE,"",{path:"/",httpOnly:true,sameSite:"lax",maxAge:0});return response;}catch(error){return errorResponse(error);}}
