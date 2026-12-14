#!/usr/bin/env node
// patchlens CLI — open the studio, or analyze a diff in your terminal / CI.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { spawn } from "node:child_process";
import { createServer, listen } from "./serve.js";
import { parseDiff } from "../src/core/parse.js";
import { analyze } from "../src/core/analyze.js";
import { clusterFiles, summary } from "../src/core/cluster.js";
import { reviewChecklist, reportJSON, logicPatch } from "../src/core/export.js";
// Friendly errors instead of stack traces (missing files, bad JSON).
const fail = (e) => { console.error("patchlens: " + (e && e.code === "ENOENT" ? "file not found: " + e.path : e && e.code === "EISDIR" ? "expected a file, got a directory" : (e && e.message) || String(e))); process.exit(2); };
process.on("uncaughtException", fail);
process.on("unhandledRejection", fail);


const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (n) => args.includes("--" + n);
const opt = (n, d) => { const i = args.indexOf("--" + n); return i >= 0 ? args[i + 1] : d; };
const HELP = "patchlens — X-ray for huge (AI-generated) git diffs\n\nUsage:\n  patchlens                         open the studio at http://localhost:4174\n  patchlens serve [--port N] [--no-open]\n  git diff main | patchlens analyze -        cluster + risk report in the terminal\n  patchlens analyze <file.patch> [--json | --md | --logic-only] [--fail-on high|medium|low]\n  patchlens demo                    analyze the bundled 900-line AI-generated PR\n\nBuilt by @qyyur — https://t.me/qyyur";
const RANK = { none: 0, low: 1, medium: 2, high: 3 };
const color = (c, s) => (process.stdout.isTTY && !flag("no-color") ? "\x1b[" + c + "m" + s + "\x1b[0m" : s);
const LV = { high: (s) => color("31;1", s), medium: (s) => color("33", s), low: (s) => color("35", s), none: (s) => color("2", s) };

async function readInput(p) {
  if (p === "-") { const chunks = []; for await (const c of process.stdin) chunks.push(c); return Buffer.concat(chunks).toString("utf8"); }
  return readFile(p, "utf8");
}

async function serve() {
  const port = await listen(createServer(ROOT), +opt("port", 4174), opt("host", "127.0.0.1"));
  const url = "http://localhost:" + port + "/";
  console.log("patchlens studio running at " + url + "  (Ctrl+C to stop)");
  if (!flag("no-open")) { const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open"; try { spawn(cmd, process.platform === "win32" ? ["/c", "start", url] : [url], { stdio: "ignore", detached: true }).on("error", () => {}).unref(); } catch {} }
}

function run(text) {
  const files = analyze(parseDiff(text));
  const clusters = clusterFiles(files); const sum = summary(files, clusters);
  if (flag("json")) console.log(reportJSON(files, clusters, sum));
  else if (flag("md")) console.log(reviewChecklist(clusters, sum));
  else if (flag("logic-only")) process.stdout.write(logicPatch(files));
  else {
    console.log("\n  " + sum.files + " files  +" + sum.additions + " −" + sum.deletions + "  ·  " + sum.clusters + " clusters  ·  " + Math.round(sum.noiseShare * 100) + "% formatting noise (" + sum.noiseLines + " lines you can skip)\n");
    for (const c of clusters) {
      console.log("  " + c.icon + "  " + c.name.padEnd(28) + LV[c.level](c.level.toUpperCase().padEnd(7)) + ("+" + c.additions + " −" + c.deletions).padStart(12) + "  " + c.files.length + " file(s)");
      for (const t of c.riskTags) console.log("       • " + t.label + " ×" + t.hits + "  " + color("2", t.check));
      if (c.blastRadius.length) console.log("       • blast radius: " + c.blastRadius.join(", "));
    }
    console.log("\n  Open the interactive studio: npx github:iliyaghobady403-ops/patchlens\n");
  }
  const fail = opt("fail-on");
  if (fail && clusters.some((c) => RANK[c.level] >= RANK[fail])) { console.error("patchlens: found clusters at or above '" + fail + "' risk"); process.exit(1); }
}

const [cmd, a1] = args;
if (flag("help") || cmd === "-h" || cmd === "help") console.log(HELP);
else if (!cmd || cmd === "serve" || (cmd.startsWith("--") && cmd !== "--")) await serve();
else if (cmd === "analyze" && a1) run(await readInput(a1));
else if (cmd === "demo") { const { aiPrDiff } = await import("../src/core/sample.js"); run(aiPrDiff()); }
else { console.log(HELP); process.exit(2); }
