import test from "node:test";
import assert from "node:assert/strict";
import { parseDiff, makeDiff } from "../src/core/parse.js";
import { analyze, analyzeFile, isFormattingHunk, normalize, declsIn, langOf, level } from "../src/core/analyze.js";
import { clusterFiles, summary } from "../src/core/cluster.js";
import { subPatch, filePatch, logicPatch, reviewChecklist, reportJSON } from "../src/core/export.js";
import { highlight, intraline } from "../src/core/highlight.js";
import { PRESETS, aiPrDiff } from "../src/core/sample.js";

const GIT = [
  "diff --git a/src/a.js b/src/a.js",
  "index 1111111..2222222 100644",
  "--- a/src/a.js",
  "+++ b/src/a.js",
  "@@ -1,4 +1,5 @@ export function main() {",
  " const a = 1",
  "-const b = 2",
  "+const b = 3",
  "+const c = 4",
  " // -- not a header",
  "--- this removed line starts with three dashes",
  "diff --git a/old.txt b/new.txt",
  "similarity index 90%",
  "rename from old.txt",
  "rename to new.txt",
  "diff --git a/img.png b/img.png",
  "new file mode 100644",
  "Binary files /dev/null and b/img.png differ",
  "diff --git a/gone.py b/gone.py",
  "deleted file mode 100644",
  "--- a/gone.py",
  "+++ /dev/null",
  "@@ -1 +0,0 @@",
  "-print('bye')",
  "\\ No newline at end of file",
  "",
].join("\n");

test("parses git diffs: hunks, line numbers, renames, binary, deleted, no-newline, tricky '---' lines", () => {
  const f = parseDiff(GIT);
  assert.equal(f.length, 4);
  const [a, r, b, d] = f;
  assert.equal(a.path, "src/a.js"); assert.equal(a.additions, 2); assert.equal(a.deletions, 2);
  assert.equal(a.hunks[0].context, "export function main() {");
  assert.deepEqual(a.hunks[0].lines.map((l) => l.type), ["ctx", "del", "add", "add", "ctx", "del"]);
  assert.equal(a.hunks[0].lines[2].newNo, 2); assert.equal(a.hunks[0].lines[5].oldNo, 4);
  assert.equal(r.status, "renamed"); assert.equal(r.oldPath, "old.txt"); assert.equal(r.path, "new.txt"); assert.equal(r.similarity, 90);
  assert.equal(b.binary, true); assert.equal(b.status, "added");
  assert.equal(d.status, "deleted"); assert.equal(d.path, "gone.py"); assert.equal(d.hunks[0].lines[0].noEol, true);
});

test("parses plain 'diff -u' output without git headers", () => {
  const f = parseDiff("--- a.txt\t2026-01-01\n+++ b.txt\t2026-01-02\n@@ -1 +1 @@\n-x\n+y\n--- c.txt\n+++ c.txt\n@@ -1 +1,2 @@\n z\n+w\n");
  assert.equal(f.length, 2); assert.equal(f[0].path, "b.txt"); assert.equal(f[1].additions, 1);
});

test("makeDiff round-trips through the parser with correct counts", () => {
  const a = Array.from({ length: 40 }, (_, i) => "line " + i).join("\n");
  const b = a.replace("line 3", "LINE 3").replace("line 30", "line 30\nextra");
  const f = parseDiff(makeDiff("x.txt", a, b));
  assert.equal(f.length, 1); assert.equal(f[0].additions, 2); assert.equal(f[0].deletions, 1);
  assert.equal(f[0].hunks.length, 2, "distant changes produce separate hunks");
  for (const h of f[0].hunks) {
    assert.equal(h.lines.filter((l) => l.type !== "add").length, h.oldLines);
    assert.equal(h.lines.filter((l) => l.type !== "del").length, h.newLines);
  }
  assert.equal(parseDiff(makeDiff("n.js", "", "a\nb"))[0].status, "added");
  assert.equal(parseDiff(makeDiff("n.js", "a", ""))[0].status, "deleted");
});

