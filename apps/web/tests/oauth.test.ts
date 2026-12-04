import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";

process.env.DEV_HUB_DATABASE_PATH = path.join(mkdtempSync(path.join(tmpdir(), "devhub-oauth-")), "test.sqlite");
process.env.DEV_HUB_APP_ORIGIN = "http://127.0.0.1:3149";
process.env.GITHUB_CLIENT_ID = "test-client";
process.env.GITHUB_CLIENT_SECRET = "test-fixture-secret";

const ORIGIN = "http://127.0.0.1:3149";
const sessionCookie = (response: Response) => /devhub_session=([^;]*)/.exec(response.headers.get("set-cookie") ?? "")?.[1];

test("GitHub callback binds one-use PKCE state to the browser and uses only provider identity", async () => {
  const { accounts } = await import("../src/lib/access"); const { getStore } = await import("../src/lib/store"); const { GET } = await import("../src/app/api/auth/callback/route");
  const auth = accounts(), store = getStore();
  const member = store.saveMember({ name: "Lead", role: "Lead", hoursPerWeek: 0 });
  auth.provision({ githubId: 123, login: "lead-fixture", memberId: member.id, role: "lead", projectIds: [] });
  const original = globalThis.fetch; let calls = 0;
  globalThis.fetch = async (input, init) => { calls++; if (String(input).includes("access_token")) { assert.ok(String(init?.body).includes("code_verifier=")); return Response.json({ access_token: "only-a-fixture" }); } return Response.json({ id: 123, login: "lead-fixture" }); };
  try {
    const flow = auth.startOAuth();
    // Privilege-looking query parameters must be ignored.
    const url = `${ORIGIN}/api/auth/callback?code=fixture&state=${flow.state}&role=lead&githubId=999`;
    const wrong = await GET(new NextRequest(url, { headers: { Cookie: "devhub_oauth_browser=wrong" } }));
    assert.equal(wrong.status, 303); assert.equal(wrong.headers.get("location"), `${ORIGIN}/login?error=expired`); assert.equal(calls, 0); assert.equal(sessionCookie(wrong), undefined);
    const response = await GET(new NextRequest(url, { headers: { Cookie: "devhub_oauth_browser=" + flow.browser } }));
    assert.equal(response.status, 303); assert.equal(response.headers.get("location"), `${ORIGIN}/`);
    const token = sessionCookie(response)!; assert.equal(auth.session(token)?.githubId, 123); assert.match(response.headers.get("set-cookie")!, /httponly/i);
    const repeat = await GET(new NextRequest(url, { headers: { Cookie: "devhub_oauth_browser=" + flow.browser } }));
    assert.equal(repeat.headers.get("location"), `${ORIGIN}/login?error=expired`);
    auth.logout(token); assert.equal(auth.session(token), null);
  } finally { globalThis.fetch = original; }
});

test("sign-in failures return to the login page with a fixed reason and never create a session", async () => {
  const { accounts } = await import("../src/lib/access"); const { GET } = await import("../src/app/api/auth/callback/route");
  const auth = accounts(); const original = globalThis.fetch;
  try {
    const cancelled = await GET(new NextRequest(`${ORIGIN}/api/auth/callback?error=access_denied&error_description=<script>`));
    assert.equal(cancelled.headers.get("location"), `${ORIGIN}/login?error=cancelled`);
    // A real GitHub identity that the Lead never connected.
    globalThis.fetch = async (input) => String(input).includes("access_token") ? Response.json({ access_token: "fixture" }) : Response.json({ id: 777, login: "stranger" });
    const flow = auth.startOAuth();
    const stranger = await GET(new NextRequest(`${ORIGIN}/api/auth/callback?code=x&state=${flow.state}`, { headers: { Cookie: "devhub_oauth_browser=" + flow.browser } }));
    assert.equal(stranger.headers.get("location"), `${ORIGIN}/login?error=not-granted`); assert.equal(sessionCookie(stranger), undefined);
    // GitHub unreachable.
    globalThis.fetch = async () => { throw new TypeError("fetch failed"); };
    const down = auth.startOAuth();
    const offline = await GET(new NextRequest(`${ORIGIN}/api/auth/callback?code=x&state=${down.state}`, { headers: { Cookie: "devhub_oauth_browser=" + down.browser } }));
    assert.equal(offline.headers.get("location"), `${ORIGIN}/login?error=github`);
  } finally { globalThis.fetch = original; }
});

test("unauthenticated sign-in starts are bounded in the database", async () => {
  const { accounts } = await import("../src/lib/access"); const { MAX_PENDING_SIGN_INS } = await import("../src/lib/accounts");
  const auth = accounts();
  auth.workspace.db.exec("DELETE FROM auth_oauth");
  for (let i = 0; i < MAX_PENDING_SIGN_INS; i++) auth.startOAuth();
  assert.throws(() => auth.startOAuth(), (error: { status?: number }) => error.status === 429);
  auth.workspace.db.prepare("UPDATE auth_oauth SET expires_at=?").run(Date.now() - 1);
  assert.ok(auth.startOAuth().state, "expired starts are purged and stop counting");
});

test("rate limits allow bursts up to the limit, then reset after the window", async () => {
  const { takeToken, enforceLimit, resetRateLimits, LIMITS } = await import("../src/lib/rate-limit");
  resetRateLimits();
  const limit = { limit: 3, windowMs: 1000 };
  assert.deepEqual([1, 2, 3, 4].map(() => takeToken("k", limit, 0).allowed), [true, true, true, false]);
  assert.equal(takeToken("other", limit, 0).allowed, true, "keys are independent");
  assert.equal(takeToken("k", limit, 1000).allowed, true, "a new window starts after windowMs");
  resetRateLimits();
  for (let i = 0; i < LIMITS.aiPlan.limit; i++) enforceLimit("aiPlan", "lead-a");
  assert.throws(() => enforceLimit("aiPlan", "lead-a"), (error: { status?: number }) => error.status === 429);
  assert.doesNotThrow(() => enforceLimit("aiPlan", "lead-b"));
});
