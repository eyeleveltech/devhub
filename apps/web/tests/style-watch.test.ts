import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

test("style scanning watches UI source without watching generated project files", async () => {
  const require = createRequire(import.meta.url);
  const tailwind = require("@tailwindcss/postcss");
  const postcss = createRequire(require.resolve("@tailwindcss/postcss"))("postcss");
  const stylesheet = path.resolve("src/app/globals.css");
  const result = await postcss([tailwind()]).process(readFileSync(stylesheet, "utf8"), { from: stylesheet });
  const directories = result.messages.filter((message: { type: string }) => message.type === "dir-dependency") as { dir: string }[];
  const sourceRoot = path.resolve("src");
  assert.ok(directories.length > 0, "UI source should still be scanned for utility classes");
  for (const dependency of directories) {
    const relative = path.relative(sourceRoot, dependency.dir);
    assert.ok(!relative.startsWith("..") && !path.isAbsolute(relative), `Generated files must not enter the style watcher through ${dependency.dir}`);
  }
  assert.match(result.css, /\.app-shell/);
  assert.match(result.css, /\.sr-only/);
});
