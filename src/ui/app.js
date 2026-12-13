import { parseDiff } from "../core/parse.js";
import { analyze } from "../core/analyze.js";
import { clusterFiles, summary } from "../core/cluster.js";
import { subPatch, logicPatch, reviewChecklist, reportJSON } from "../core/export.js";
import { highlight, intraline } from "../core/highlight.js";
import { PRESETS } from "../core/sample.js";
import { toast, download, copy, palette, helpDialog, isTyping, initTheme, onDropFile, esc } from "./kit.js";

const $ = (s) => document.querySelector(s);
const S = { files: [], clusters: [], sum: null, name: "", preset: null, cl: 0, file: 0, hideNoise: true, split: true, q: "", expanded: new Set() };

function load(text, name, preset = null) {
  const files = analyze(parseDiff(text));
  if (!files.length) { toast("No diff found in " + name); return; }
  S.files = files; S.clusters = clusterFiles(files); S.sum = summary(files, S.clusters); S.name = name; S.preset = preset; S.cl = 0; S.file = 0; S.expanded = new Set();
  if (preset) history.replaceState(null, "", "#" + preset);
  render();
}

const visibleClusters = () => S.clusters.filter((c) => !(S.hideNoise && c.formatting)).filter((c) => !S.q || c.name.toLowerCase().includes(S.q) || c.files.some(matchFile));
const matchFile = (f) => !S.q || f.path.toLowerCase().includes(S.q) || [...f.symbols.added, ...f.symbols.modified, ...f.symbols.removed].some((s) => s.toLowerCase().includes(S.q));
const curCluster = () => visibleClusters()[S.cl] || visibleClusters()[0];
const lvBadge = (l) => '<span class="badge ' + ({ high: "bad", medium: "warn", low: "info", none: "dim" })[l] + '">' + (l === "none" ? "no risk" : l) + "</span>";

function render() { renderPresets(); renderStats(); renderStrip(); renderClusters(); renderStruct(); renderDiff(); }

function renderPresets() { $("#presets").innerHTML = PRESETS.map((p) => '<button data-p="' + p.id + '" aria-pressed="' + (S.preset === p.id) + '">' + esc(p.name) + "<kbd>" + p.key + "</kbd></button>").join(""); }

function renderStats() {
  const s = S.sum; const logic = s.lines - s.noiseLines;
  $("#stats").innerHTML =
    '<div class="stat"><div class="k">Diff size</div><div class="v">' + s.lines.toLocaleString() + ' <small>lines · ' + s.files + ' files</small></div><div class="s"><span class="add">+' + s.additions + '</span> <span class="del">−' + s.deletions + "</span> · " + esc(S.name) + "</div></div>" +
    '<div class="stat"><div class="k">Real logic vs. formatting noise</div><div class="v">' + logic.toLocaleString() + ' <small>logic lines · ' + Math.round(s.noiseShare * 100) + "% noise</small></div><div class=\"bar\"><i style=\"width:" + (100 - s.noiseShare * 100).toFixed(1) + '%"></i></div></div>' +
    '<div class="stat"><div class="k">Change clusters</div><div class="v">' + s.clusters + ' <small>clusters · <span style="color:var(--bad)">' + s.high + " high-risk</span></small></div><div class=\"s\">review in order: highest risk first</div></div>" +
    '<div class="stat"><div class="k">Symbols touched</div><div class="v">' + s.symbols + ' <small>functions / types / tables</small></div><div class="s">' + S.files.filter((f) => f.referencedBy?.length).length + " files with cross-file blast radius</div></div>";
  $("#footstat").textContent = "Review " + logic + " lines instead of " + s.lines + " (−" + Math.round(s.noiseShare * 100) + "%)";
}

function renderStrip() {
  const total = S.clusters.reduce((a, c) => a + c.additions + c.deletions, 0) || 1;
  const vis = visibleClusters(); const cur = curCluster();
  $("#strip").innerHTML = S.clusters.map((c) => {
    const w = ((c.additions + c.deletions) / total) * 100;
    const hidden = S.hideNoise && c.formatting;
    return '<div role="listitem" class="seg2 ' + (c.formatting ? "noise" : "lv-" + c.level) + (c === cur ? " sel" : "") + '" style="flex:' + Math.max(w, 4) + ' 1 0" data-cid="' + c.id + '" title="' + esc(c.name) + " — " + (c.additions + c.deletions) + ' lines">' + c.icon + " " + esc(c.name) + " · " + Math.round(w) + "%" + (hidden ? " (hidden)" : "") + "</div>";
  }).join("");
  $("#clsub").textContent = vis.length + " of " + S.clusters.length;
}

