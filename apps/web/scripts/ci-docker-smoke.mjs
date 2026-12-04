import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { get } from "node:http";
import { setTimeout as delay } from "node:timers/promises";

const name = `devhub-ci-${randomUUID().slice(0, 12)}`;
const image = process.env.DEV_HUB_CI_IMAGE || "devhub:ci";
const port = Number(process.env.DEV_HUB_CI_PORT || "3101");
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535, "Use a valid CI test port");
const base = `http://127.0.0.1:${port}`;
let started = false;

// fetch ignores a custom Host header. Use HTTP directly to exercise the allowlist.
function healthWithHost(host) {
  return new Promise((resolve, reject) => {
    const request = get(`${base}/api/health`, { headers: { Host: host } }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("error", reject);
      response.on("end", () => resolve({ status: response.statusCode, body }));
    });
    request.setTimeout(5000, () => request.destroy(new Error("Host check timed out")));
    request.on("error", reject);
  });
}

try {
  execFileSync("docker", ["run", "--detach", "--name", name, "--publish", `127.0.0.1:${port}:3100`, "--env", "DEV_HUB_TEST_MODE=1", "--env", "DEV_HUB_DATABASE_PATH=/tmp/devhub-ci.sqlite", "--env", "DEV_HUB_ALLOWED_HOSTS=devhub.ci.example", image], { stdio: "inherit" });
  started = true;
  const deadline = Date.now() + 90_000;
  let ready = false;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(5000) });
      if (response.ok) { const health = await response.json(); assert.equal(health.testWorkspace, true); ready = true; break; }
    } catch { /* The container may still be starting. */ }
    await delay(1000);
  }
  assert.ok(ready, "The Docker application did not become ready within 90 seconds");

  const owners = (...paths) => execFileSync("docker", ["exec", name, "stat", "-c", "%U", ...paths], { encoding: "utf8" }).trim().split(/\s+/);
  assert.deepEqual(owners("/proc/1", "/app/apps/web/data"), ["node", "node"], "The application must not run as root and must own its data directory");
  const testCookie=execFileSync("docker",["exec","--user","node",name,"node","--import","tsx","scripts/test-session.ts"],{encoding:"utf8"}).trim();
  assert.match(testCookie,/^devhub_session=[A-Za-z0-9_-]+$/);
  execFileSync(process.execPath, ["tests/http-smoke.mjs"], { stdio: "inherit", env: { ...process.env, DEV_HUB_TEST_URL: base,DEV_HUB_TEST_COOKIE:testCookie } });
  // The database opens on first use, so check it only after the smoke test has written to it.
  assert.deepEqual(owners("/tmp/devhub-ci.sqlite"), ["node"], "The application's database must not be owned by root");
  const hosted = await healthWithHost("devhub.ci.example");
  assert.equal(hosted.status, 200); assert.equal(JSON.parse(hosted.body).mode, "hosted");
  const blocked = await healthWithHost("unconfigured.example");
  assert.equal(blocked.status, 403, "Unconfigured hosts must remain blocked");
  console.log("Docker smoke passed: production startup as non-root, isolated SQLite, delivery/import/revision workflows, and hosted-domain allowlist.");
} catch (error) {
  if (started) { try { execFileSync("docker", ["logs", "--tail", "120", name], { stdio: "inherit" }); } catch { /* Preserve the original failure. */ } }
  throw error;
} finally {
  if (started) execFileSync("docker", ["rm", "--force", name], { stdio: "inherit" });
}
