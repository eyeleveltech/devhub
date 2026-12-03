import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

const localRequire = createRequire(import.meta.url);
const tsxRequire = createRequire(localRequire.resolve("tsx/package.json"));
const { build } = tsxRequire("esbuild");
mkdirSync("public/downloads", { recursive: true });
const license = readFileSync(path.join(path.dirname(localRequire.resolve("zod/package.json")), "LICENSE"), "utf8");
await build({ entryPoints: ["src/cli/validate-plan.ts"], outfile: "public/downloads/validate-dev-hub-plan.mjs", bundle: true, format: "esm", platform: "node", target: "node20", minify: true, sourcemap: false, legalComments: "eof", banner: { js: `/* Bundled Zod license:\n${license}\n*/` } });
console.log("Built the standalone plan validator.");
