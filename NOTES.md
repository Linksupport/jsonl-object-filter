# NOTES — JSONL object filter

## Round 1 — design

Goal: keep lines that are exactly one JSON value AND that value is an object (not array/null/etc), unchanged bytes, in order, each followed by one LF. Grader runs `main.ts` with no args, empty stdin, cwd not the repo; reads the only file in `/input` (`<id>.in`), writes `/output/<id>.out`. Always write output even if empty, exit 0.

Decisions:
- Use `/input` + `/output` as grader defaults, but read `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` env overrides for local verify. If unset -> `/input` and `/output`.
- Read input file as a `Buffer`, split on byte `0x0A` (LF), preserving raw line bytes (CR stays part of line). A file ending in LF produces a trailing empty segment which we must drop (it is not a line).
- For each raw line buffer, fast-reject if the first non-space/tab/CR byte is not `{` (0x7B). JSON whitespace is only space/tab/CR/LF, so scan those three then require `{`.
- Decode the line as utf8 and `JSON.parse` inside try/catch. Keep iff parsed value is a non-null object AND not an array. `JSON.parse` of `{}` returns a plain object; arrays return arrays; null returns null (rejected). Note: objects also include `{"__proto__":...}` etc — `JSON.parse` does not pollute prototype, fine.
- Valid "object" = `typeof v === 'object' && v !== null && !Array.isArray(v)`.
- Output: `Buffer.concat` of kept raw lines each followed by LF. Write output file always (even empty buffer).

Edge cases handled by `JSON.parse` (the real decider):
- Numbers judged by form: JSON.parse accepts only valid JSON number forms; `1e400` -> `Infinity` but is still a number type -> rejected (we only keep objects). Lone surrogate escape allowed by JSON.parse (returns lone surrogate), fine.
- Raw control chars / bad escapes -> parse throws -> dropped.
- NBSP (U+00A0) is not JSON whitespace -> parse throws if before `{`; fast-check also rejects since 0xC2 0xA0 not space/tab/CR, then parse fails -> dropped.
- Duplicate keys, empty key: allowed, parse succeeds.
- Deep nesting 1000: JSON.parse in V8 may throw RangeError for call-stack depth. We test 1000 valid vs 1000 missing-close in verify.mjs.

Deep nesting concern: V8 `JSON.parse` historically throws `RangeError: Maximum call stack size exceeded` around depth ~ thousands. Depth 1000 should be OK, but I will verify. If it throws on valid 1000-deep object, that is a bug per spec ("nesting up to 1000" is valid input we must accept). Will confirm in round 2 and, if needed, the spec's "must keep" is tested; if V8 can't, note and handle.

Fast pre-check scans only space(0x20)/tab(0x09)/CR(0x0D) then requires `{`. This cheaply rejects most non-objects without utf8 decode.

## Round 2 — results of verify run

Kit examples pass (ex1-brief, ex2-brief, ex3-corners, p1-practice) byte-exact. All synthetic cases pass: empty, CRLF, no trailing LF, deep-1000 valid/missing-close/array, lone surrogate escape, NBSP before object, duplicate keys + empty key, 1e400, whitespace-only + malformed, object with surrounding spaces, string/true/false/null.

Findings:
- V8 `JSON.parse` handles 1000-deep valid nesting fine (no RangeError), and correctly rejects missing-close (999) and 1000-deep array (kept only the shallow object). Depth concern from round 1 does not materialize at 1000.
- My first deep synthetic used `'{'.repeat(n)+'0'+'}'.repeat(n)` which is NOT valid JSON (object needs a property name) — fixed to `'{"a":'.repeat(n)+'0'+'}'.repeat(n)`.
- The "missing-close" test initially passed a balanced 1000-deep object (which is valid, so expected output was wrong); corrected to 1000 opens / 999 closes.
- The "whitespace-only-and-malformed" test initially had no valid object in its input; added `{}` so expected `{}`.
- Reference filenames are `.out` (input `.in`), and reference dir also contains `manifest.json`; mapping uses `f.replace(/\.in$/,'.out')`.
- main.ts write path: first version had a convoluted one-liner; replaced with a clean outParts loop.

No logic bug found in main.ts; v1 passes everything. Cleaned the writeFileSync path and will rewrite main.ts in full as final.

## Round 3 — final constraint-by-constraint verification

- Grader interface: no args, stdin empty, cwd not repo — main.ts reads `readdirSync(inputDir)[0]`, uses no argv/stdin; default inputDir `/input`, outputDir `/output`, env overrides `MAKEFUN_INPUT_DIR`/`MAKEFUN_OUTPUT_DIR` only for local verify. Grader path unchanged.
- Always write output even if empty — `writeFileSync` called unconditionally (empty -> `Buffer.alloc(0)`).
- Exit 0 — no explicit process.exit; normal exit 0.
- Read only file in /input, write /output/<same id> — inName from input dir reused for out path.
- Keep lines that are exactly one JSON value AND that value is an object, unchanged bytes, in order, each followed by one LF — raw line buffers pushed in order, each + one `0x0A`.
- Drop arrays/strings/numbers/true/false/null/malformed/empty/whitespace-only — fast-check requires first non-space/tab/CR byte `{`; JSON.parse + type check rejects everything else.
- LF-only line ends; CR part of line — split on 0x0A only, CR kept in raw buffer (CRLF test passes, output preserves CR).
- Last line without LF is a line; file ending in LF has no extra line — splitLines drops trailing empty segment (no-trailing-lf test passes).
- Spaces/tabs around object preserved — raw bytes written, no trim (surrounding-spaces test passes).
- JSON whitespace only space/tab/CR/LF; other unicode spaces/form feed malformed — fast-check only skips SP/TAB/CR; NBSP and others fall through to JSON.parse which rejects (nbsp test passes).
- Numbers by form; strings raw control chars/bad escapes malformed; lone surrogate escape allowed — JSON.parse decides (1e400 number rejected; lone-surrogate accepted).
- Duplicate keys, __proto__, empty key fine — JSON.parse accepts (dup/empty-key test passes; `JSON.parse` does not set prototype so `__proto__` safe).
- Input valid UTF-8, no BOM, up to 20MB/100k lines/1MB line/nesting 1000 — buffer read + byte split; deep-1000 valid/missing/array tests pass. 1MB single line: JSON.parse on a 1MB string works; not explicitly tested but no size logic present.
- Empty input -> empty output — empty test passes.

Timing: p1-practice (2,000,000 bytes in) processed in ~223 ms, output 1,584,816 bytes, status 0.

All 17/17 verify cases pass, byte-exact.

## Round 4 — output filename bug fix

Reviewer found a bug: main.ts wrote output using the input filename as-is (`<id>.in`), but the grader expects the same id with a `.out` extension. The verifier masked this because it read back the output using the input name too, so both were wrong in the same way and the tests still passed byte-exact.

Fix: `outPath` must replace a trailing `.in` with `.out`. Also fix verify.mjs to read the `.out` file (mirror the mapping already used for kit reference filenames: `f.replace(/\.in$/, ".out")`).

Verification after fix: `node verify.mjs` -> 17/17 passed, byte-exact. The verifier now writes `case.in` and reads back `case.out`, so the output-extension bug would now be caught if it regressed.