function renderClusters() {
  const vis = visibleClusters(); const cur = curCluster();
  $("#clusters").innerHTML = vis.map((c, i) => {
    const tags = c.riskTags.slice(0, 4).map((t) => '<span class="chip">' + esc(t.label) + "</span>").join("") + (c.riskTags.length > 4 ? '<span class="chip">+' + (c.riskTags.length - 4) + "</span>" : "");
    const files = c === cur ? '<div class="files">' + c.files.filter(matchFile).map((f) => '<div data-file="' + c.files.indexOf(f) + '" class="' + (c.files.indexOf(f) === S.file ? "cur" : "") + '"><span>' + esc(f.path) + '</span><span class="add">+' + f.additions + '</span><span class="del">−' + f.deletions + "</span></div>").join("") + "</div>" : "";
    return '<div class="cl' + (c === cur ? " sel" : "") + '" data-ci="' + i + '"><div class="h"><span>' + c.icon + '</span><span class="nm">' + esc(c.name) + "</span>" + lvBadge(c.level) + '</div><div class="m"><span>' + c.files.length + " file" + (c.files.length > 1 ? "s" : "") + '</span><span class="add">+' + c.additions + '</span><span class="del">−' + c.deletions + "</span>" + (c.blastRadius.length ? "<span>💥 blast radius " + c.blastRadius.length + "</span>" : "") + '</div><div class="tags">' + (c.formatting ? '<span class="chip">safe to skim</span>' : tags) + "</div>" + files + "</div>";
  }).join("") || '<div class="empty">No clusters match</div>';
}

function renderStruct() {
  const c = curCluster(); if (!c) { $("#struct").innerHTML = ""; return; }
  $("#sthead").innerHTML = c.icon + " " + esc(c.name) + ' <span class="sub">' + esc(c.desc) + '</span><span class="spacer"></span>' + lvBadge(c.level) + ' <span class="chip">score ' + c.score + "</span>";
  const syms = (arr, cls, sign) => arr.map((s) => '<span class="sym ' + cls + '">' + sign + esc(s) + "</span>").join("");
  const symHtml = syms(c.symbols.added, "a", "+") + syms(c.symbols.modified, "m", "~") + syms(c.symbols.removed, "r", "");
  const checks = (c.formatting ? ['<li><input type="checkbox"><span><b>Formatting only</b>: whitespace/quotes/semicolons — confirm the formatter change is intended.</span></li>'] : []).concat(c.riskTags.map((t) => '<li><input type="checkbox"><span><b>' + esc(t.label) + "</b> <span class=\"badge " + (t.sev >= 4 ? "bad" : t.sev >= 3 ? "warn" : "info") + '">' + t.hits + "×</span> " + esc(t.check) + "</span></li>"));
  if (!checks.length) checks.push('<li><input type="checkbox"><span><b>Logic</b>: no risky patterns detected — review behaviour and tests.</span></li>');
  $("#struct").innerHTML = '<div><h4>Symbols</h4><div class="syms">' + (symHtml || '<span class="sub" style="color:var(--dim)">No declarations changed</span>') + '</div><h4>Blast radius</h4><div class="syms">' + (c.blastRadius.length ? c.blastRadius.map((p) => '<span class="sym">' + esc(p) + "</span>").join("") : '<span style="color:var(--dim)">Self-contained — no other changed file references these symbols</span>') + '</div></div><div><h4>Review checklist</h4><ul class="checks">' + checks.join("") + "</ul></div>";
}

function lineHtml(text, lang, range) {
  if (!range || range[0] >= range[1]) return highlight(text, lang);
  return highlight(text.slice(0, range[0]), lang) + "<mark>" + highlight(text.slice(range[0], range[1]), lang) + "</mark>" + highlight(text.slice(range[1]), lang);
}

