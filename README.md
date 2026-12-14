<div align="center">

# patchlens

**X-ray for massive AI-generated diffs.** Turn a 900-line PR into 5 clusters you can actually review.

Free, open-source, 100% client-side visual debugger & structural change map for `git diff⟩ output and `.patch⟩ files.

[![CI](https://github.com/iliyaghobady403-ops/patchlens/actions/workflows/ci.yml/badge.svg)](https://github.com/iliyaghobady403-ops/patchlens/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-a78bfa.svg)](LICENSE)
[![Live Demo](https://img.shields.io/badge/live%20demo-open%20in%20browser-a78bfa?logo=googlechrome&logoColor=white)](https://iliyaghobady403-ops.github.io/patchlens/)
[![Zero Backend](https://img.shields.io/badge/zero%20backend-100%25%20local-18181b)](#privacy)
[![No dependencies](https://img.shields.io/badge/runtime%20deps-0-18181b)](package.json)

### [▶ Try the live demo →](https://iliyaghobady403-ops.github.io/patchlens/)

<sub>No sign-up, no GitHub login, no upload. Paste a diff and it never leaves your browser.</sub>

<img src="docs/screenshots/hero.png" alt="patchlens clustering a 921-line AI-generated pull request into auth, migration, routes, tests and formatting-noise clusters with risk badges" width="100%">

</div>

> The bundled demo is a realistic 921-line AI-generated PR ("replace JWT with rotating server sessions"). patchlens instantly splits it into **5 logical clusters**, shows that **59% of the changed lines are formatting-only noise**, and flags a **destructive migration**, an **interpolated SQL query** and a **skipped test**: the three things a tired reviewer misses.

Created by [@qyyur](https://t.me/qyyur).

## Why patchlens?

Agents like Claude Code, Codex, Cursor and Copilot happily produce 1,000-line PRs that mix a real auth rewrite with a formatter run, a migration and a dozen test tweaks. GitHub shows that as an alphabetical wall of files. patchlens shows you **what actually changed, where the risk is, and what to check**, in the order you should review it.

**Free, open-source alternative to** scrolling GitHub's "Files changed" tab, paid AI review bots that upload your code, and ad-filled online diff checkers.

## Features

- 🧩 **Logical change clusters**: Auth & middleware, Database migration, API route handlers, Config/CI/deps, UI, Docs, Tests, per-module fallback, and ✨ **Formatting-only noise**, sorted by risk.
- 🧹 **Hide formatting noise**: per-hunk detection of quote, semicolon, trailing-comma, indentation and re-wrap-only changes. Toggle with `f⟩, or export a **logic-only .patch**.
- 🗺️ **Structural change map**: functions, classes, types and SQL tables **added / modified / removed** (JS/TS, Python, Go, Rust, Java/Kotlin/C#, Ruby, PHP, SQL, Prisma).
- 🚨 **Risk badges with review checks**: auth/session, destructive SQL, possible SQL injection, env/secrets, exec/XSS sinks, crypto, skipped/removed tests, suppressed lint, swallowed errors, deps, CI and migrations.
- 💥 **Blast radius**: which other changed files reference the symbols this cluster touched.
- 🔍 **Split / unified inspector** with syntax highlighting and intra-line change marks.
- 📤 **1-click exports**: per-cluster **sub-patch**, logic-only patch, **Markdown PR review checklist**, JSON report.
- 📋 **Paste anywhere** (⌘V), drag & drop `.patch⟩/`.diff⟩, or open a file. Handles renames, binaries, new/deleted files and plain `diff -u⟩.
- ⌨️ **Keyboard-first** with a `⌘K⟩ command palette. Dark (default) and light themes.
- 🖥️ **CLI + CI gate**: `git diff main | patchlens analyze - --fail-on high⟩.

| Database migration cluster | Unified view | Light theme |
|---|---|---|
| ![migration](docs/screenshots/migration.png) | ![unified](docs/screenshots/routes-unified.png) | ![light](docs/screenshots/light.png) |

## patchlens vs. alternatives

| | **patchlens** | GitHub "Files changed" | diff2html / delta / difftastic | AI review bots |
|---|:-:|:-:|:-:|:-:|
| Groups files into logical clusters | ✅ | ❌ alphabetical | ❌ | partly |
| Hides formatting-only hunks (not just whitespace) | ✅ | whitespace only | difftastic: syntax-aware | ❌ |
| Risk badges (auth, SQL, secrets, exec, tests) | ✅ | ❌ | ❌ | ✅ |
| Blast radius across changed files | ✅ | ❌ | ❌ | partly |
| Export sub-patches & logic-only patch | ✅ | ❌ | ❌ | ❌ |
| Markdown review checklist | ✅ | ❌ | ❌ | comments |
| Works offline, code never uploaded | ✅ | ❌ | ✅ | ❌ |
| Deterministic, free, open source | ✅ | ✅ | ✅ | ❌ usually paid |

## Quick start

**Browser (1 second):** open **https://iliyaghobady403-ops.github.io/patchlens/**, then paste `git diff⟩ output (⌘V) or drop a `.patch⟩.

~~~bash
git diff main...HEAD | pbcopy              # macOS   (Linux: | xclip -sel clip, Windows: | clip)
gh pr diff 123 > pr.patch                  # any GitHub PR
curl -L https://github.com/OWNER/REPO/pull/123.diff > pr.diff
~~~

**Local studio (Node 20+):**

~~~bash
npx github:iliyaghobady403-ops/patchlens                 # opens http://localhost:4174
~~~

**Terminal & CI:**

~~~bash
git diff main | npx github:iliyaghobady403-ops/patchlens analyze -                   # cluster + risk report
npx github:iliyaghobady403-ops/patchlens analyze pr.patch --md > REVIEW.md           # review checklist
npx github:iliyaghobady403-ops/patchlens analyze pr.patch --logic-only > logic.patch # strip formatting noise
git diff origin/main | npx github:iliyaghobady403-ops/patchlens analyze - --fail-on high   # CI gate
npx github:iliyaghobady403-ops/patchlens demo
~~~

## Keyboard shortcuts

| Key | Action |
|---|---|
| `/⟩ | Filter files & symbols |
| `1⟩ `2⟩ `3⟩ | Load the AI-PR / bugfix / risky-Python samples |
| `↑⟩ `↓⟩ or `k⟩ `j⟩ | Previous / next cluster |
| `[⟩ `]⟩ | Previous / next file in the cluster |
| `f⟩ | Hide / show formatting noise |
| `s⟩ | Split / unified view |
| `e⟩ | Export the review checklist |
| `⌘V⟩ / `Ctrl+V⟩ | Paste a git diff anywhere |
| `t⟩ | Toggle dark / light |
| `⌘K⟩ / `Ctrl+K⟩ | Command palette |
| `?⟩ | Shortcut help |

## FAQ

**How do I review a huge AI-generated pull request?**
Paste the diff into patchlens. Review clusters top-down (highest risk first), tick the generated checks, skip the formatting-noise cluster, and export the checklist into the PR description.

**How do I hide formatting changes in a git diff?**
patchlens marks hunks whose only changes are whitespace, quotes, semicolons, trailing commas or line wrapping. Toggle **Hide formatting noise** (`f⟩), or run `patchlens analyze pr.patch --logic-only⟩ to get a patch without them.

**Can I split a big patch into smaller patches?**
Yes. Select a cluster and click **Cluster .patch**. Each sub-patch is a valid unified diff you can `git apply⟩ on its own.

**Does it upload my code?**
No. patchlens is a static page with zero network requests after load, and it works offline.

**Is the risk detection AI?**
No. It uses deterministic, explainable heuristics (patterns + paths), so the same diff always gives the same result. Use it to focus a human review, not to replace one.

## Privacy

Everything runs in your browser. No analytics, no cookies, no CDNs, no backend. The CLI only reads the diff you pass.

## Development

~~~bash
npm install   # dev-only: playwright-core
npm test      # 11 unit tests + headless Chrome UI smoke test
npm run screenshot
~~~

Architecture: `src/core/⟩ (diff parser, LCS differ, analyzer, clusterer, exports, highlighter) · `src/ui/⟩ (vanilla ES modules + CSS) · `bin/⟩ (CLI + static server). See [CONTRIBUTING.md](CONTRIBUTING.md).

## Contributing

PRs welcome, especially new languages for symbol extraction, smarter clustering rules, and risk patterns (with tests!). See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © 2026 · Created by [@qyyur](https://t.me/qyyur) · ⭐ Star the repo if patchlens made a PR review bearable!
