import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const source = JSON.parse(await readFile(require.resolve("@devhub/design-tokens/tokens.json"), "utf8"));
const declarations = (values) => Object.entries(values).map(([key, value]) => `  --${key}: ${value};`).join("\n");
const css = `/* Generated from the workspace design-tokens.json. */\n:root {\n${declarations(source.common)}\n${declarations(source.themes.light)}\n color-scheme: light;\n}\n[data-theme="dark"] {\n${declarations(source.themes.dark)}\n color-scheme: dark;\n}\n`;
await mkdir(path.join(root, "src", "app"), { recursive: true });
await writeFile(path.join(root, "src", "app", "tokens.css"), css);