function renderDiff() {
  const c = curCluster(); if (!c) { $("#diff").innerHTML = ""; $("#tabs").innerHTML = ""; return; }
  if (S.file >= c.files.length) S.file = 0;
  $("#tabs").innerHTML = c.files.map((f, i) => '<button class="tab' + (i === S.file ? " cur" : "") + '" data-tab="' + i + '">' + esc(f.path.split("/").pop()) + (f.status !== "modified" ? " · " + f.status : "") + "</button>").join("");
  const f = c.files[S.file];
  let rows = "";
  const split = S.split && f.status !== "added" && f.status !== "deleted";
  const cols = split ? 6 : 4;
  if (f.binary) rows = '<tr class="fmt"><td colspan="' + cols + '">Binary file</td></tr>';
  f.hunks.forEach((h, hi) => {
    const key = f.path + "#" + hi;
    if (h.formatting && S.hideNoise && !S.expanded.has(key)) { rows += '<tr class="fmt" data-expand="' + esc(key) + '"><td colspan="' + cols + '">✨ Formatting-only hunk (' + h.lines.filter((l) => l.type !== "ctx").length + " lines: quotes / semicolons / whitespace) — click to expand</td></tr>"; return; }
    rows += '<tr class="hunk"><td colspan="' + cols + '">@@ -' + h.oldStart + "," + h.oldLines + " +" + h.newStart + "," + h.newLines + " @@ " + esc(h.context) + (h.formatting ? "  · formatting only" : "") + "</td></tr>";
    if (!split) {
      for (const l of h.lines) rows += '<tr class="' + (l.type === "ctx" ? "" : l.type) + '"><td class="n">' + (l.oldNo ?? "") + '</td><td class="n">' + (l.newNo ?? "") + '</td><td class="s">' + (l.type === "add" ? "+" : l.type === "del" ? "−" : "") + "</td><td>" + highlight(l.text, f.lang) + "</td></tr>";
    } else {
      const L = h.lines; let i = 0;
      while (i < L.length) {
        if (L[i].type === "ctx") { const l = L[i++]; const t = highlight(l.text, f.lang); rows += '<tr><td class="n">' + l.oldNo + '</td><td class="s"></td><td>' + t + '</td><td class="n">' + l.newNo + '</td><td class="s"></td><td>' + t + "</td></tr>"; continue; }
        const dels = [], adds = [];
        while (i < L.length && L[i].type === "del") dels.push(L[i++]);
        while (i < L.length && L[i].type === "add") adds.push(L[i++]);
        for (let k = 0; k < Math.max(dels.length, adds.length); k++) {
          const d = dels[k], a = adds[k]; const r = d && a ? intraline(d.text, a.text) : null;
          rows += "<tr>" + (d ? '<td class="n cd">' + d.oldNo + '</td><td class="s cd del">−</td><td class="cd">' + lineHtml(d.text, f.lang, r?.a) + "</td>" : '<td class="n"></td><td class="s"></td><td></td>') + (a ? '<td class="n ca">' + a.newNo + '</td><td class="s ca add">+</td><td class="ca">' + lineHtml(a.text, f.lang, r?.b) + "</td>" : '<td class="n"></td><td class="s"></td><td></td>') + "</tr>";
        }
      }
    }
  });
  const colgroup = split ? '<colgroup><col style="width:46px"><col style="width:18px"><col><col style="width:46px"><col style="width:18px"><col></colgroup>' : '<colgroup><col style="width:46px"><col style="width:46px"><col style="width:18px"><col></colgroup>';
  const tags = f.riskTags.map((t) => '<span class="chip">' + esc(t.label) + " ×" + t.hits + "</span>").join(" ");
  $("#diff").innerHTML = '<div style="display:flex;gap:8px;align-items:center;padding:8px 12px;border-bottom:1px solid var(--border);font:12px var(--mono)"><b>' + esc(f.path) + '</b><span class="chip">' + f.status + '</span><span class="chip">' + f.lang + "</span>" + lvBadge(f.level) + tags + '<span class="spacer"></span><span class="add">+' + f.additions + '</span><span class="del">−' + f.deletions + '</span></div><table class="diff">' + colgroup + rows + "</table>";
}

function selectCluster(i) { const n = visibleClusters().length; if (!n) return; S.cl = (i + n) % n; S.file = 0; render(); }
function selectFile(i) { const c = curCluster(); if (!c) return; S.file = (i + c.files.length) % c.files.length; renderClusters(); renderDiff(); }
function setNoise(v) { const cur = curCluster(); S.hideNoise = v; $("#noise").checked = v; const vis = visibleClusters(); S.cl = Math.max(0, vis.indexOf(cur)); render(); toast(v ? "Formatting noise hidden" : "Showing formatting noise"); }
function setSplit(v) { S.split = v; $("#vsplit").setAttribute("aria-pressed", v); $("#vunified").setAttribute("aria-pressed", !v); renderDiff(); }

function doExport(kind) {
  const base = (S.name || "diff").replace(/\.(patch|diff|txt)$/, "");
  const c = curCluster();
  if (kind === "sub" && c) download(base + "." + c.id.replace(/\W+/g, "-") + ".patch", subPatch(c.files), "text/x-diff");
  if (kind === "logic") download(base + ".logic-only.patch", logicPatch(S.files), "text/x-diff");
  if (kind === "md") { const md = reviewChecklist(S.clusters, S.sum); copy(md, "Review checklist copied"); download(base + ".review.md", md, "text/markdown"); }
  if (kind === "json") download(base + ".patchlens.json", reportJSON(S.files, S.clusters, S.sum), "application/json");
}
function loadPreset(id) { const p = PRESETS.find((x) => x.id === id) || PRESETS[0]; load(p.make(), p.file, p.id); }
const toggleTheme = initTheme("patchlens-theme");

