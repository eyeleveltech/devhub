import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

const name = `devhub-ci-${randomUUID().slice(0, 12)}`;
const image = process.env.DEV_HUB_CI_IMAGE || "devhub:ci";
const port = Number(process.env.DEV_HUB_CI_PORT || "3101");
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535, "Use a valid CI test port");
const base = `http://127.0.0.1:${port}`;
let started = false;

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

  execFileSync(process.execPath, ["tests/http-smoke.mjs"], { stdio: "inherit", env: { ...process.env, DEV_HUB_TEST_URL: base } });
  const hosted = await fetch(`${base}/api/health`, { headers: { Host: "devhub.ci.example" } });
  assert.equal(hosted.status, 200); assert.equal((await hosted.json()).mode, "hosted");
  const blocked = await fetch(`${base}/api/health`, { headers: { Host: "unconfigured.example" } });
  assert.equal(blocked.status, 403, "Unconfigured hosts must remain blocked");
  console.log("Docker smoke passed: production startup, isolated SQLite, delivery/import/revision workflows, and hosted-domain allowlist.");
} catch (error) {
  if (started) { try { execFileSync("docker", ["logs", "--tail", "120", name], { stdio: "inherit" }); } catch { /* Preserve the original failure. */ } }
  throw error;
} finally {
  if (started) execFileSync("docker", ["rm", "--force", name], { stdio: "inherit" });
}
