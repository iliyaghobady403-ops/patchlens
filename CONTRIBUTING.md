# Contributing to patchlens

Thanks for helping make patchlens better! patchlens is an X-ray for huge (AI-generated) git diffs.

## Ground rules
- **Zero backend, zero tracking.** Everything must run 100% in the browser. No network calls, analytics, or CDNs.
- **Zero build step.** Plain ES modules in `src/`, served as-is by GitHub Pages. No bundlers.
- **No runtime dependencies.** `playwright-core` is the only dev dependency (UI smoke test).

## Develop
~~~bash
git clone https://github.com/iliyaghobady403-ops/patchlens.git
cd patchlens
npm install          # dev-only: playwright-core for the UI smoke test
npm start            # http://localhost:4173
npm test             # unit tests + headless Chrome smoke test (set CHROME_PATH if needed)
~~~

## Layout
- `src/core/` — pure, DOM-free logic (parsers, analyzers). **Every change here needs a unit test** in `test/unit.test.js`.
- `src/ui/` — the studio (vanilla JS + CSS).
- `bin/` — the Node CLI and zero-dependency static server.
- `tools/screenshot.js` — regenerates `docs/screenshots/*.png`.

## Pull requests
1. Fork and create a branch: `git checkout -b feat/my-change`.
2. Keep PRs focused; add/adjust tests; run `npm test`.
3. If the UI changes, run `npm run screenshot` and include the updated PNGs.
4. Describe the *why* in the PR description.

Bug reports with a minimal (redacted!) input file are hugely appreciated. Please never attach real secrets or private logs.

Created by [@qyyur](https://t.me/qyyur).
