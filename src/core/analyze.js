// Structural analysis: formatting-only detection, symbol extraction, risk tags, blast radius.
const EXT = { js: "js", mjs: "js", cjs: "js", jsx: "js", ts: "ts", tsx: "ts", py: "py", go: "go", rs: "rs", rb: "rb", java: "java", kt: "kt", cs: "cs", php: "php", sql: "sql", css: "css", scss: "css", html: "html", md: "md", json: "json", yml: "yaml", yaml: "yaml", sh: "sh", toml: "toml", prisma: "prisma" };
export function langOf(path) {
  const base = path.split("/").pop();
  if (/^Dockerfile/i.test(base)) return "docker";
  return EXT[(base.split(".").pop() || "").toLowerCase()] || "text";
}

export function normalize(s) {
  return s.replace(/\s+/g, "").replace(/'/g, '"').replace(/\x60/g, '"').replace(/[;,]/g, "").replace(/\(\)=>/g, "()=>");
}

export function isFormattingHunk(h) {
  const del = h.lines.filter((l) => l.type === "del").map((l) => l.text);
  const add = h.lines.filter((l) => l.type === "add").map((l) => l.text);
  if (!del.length && !add.length) return true;
  return normalize(del.join("")) === normalize(add.join(""));
}

const DECL = {
  js: [/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\*?\s+([A-Za-z_$][\w$]*)/, /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*(?::[^=]+)?=>/, /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/, /^\s*(?:export\s+)?(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/, /^\s{2,}(?:public\s+|private\s+|protected\s+|static\s+|async\s+)*([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*(?::\s*[^{]+)?\{\s*$/],
  py: [/^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/, /^\s*class\s+([A-Za-z_]\w*)/],
  go: [/^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/, /^type\s+([A-Za-z_]\w*)/],
  rs: [/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)/, /^\s*(?:pub\s+)?(?:struct|enum|trait)\s+([A-Za-z_]\w*)/],
  java: [/^\s*(?:public|private|protected)[\w\s<>,\[\]]*\s([A-Za-z_]\w*)\s*\([^)]*\)\s*(?:throws [\w, ]+)?\{/, /^\s*(?:public\s+)?(?:class|interface|record|enum)\s+([A-Za-z_]\w*)/],
  rb: [/^\s*def\s+(?:self\.)?([A-Za-z_]\w*[?!]?)/, /^\s*class\s+([A-Z]\w*)/],
  sql: [/\b(?:CREATE|ALTER|DROP)\s+(?:TABLE|INDEX|VIEW|FUNCTION)\s+(?:IF\s+(?:NOT\s+)?EXISTS\s+)?["\x60]?([\w.]+)/i],
  prisma: [/^\s*model\s+(\w+)/],
};
DECL.ts = DECL.js; DECL.kt = DECL.java; DECL.cs = DECL.java; DECL.php = [/function\s+([A-Za-z_]\w*)/, /class\s+([A-Za-z_]\w*)/];
const NOT_METHODS = new Set(["if", "for", "while", "switch", "catch", "return", "function", "else", "do", "try", "with"]);

export function declsIn(lines, lang) {
  const out = new Set();
  for (const t of lines) for (const re of DECL[lang] || []) { const m = t.match(re); if (m && !NOT_METHODS.has(m[1])) { out.add(m[1]); break; } }
  return out;
}

export const RISKS = [
  { id: "auth", label: "Auth / session", sev: 3, re: /\b(auth\w*|jwt|bearer|session\w*|passw(or)?d|bcrypt|argon2|oauth|login|logout|permission\w*|roles?|rbac|csrf|cookie\w*|requireAuth|isAdmin)\b/i, check: "Unauthenticated and wrong-role requests still get 401/403; tokens/sessions expire and rotate; no auth bypass on error paths." },
  { id: "sql-destructive", label: "Destructive SQL", sev: 5, re: /\b(DROP\s+(TABLE|COLUMN|INDEX)|TRUNCATE|DELETE\s+FROM\s+\w+\s*;|ALTER\s+TABLE\s+\w+\s+DROP)\b/i, check: "Destructive migration is intentional, backed up, and has a rollback; data in dropped columns is migrated first." },
  { id: "sql", label: "SQL / query", sev: 2, re: /\b(SELECT\s.+\sFROM|INSERT\s+INTO|UPDATE\s+\w+\s+SET|CREATE\s+(TABLE|INDEX)|ALTER\s+TABLE|\.query\(|\.raw\(|\$queryRaw)/i, check: "Queries are parameterised (no string interpolation); new indexes won't lock large tables; migration is reversible." },
  { id: "sql-injection", label: "Possible SQL injection", sev: 5, re: /(\.query|\.raw|\.execute|\$queryRawUnsafe)\s*\(\s*(\x60[^\x60]*\$\{|["'][^"']*["']\s*\+)/, check: "Interpolated values in SQL are replaced with bound parameters." },
  { id: "secrets", label: "Env / secrets", sev: 3, re: /\b(process\.env|os\.environ|getenv|import\.meta\.env|SECRET|API_KEY|PRIVATE_KEY|ACCESS_KEY|\.env\b)/, check: "New env vars are documented, have safe defaults, and no secret values are committed." },
  { id: "exec", label: "Code execution / XSS sink", sev: 4, re: /\b(eval\(|new Function\(|child_process|execSync|exec\(|spawn\(|subprocess\.|os\.system|dangerouslySetInnerHTML|\.innerHTML\s*=)/, check: "No user-controlled input reaches eval/exec/innerHTML." },
  { id: "crypto", label: "Crypto / randomness", sev: 3, re: /\b(createHash|createCipher\w*|md5|sha1|randomBytes|Math\.random\(\)|timingSafeEqual|crypto\.)/, check: "Uses a CSPRNG for tokens, strong hashes for secrets, constant-time comparisons." },
  { id: "suppress", label: "Check suppressed", sev: 2, re: /(eslint-disable|@ts-ignore|@ts-expect-error|# ?noqa|# ?nosec|type:\s*ignore|\/\/ ?nolint)/, addedOnly: true, check: "Every suppressed lint/type error is justified in a comment." },
  { id: "test-skip", label: "Test skipped", sev: 3, re: /\b(it|test|describe)\.(skip|only)\(|\bx(it|describe)\(|@pytest\.mark\.skip|t\.Skip\(/, addedOnly: true, check: "Skipped or focused tests (.skip/.only) are removed before merge." },
  { id: "swallow", label: "Swallowed error", sev: 2, re: /catch\s*(\(\s*\w*\s*\))?\s*\{\s*\}|except(\s+\w+)?:\s*pass\b/, addedOnly: true, check: "Errors are logged or re-thrown, not silently swallowed." },
];
const PATH_RISKS = [
  { id: "deps", label: "Dependencies", sev: 2, re: /(^|\/)(package\.json|requirements[\w.-]*\.txt|pyproject\.toml|go\.mod|Cargo\.toml|Gemfile|composer\.json)$/, check: "New dependencies are trusted, pinned, and licensed appropriately." },
  { id: "ci", label: "CI / infra", sev: 3, re: /(^|\/)(\.github\/workflows\/|Dockerfile|docker-compose|\.gitlab-ci|terraform|k8s|helm)/i, check: "CI/infra changes don't widen permissions or expose secrets." },
  { id: "migration", label: "Migration", sev: 3, re: /(^|\/)(migrations?|alembic|db\/migrate)\//i, check: "Migration runs forward and backward on a copy of production data." },
];

function symbolsInContext(ctx, lang) { return declsIn([ctx], lang); }

export function analyzeFile(f) {
  const lang = langOf(f.path);
  const hunks = f.hunks.map((h) => ({ ...h, formatting: isFormattingHunk(h) }));
  const logic = hunks.filter((h) => !h.formatting);
  const added = logic.flatMap((h) => h.lines.filter((l) => l.type === "add").map((l) => l.text));
  const removed = logic.flatMap((h) => h.lines.filter((l) => l.type === "del").map((l) => l.text));
  const A = declsIn(added, lang), R = declsIn(removed, lang);
  const symAdded = [...A].filter((s) => !R.has(s));
  const symRemoved = [...R].filter((s) => !A.has(s));
  const symModified = new Set([...A].filter((s) => R.has(s)));
  for (const h of logic) {
    for (const s of symbolsInContext(h.context, lang)) if (!A.has(s) && !R.has(s)) symModified.add(s);
    const first = h.lines.findIndex((l) => l.type !== "ctx");
    const before = declsIn(h.lines.slice(0, Math.max(0, first)).map((l) => l.text), lang);
    const lastDecl = [...before].pop();
    if (lastDecl && !A.has(lastDecl) && !R.has(lastDecl)) symModified.add(lastDecl);
  }
  if (f.status === "added") { symAdded.push(...symModified); symModified.clear(); }
  const tags = new Map();
  const bump = (r, n = 1) => { const t = tags.get(r.id) || { id: r.id, label: r.label, sev: r.sev, check: r.check, hits: 0 }; t.hits += n; tags.set(r.id, t); };
  for (const r of lang === "md" || lang === "text" ? [] : RISKS) {
    const pool = r.addedOnly ? added : added.concat(removed);
    const n = pool.filter((t) => r.re.test(t)).length;
    if (n) bump(r, n);
  }
  if (tags.has("sql-destructive")) tags.delete("sql");
  for (const r of PATH_RISKS) if (r.re.test(f.path)) bump(r);
  if (f.status === "deleted" && /test|spec/i.test(f.path)) bump({ id: "tests-removed", label: "Tests removed", sev: 4, check: "Deleted tests are replaced by equivalent coverage." });
  const testDelta = removed.filter((t) => /\b(it|test)\(/.test(t)).length - added.filter((t) => /\b(it|test)\(/.test(t)).length;
  if (testDelta > 0) bump({ id: "tests-removed", label: "Tests removed", sev: 4, check: "Deleted tests are replaced by equivalent coverage." }, testDelta);
  const riskTags = [...tags.values()].sort((a, b) => b.sev - a.sev);
  let score = riskTags.reduce((s, t) => s + t.sev * Math.min(3, t.hits), 0) + Math.min(6, Math.round((added.length + removed.length) / 60));
  const formattingOnly = hunks.length > 0 && logic.length === 0;
  if (!formattingOnly && score === 0 && (added.length + removed.length) > 0) score = 1;
  const logicLines = added.length + removed.length;
  return { ...f, lang, hunks, formattingOnly, logicLines, formattingLines: f.additions + f.deletions - logicLines, symbols: { added: symAdded, removed: symRemoved, modified: [...symModified] }, riskTags, score: formattingOnly ? 0 : score, level: formattingOnly ? "none" : level(score) };
}

export function level(score) { return score >= 14 ? "high" : score >= 6 ? "medium" : score > 0 ? "low" : "none"; }

export function blastRadius(files) {
  const all = files.map((f) => ({ f, text: f.hunks.flatMap((h) => h.lines.map((l) => l.text)).join("\n") }));
  for (const { f } of all) {
    const syms = [...f.symbols.modified, ...f.symbols.removed, ...f.symbols.added].filter((s) => s.length > 3);
    const refs = new Set();
    for (const o of all) if (o.f !== f && syms.some((s) => new RegExp("\\b" + s.replace(/[$]/g, "\\$") + "\\b").test(o.text))) refs.add(o.f.path);
    f.referencedBy = [...refs];
  }
  return files;
}

export function analyze(files) { return blastRadius(files.map(analyzeFile)); }
