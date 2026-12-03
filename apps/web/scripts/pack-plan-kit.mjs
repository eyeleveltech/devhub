import { readFileSync, writeFileSync } from "node:fs";

// A small, uncompressed ZIP keeps the downloadable kit independent of archive dependencies.
function crc32(bytes) {
  let value = 0xffffffff;
  for (const byte of bytes) { value ^= byte; for (let bit = 0; bit < 8; bit++) value = value >>> 1 ^ (value & 1 ? 0xedb88320 : 0); }
  return (value ^ 0xffffffff) >>> 0;
}
const entries = [
  ["README.md", readFileSync(new URL("../../../docs/CODEX-PLAN-IMPORT.md", import.meta.url))],
  ...["CODEX-PLAN-FORMAT.md", "CODEX-PLAN-PROMPT.md", "dev-hub-plan.schema.json", "dev-hub-plan.template.json"].map((name) => [`templates/${name}`, readFileSync(new URL(`../../../docs/templates/${name}`, import.meta.url))]),
  ["validate-dev-hub-plan.mjs", readFileSync("public/downloads/validate-dev-hub-plan.mjs")],
];
const local = []; const central = []; let offset = 0;
for (const [name, data] of entries) {
  const filename = Buffer.from(name); const crc = crc32(data);
  const header = Buffer.alloc(30); header.writeUInt32LE(0x04034b50); header.writeUInt16LE(20, 4); header.writeUInt16LE(0x800, 6); header.writeUInt16LE(33, 12); header.writeUInt32LE(crc, 14); header.writeUInt32LE(data.length, 18); header.writeUInt32LE(data.length, 22); header.writeUInt16LE(filename.length, 26);
  local.push(header, filename, data);
  const record = Buffer.alloc(46); record.writeUInt32LE(0x02014b50); record.writeUInt16LE(20, 4); record.writeUInt16LE(20, 6); record.writeUInt16LE(0x800, 8); record.writeUInt16LE(33, 14); record.writeUInt32LE(crc, 16); record.writeUInt32LE(data.length, 20); record.writeUInt32LE(data.length, 24); record.writeUInt16LE(filename.length, 28); record.writeUInt32LE(offset, 42);
  central.push(record, filename); offset += header.length + filename.length + data.length;
}
const index = Buffer.concat(central); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(index.length, 12); end.writeUInt32LE(offset, 16);
writeFileSync("public/downloads/dev-hub-planning-kit.zip", Buffer.concat([...local, index, end]));
console.log("Packed the portable planning kit.");