$("#presets").onclick = (e) => { const b = e.target.closest("[data-p]"); if (b) loadPreset(b.dataset.p); };
$("#noise").onchange = (e) => setNoise(e.target.checked);
$("#vsplit").onclick = () => setSplit(true); $("#vunified").onclick = () => setSplit(false);
$("#q").oninput = (e) => { S.q = e.target.value.trim().toLowerCase(); S.cl = 0; render(); };
$("#clusters").onclick = (e) => { const fl = e.target.closest("[data-file]"); if (fl) return selectFile(+fl.dataset.file); const c = e.target.closest("[data-ci]"); if (c) selectCluster(+c.dataset.ci); };
$("#strip").onclick = (e) => { const s = e.target.closest("[data-cid]"); if (!s) return; const c = S.clusters.find((x) => x.id === s.dataset.cid); if (c.formatting && S.hideNoise) setNoise(false); selectCluster(visibleClusters().indexOf(c)); };
$("#tabs").onclick = (e) => { const t = e.target.closest("[data-tab]"); if (t) selectFile(+t.dataset.tab); };
$("#diff").onclick = (e) => { const x = e.target.closest("[data-expand]"); if (x) { S.expanded.add(x.dataset.expand); renderDiff(); } };
document.querySelectorAll("[data-export]").forEach((b) => (b.onclick = () => doExport(b.dataset.export)));
$("#theme").onclick = toggleTheme;
$("#open").onclick = () => $("#file").click();
$("#file").onchange = async (e) => { const f = e.target.files[0]; if (f) load(await f.text(), f.name); e.target.value = ""; };
$("#paste").onclick = () => $("#pastedlg").showModal();
$("#pastego").onclick = () => { const t = $("#pastetext").value; if (t.trim()) { $("#pastedlg").close(); load(t, "pasted.diff"); } };
onDropFile((name, text) => load(text, name));
addEventListener("paste", (e) => { if (isTyping(e) || document.querySelector("dialog[open]")) return; const t = e.clipboardData?.getData("text"); if (t && /^(diff --git|--- |@@ )/m.test(t)) { load(t, "clipboard.diff"); toast("Analyzed pasted diff"); } });

const help = helpDialog([["/", "Filter files & symbols"], ["1 2 3", "Load sample diffs"], ["↑ ↓ / j k", "Previous / next cluster"], ["[ ]", "Previous / next file in cluster"], ["f", "Hide / show formatting noise"], ["s", "Split / unified view"], ["e", "Export review checklist"], ["⌘V Ctrl+V", "Paste a git diff anywhere"], ["t", "Toggle theme"], ["⌘K Ctrl+K", "Command palette"], ["Esc", "Clear filter"], ["?", "This help"]]);
const pal = palette(() => [
  ...PRESETS.map((p) => ({ name: "Load sample: " + p.name, hint: p.key, run: () => loadPreset(p.id) })),
  ...S.clusters.map((c) => ({ name: "Go to cluster: " + c.name, hint: c.level, run: () => { if (c.formatting && S.hideNoise) setNoise(false); selectCluster(visibleClusters().indexOf(c)); } })),
  { name: "Toggle formatting noise", hint: "f", run: () => setNoise(!S.hideNoise) }, { name: "Toggle split / unified", hint: "s", run: () => setSplit(!S.split) },
  { name: "Export review checklist (Markdown)", hint: "e", run: () => doExport("md") }, { name: "Download cluster sub-patch", run: () => doExport("sub") },
  { name: "Download logic-only patch", run: () => doExport("logic") }, { name: "Download JSON report", run: () => doExport("json") },
  { name: "Open .patch / .diff file…", run: () => $("#file").click() }, { name: "Paste git diff…", run: () => $("#pastedlg").showModal() }, { name: "Toggle theme", hint: "t", run: toggleTheme },
]);
$("#cmdk").onclick = () => pal.open();
addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); pal.open(); return; }
  if (e.key === "Escape" && !document.querySelector("dialog[open]")) { $("#q").value = ""; S.q = ""; if (isTyping(e)) e.target.blur(); render(); return; }
  if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
  const p = PRESETS.find((x) => x.key === e.key); if (p) return loadPreset(p.id);
  const k = e.key;
  if (k === "/") { e.preventDefault(); $("#q").focus(); }
  else if (k === "ArrowDown" || k === "j") { e.preventDefault(); selectCluster(S.cl + 1); }
  else if (k === "ArrowUp" || k === "k") { e.preventDefault(); selectCluster(S.cl - 1); }
  else if (k === "]") selectFile(S.file + 1);
  else if (k === "[") selectFile(S.file - 1);
  else if (k === "f") setNoise(!S.hideNoise);
  else if (k === "s") setSplit(!S.split);
  else if (k === "e") doExport("md");
  else if (k === "t") toggleTheme();
  else if (k === "?") help.showModal();
});

loadPreset((location.hash || "#ai-pr").slice(1));
window.__patchlens = S;
