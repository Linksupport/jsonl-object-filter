import { readFileSync, readdirSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";

const KIT = "/home/hatch/workspace/.makefun/u-hazel-marten-61-8892-first-to-pass-jsonl-object-e64297e7-kit/examples";
const HERE = process.cwd();
const MAIN = join(HERE, "main.ts");

function runMain(inputName, inputBuf) {
  const t = join(tmpdir(), "hazel-" + process.pid + "-" + Math.random().toString(36).slice(2));
  const inDir = join(t, "input");
  const outDir = join(t, "output");
  mkdirSync(inDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(inDir, inputName), inputBuf);
  const r = spawnSync("node", [MAIN], {
    cwd: t,
    env: { ...process.env, MAKEFUN_INPUT_DIR: inDir, MAKEFUN_OUTPUT_DIR: outDir },
    encoding: "buffer",
  });
  let out = null;
  if (r.status === 0) out = readFileSync(join(outDir, inputName.replace(/\.in$/, ".out")));
  rmSync(t, { recursive: true, force: true });
  return { status: r.status, out };
}

let failures = 0;
let total = 0;
function check(name, inputBuf, expectedBuf) {
  total++;
  const { status, out } = runMain("case.in", inputBuf);
  const ok = status === 0 && out !== null && out.equals(expectedBuf);
  if (!ok) {
    failures++;
    console.log(`FAIL ${name}: status=${status} out=${out ? JSON.stringify(out.toString("utf8")) : "null"} expected=${JSON.stringify(expectedBuf.toString("utf8"))}`);
  } else {
    console.log(`ok   ${name}`);
  }
}

// kit examples
const kin = readdirSync(join(KIT, "input"));
for (const f of kin) {
  const inBuf = readFileSync(join(KIT, "input", f));
  const refBuf = readFileSync(join(KIT, "reference", f.replace(/\.in$/, ".out")));
  check("kit:" + f, inBuf, refBuf);
}

const enc = (s) => Buffer.from(s, "utf8");

// synthetic
check("empty", Buffer.alloc(0), Buffer.alloc(0));

check("crlf", enc('{"a":1}\r\n[1,2]\r\n'), enc('{"a":1}\r\n'));

check("no-trailing-lf", enc('{"a":1}\nnull\n{"b":2}'), enc('{"a":1}\n{"b":2}\n'));

const deepObj = (n) => '{"a":'.repeat(n) + "0" + "}".repeat(n);
const deepArr = (n) => "[".repeat(n) + "0" + "]".repeat(n);

const deepLine = deepObj(1000);
check("deep-1000-valid", enc(deepLine + "\n" + deepObj(2) + "\n"), enc(deepLine + "\n" + deepObj(2) + "\n"));
check("deep-1000-missing-close", enc('{"a":'.repeat(1000) + "0" + "}".repeat(999) + "\n" + deepObj(2) + "\n"), enc(deepObj(2) + "\n"));
check("deep-1000-array", enc(deepArr(1000) + "\n" + deepObj(2) + "\n"), enc(deepObj(2) + "\n"));

check("lone-surrogate-escape", enc('{"a":"\\ud800"}\n'), enc('{"a":"\\ud800"}\n'));

check("nbsp-before-object", enc("\u00a0{\"a\":1}\n{\"b\":2}\n"), enc('{"b":2}\n'));

check("duplicate-keys-empty-key", enc('{"a":1,"a":2,"":3}\n'), enc('{"a":1,"a":2,"":3}\n'));

check("1e400-number", enc("1e400\n{}\n"), enc("{}\n"));

check("whitespace-only-and-malformed", enc("   \n\t\n{\"a\":\n{nope}\n\"str\"\n12\ntrue\nnull\n[1]\n{}\n"), enc("{}\n"));

check("object-with-surrounding-spaces", enc('  {"a":1}  \n'), enc('  {"a":1}  \n'));

check("string-true-false-null", enc('"hello"\ntrue\nfalse\nnull\n{"x":1}\n'), enc('{"x":1}\n'));

console.log(`\n${total - failures}/${total} passed`);
process.exit(failures === 0 ? 0 : 1);
