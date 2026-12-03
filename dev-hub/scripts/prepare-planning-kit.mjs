import { execFileSync } from "node:child_process";

for (const args of [["scripts/build-plan-validator.mjs"], ["--import", "tsx", "scripts/export-plan-format.ts"], ["scripts/pack-plan-kit.mjs"], ["scripts/sync-tokens.mjs"]]) execFileSync(process.execPath, args, { stdio: "inherit" });