test("formatting-only detection: quotes, semicolons, trailing commas, indentation, re-wrapping", () => {
  const h = (del, add) => ({ lines: [...del.map((t) => ({ type: "del", text: t })), ...add.map((t) => ({ type: "add", text: t }))] });
  assert.ok(isFormattingHunk(h(["  const a = 'x'"], ['    const a = "x";'])));
  assert.ok(isFormattingHunk(h(["foo(a, b)"], ["foo(", "  a,", "  b,", ")"])));
  assert.ok(!isFormattingHunk(h(["const a = 1"], ["const a = 2"])));
  assert.equal(normalize(" a ;"), "a");
});

test("symbol extraction across languages", () => {
  assert.deepEqual([...declsIn(["export async function foo() {", "const bar = (x) => x", "class Baz {", "export type Q = {"], "ts")], ["foo", "bar", "Baz", "Q"]);
  assert.deepEqual([...declsIn(["def run(x):", "class Job:"], "py")], ["run", "Job"]);
  assert.deepEqual([...declsIn(["func (s *Srv) Handle(w http.ResponseWriter) {"], "go")], ["Handle"]);
  assert.deepEqual([...declsIn(["CREATE TABLE IF NOT EXISTS sessions ("], "sql")], ["sessions"]);
  assert.deepEqual([...declsIn(["  if (x) {"], "js")], []);
  assert.equal(langOf("a/b/Dockerfile"), "docker"); assert.equal(langOf("x.tsx"), "ts");
});

test("risk tags: auth, destructive SQL, SQL injection, secrets, exec, skipped tests, suppressions", () => {
  const mk = (path, add, del = []) => analyzeFile(parseDiff(makeDiff(path, del.join("\n") || "// start", ["// start", ...add].join("\n")))[0]);
  const ids = (f) => f.riskTags.map((t) => t.id);
  assert.ok(ids(mk("src/auth.ts", ["const token = jwt.sign(payload)"])).includes("auth"));
  assert.ok(ids(mk("m.sql", ["ALTER TABLE users DROP COLUMN email;"])).includes("sql-destructive"));
  assert.ok(ids(mk("r.ts", ["db.query(\x60SELECT * FROM t WHERE id = \x24{id}\x60)"])).includes("sql-injection"));
  assert.ok(ids(mk("c.py", ["KEY = os.environ['API_KEY']"])).includes("secrets"));
  assert.ok(ids(mk("x.js", ["child_process.execSync(cmd)"])).includes("exec"));
  assert.ok(ids(mk("t.test.js", ["it.skip('works', () => {})"])).includes("test-skip"));
  assert.ok(ids(mk("y.ts", ["// @ts-ignore"])).includes("suppress"));
  assert.ok(ids(mk(".github/workflows/ci.yml", ["on: push"])).includes("ci"));
  const plain = mk("src/math.js", ["export const add = (a, b) => a + b"]);
  assert.equal(plain.level, "low");
  assert.equal(level(20), "high"); assert.equal(level(7), "medium"); assert.equal(level(0), "none");
});

test("symbol changes: added / removed / modified and enclosing-function detection", () => {
  const a = "export function keep() {\n  return 1\n}\nexport function gone() {}";
  const b = "export function keep() {\n  return 2\n}\nexport function fresh() {}";
  const f = analyzeFile(parseDiff(makeDiff("s.js", a, b))[0]);
  assert.deepEqual(f.symbols.added, ["fresh"]); assert.deepEqual(f.symbols.removed, ["gone"]); assert.ok(f.symbols.modified.includes("keep"));
});

