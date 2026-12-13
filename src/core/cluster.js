// Groups files into logical change clusters a reviewer can reason about.
const RULES = [
  { id: "formatting", name: "Formatting-only noise", icon: "✨", test: (f) => f.formattingOnly, desc: "Whitespace, quotes, semicolons and re-wrapping only — no logic changed." },
  { id: "tests", name: "Test suite", icon: "🧪", test: (f) => /(^|\/)(tests?|__tests__|specs?|e2e)\/|\.(test|spec)\.\w+$|_test\.(go|py)$|(^|\/)test_\w+\.py$/.test(f.path), desc: "Added, changed or removed tests." },
  { id: "database", name: "Database migration", icon: "🗄️", test: (f) => /(^|\/)(migrations?|alembic|db\/migrate|prisma)\/|\.sql$|(^|\/)schema\.(prisma|rb|sql)$|(^|\/)(models?|entities)\//i.test(f.path), desc: "Schema, migration and data-model changes." },
  { id: "config", name: "Config, CI & dependencies", icon: "⚙️", test: (f) => /(^|\/)(package(-lock)?\.json|yarn\.lock|pnpm-lock\.yaml|tsconfig[\w.]*\.json|[\w.-]+\.config\.\w+|\.github\/|Dockerfile|docker-compose[\w.-]*|\.env[\w.]*|requirements[\w.-]*\.txt|pyproject\.toml|go\.(mod|sum)|Cargo\.(toml|lock)|Makefile)$|(^|\/)\.github\//.test(f.path), desc: "Build, CI, dependency and environment configuration." },
  { id: "auth", name: "Auth middleware rewrite", icon: "🔐", test: (f) => /(^|\/)(auth\w*|middleware|session\w*|security|login|jwt|oauth|permissions?)(\/|\.|$)|\/(auth|session|jwt)\w*\.\w+$/i.test(f.path), desc: "Authentication, session and middleware logic." },
  { id: "routes", name: "API route handlers", icon: "🛣️", test: (f) => /(^|\/)(routes?|api|controllers?|handlers?|endpoints?|views|pages\/api|app\/api)\//.test(f.path), desc: "HTTP endpoints and request handlers." },
  { id: "ui", name: "UI components", icon: "🎨", test: (f) => /\.(tsx|jsx|vue|svelte|css|scss)$|(^|\/)components?\//.test(f.path), desc: "Front-end components and styles." },
  { id: "docs", name: "Docs", icon: "📝", test: (f) => /\.(md|mdx|rst|txt)$|(^|\/)docs\//i.test(f.path), desc: "Documentation only." },
];

const LEVEL_RANK = { high: 3, medium: 2, low: 1, none: 0 };

function titleCase(s) { return s.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()); }

export function clusterFiles(files) {
  const map = new Map();
  for (const f of files) {
    let r = RULES.find((x) => x.test(f));
    let key, name, icon, desc;
    if (r) ({ id: key, name, icon, desc } = r);
    else {
      const segs = f.path.split("/");
      const srcLike = /^(src|lib|app|pkg|internal|packages)$/.test(segs[0]);
      const dir = segs.length > 2 && srcLike ? segs[1] : segs.length === 2 && srcLike ? segs[1].replace(/\.\w+$/, "") : segs.length > 1 ? segs[0] : "root";
      key = "dir:" + dir; name = titleCase(dir) + " module"; icon = "📦"; desc = "Changes under " + dir + "/.";
    }
    if (!map.has(key)) map.set(key, { id: key, name, icon, desc, files: [] });
    map.get(key).files.push(f);
  }
  const clusters = [...map.values()].map((c) => {
    const additions = c.files.reduce((s, f) => s + f.additions, 0), deletions = c.files.reduce((s, f) => s + f.deletions, 0);
    const score = c.files.reduce((s, f) => s + f.score, 0);
    const tags = new Map();
    for (const f of c.files) for (const t of f.riskTags) { const x = tags.get(t.id) || { ...t, hits: 0, files: [] }; x.hits += t.hits; x.files.push(f.path); tags.set(t.id, x); }
    const symbols = { added: c.files.flatMap((f) => f.symbols.added), removed: c.files.flatMap((f) => f.symbols.removed), modified: c.files.flatMap((f) => f.symbols.modified) };
    const blast = new Set(c.files.flatMap((f) => f.referencedBy || []).filter((p) => !c.files.some((g) => g.path === p)));
    const lvl = c.files.reduce((m, f) => (LEVEL_RANK[f.level] > LEVEL_RANK[m] ? f.level : m), "none");
    return { ...c, additions, deletions, score, level: lvl, riskTags: [...tags.values()].sort((a, b) => b.sev - a.sev), symbols, blastRadius: [...blast], formatting: c.id === "formatting" };
  });
  return clusters.sort((a, b) => (a.formatting - b.formatting) || (LEVEL_RANK[b.level] - LEVEL_RANK[a.level]) || (b.score - a.score) || (b.additions + b.deletions - a.additions - a.deletions));
}

export function summary(files, clusters) {
  const add = files.reduce((s, f) => s + f.additions, 0), del = files.reduce((s, f) => s + f.deletions, 0);
  const noise = files.reduce((s, f) => s + f.formattingLines, 0);
  return { files: files.length, additions: add, deletions: del, lines: add + del, noiseLines: noise, noiseShare: add + del ? noise / (add + del) : 0, clusters: clusters.length, high: clusters.filter((c) => c.level === "high").length, symbols: files.reduce((s, f) => s + f.symbols.added.length + f.symbols.removed.length + f.symbols.modified.length, 0) };
}
