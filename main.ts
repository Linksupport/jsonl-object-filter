import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? "/input";
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

const inName = readdirSync(inputDir)[0];
const inPath = join(inputDir, inName);
const outPath = join(outputDir, inName.replace(/\.in$/, ".out"));

const LF = 0x0a;
const SP = 0x20;
const TAB = 0x09;
const CR = 0x0d;
const LBRACE = 0x7b;

const buf = readFileSync(inPath);

function splitLines(b: Buffer): Buffer[] {
  const out: Buffer[] = [];
  let start = 0;
  for (let i = 0; i < b.length; i++) {
    if (b[i] === LF) {
      out.push(b.subarray(start, i));
      start = i + 1;
    }
  }
  if (start < b.length) out.push(b.subarray(start, b.length));
  return out;
}

const kept: Buffer[] = [];

for (const line of splitLines(buf)) {
  let i = 0;
  while (i < line.length && (line[i] === SP || line[i] === TAB || line[i] === CR)) i++;
  if (i >= line.length || line[i] !== LBRACE) continue;
  let v: unknown;
  try {
    v = JSON.parse(line.toString("utf8"));
  } catch {
    continue;
  }
  if (typeof v === "object" && v !== null && !Array.isArray(v)) {
    kept.push(line);
  }
}

const outParts: Buffer[] = [];
for (const l of kept) {
  outParts.push(l);
  outParts.push(Buffer.from([LF]));
}

writeFileSync(outPath, outParts.length === 0 ? Buffer.alloc(0) : Buffer.concat(outParts));
