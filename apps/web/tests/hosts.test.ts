import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { isPublicHostingConfigured, parseAllowedHost, readMutation } from "../src/lib/http";
import { proxy } from "../src/proxy";

function withAllowedHosts(value: string | undefined, fn: () => void | Promise<void>) {
  const previous = process.env.DEV_HUB_ALLOWED_HOSTS;
  if (value === undefined) delete process.env.DEV_HUB_ALLOWED_HOSTS;
  else process.env.DEV_HUB_ALLOWED_HOSTS = value;
  return Promise.resolve(fn()).finally(() => {
    if (previous === undefined) delete process.env.DEV_HUB_ALLOWED_HOSTS;
    else process.env.DEV_HUB_ALLOWED_HOSTS = previous;
  });
}

test("host allowlist permits localhost by default and enables configured domains", async () => {
  await withAllowedHosts(undefined, () => {
    assert.ok(parseAllowedHost("127.0.0.1:3100"));
    assert.ok(parseAllowedHost("localhost:3100"));
    assert.equal(parseAllowedHost("devhub.theeyelevelstudio.com"), null);
    assert.equal(parseAllowedHost("user@localhost"), null);
    assert.equal(parseAllowedHost("localhost/evil"), null);
    assert.equal(isPublicHostingConfigured(), false);

    const blocked = proxy(new NextRequest("http://devhub.theeyelevelstudio.com/", { headers: { host: "devhub.theeyelevelstudio.com" } }));
    assert.equal(blocked.status, 403);
  });

  await withAllowedHosts("devhub.theeyelevelstudio.com, https://staging.example.com:8443/", async () => {
    assert.equal(isPublicHostingConfigured(), true);
    assert.equal(parseAllowedHost("devhub.theeyelevelstudio.com")?.hostname, "devhub.theeyelevelstudio.com");
    assert.equal(parseAllowedHost("staging.example.com")?.hostname, "staging.example.com");
    assert.equal(parseAllowedHost("other.example.com"), null);

    const allowed = proxy(new NextRequest("http://127.0.0.1:3100/projects", { headers: { host: "devhub.theeyelevelstudio.com" } }));
    assert.equal(allowed.status, 200);

    const validHttps = new Request("http://127.0.0.1:3100/api/projects", {
      method: "POST",
      headers: {
        host: "devhub.theeyelevelstudio.com",
        origin: "https://devhub.theeyelevelstudio.com",
        "content-type": "application/json",
      },
      body: JSON.stringify({ ok: true }),
    });
    assert.deepEqual(await readMutation(validHttps), { ok: true });

    const crossOrigin = new Request("http://127.0.0.1:3100/api/projects", {
      method: "POST",
      headers: {
        host: "devhub.theeyelevelstudio.com",
        origin: "https://attacker.example",
        "content-type": "application/json",
      },
      body: "{}",
    });
    await assert.rejects(() => readMutation(crossOrigin), /same-origin/);
  });
});