test("flagship sample: 900+ line AI PR collapses into exactly 5 logical clusters", () => {
  const text = aiPrDiff();
  assert.ok(text.split("\n").length >= 900, "lines: " + text.split("\n").length);
  const files = analyze(parseDiff(text));
  const cl = clusterFiles(files);
  assert.deepEqual(cl.map((c) => c.id).sort(), ["auth", "database", "formatting", "routes", "tests"]);
  assert.equal(cl[cl.length - 1].id, "formatting", "noise is always last");
  const fmt = cl.find((c) => c.id === "formatting");
  assert.equal(fmt.files.length, 4); assert.equal(fmt.level, "none");
  const auth = cl.find((c) => c.id === "auth");
  assert.ok(auth.symbols.removed.includes("requireAuth") && auth.symbols.added.includes("requireSession"));
  assert.ok(auth.blastRadius.includes("src/routes/users.ts"), "routes reference changed auth symbols");
  assert.ok(cl.find((c) => c.id === "routes").riskTags.some((t) => t.id === "sql-injection"));
  assert.ok(cl.find((c) => c.id === "database").riskTags.some((t) => t.id === "sql-destructive"));
  assert.ok(cl.find((c) => c.id === "tests").riskTags.some((t) => t.id === "test-skip"));
  const s = summary(files, cl);
  assert.equal(s.clusters, 5); assert.ok(s.noiseShare > 0.4 && s.noiseShare < 0.75);
});

test("exports: sub-patch re-parses, logic-only patch drops formatting, checklist + JSON", () => {
  const files = analyze(parseDiff(aiPrDiff()));
  const cl = clusterFiles(files);
  const routes = cl.find((c) => c.id === "routes");
  const sub = parseDiff(subPatch(routes.files));
  assert.deepEqual(sub.map((f) => f.path), routes.files.map((f) => f.path));
  assert.equal(sub[0].additions, routes.files[0].additions);
  const logic = parseDiff(logicPatch(files));
  assert.ok(!logic.some((f) => f.path.startsWith("src/utils/")), "formatting files removed");
  assert.equal(logic.length, files.filter((f) => !f.formattingOnly).length);
  const mixed = analyzeFile(parseDiff(makeDiff("m.js", "const a = 'x'\n" + "pad\n".repeat(10) + "let b = 1", 'const a = "x";\n' + "pad\n".repeat(10) + "let b = 2"))[0]);
  assert.equal(mixed.hunks.filter((h) => h.formatting).length, 1);
  assert.equal(parseDiff(filePatch(mixed, { logicOnly: true }))[0].hunks.length, 1);
  const md = reviewChecklist(cl, summary(files, cl));
  assert.match(md, /^# PR review checklist/); assert.match(md, /- \[ \] \*\*Possible SQL injection\*\*/);
  const j = JSON.parse(reportJSON(files, cl, summary(files, cl)));
  assert.equal(j.clusters.length, 5); assert.equal(j.tool, "patchlens");
});

test("highlighter escapes HTML and marks tokens; intraline finds the changed span", () => {
  const h = highlight("const x = '<b>' // hi", "js");
  assert.ok(!h.includes("<b>")); assert.match(h, /hl-k">const/); assert.match(h, /hl-s/); assert.match(h, /hl-c/);
  assert.equal(highlight("<x>", "text"), "&lt;x&gt;");
  assert.deepEqual(intraline("foo(1)", "foo(22)"), { a: [4, 5], b: [4, 6] });
});

test("every preset parses and clusters", () => {
  for (const p of PRESETS) { const f = analyze(parseDiff(p.make())); assert.ok(f.length >= 2, p.id); assert.ok(clusterFiles(f).length >= 2, p.id); }
});

test("CLI: missing files and bad input give a one-line error and exit 2", async () => {
  const { spawnSync } = await import("node:child_process");
  const run = (...a) => spawnSync(process.execPath, ["bin/patchlens.js", ...a], { encoding: "utf8" });
  const r = run("analyze", "/definitely/missing.patch");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^patchlens: file not found: /);
  assert.doesNotMatch(r.stderr, /    at /);
});
