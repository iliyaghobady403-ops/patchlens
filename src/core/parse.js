// Unified diff / git diff / .patch parser. Handles renames, new/deleted files, binary
// files, mode changes, "\ No newline at end of file" and plain "diff -u" output.
export function parseDiff(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const files = [];
  let f = null, h = null, remOld = 0, remNew = 0, oldNo = 0, newNo = 0;
  const strip = (p) => p.replace(/\t.*$/, "").replace(/^"|"$/g, "").replace(/^[ab]\//, "");
  const start = () => { f = { oldPath: null, newPath: null, status: "modified", binary: false, hunks: [], additions: 0, deletions: 0, raw: [], sawMinus: false }; files.push(f); h = null; remOld = remNew = 0; };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (h && (remOld > 0 || remNew > 0)) {
      const c = l[0];
      if (c === "+" ) { h.lines.push({ type: "add", text: l.slice(1), newNo: newNo++ }); f.additions++; remNew--; f.raw.push(l); continue; }
      if (c === "-") { h.lines.push({ type: "del", text: l.slice(1), oldNo: oldNo++ }); f.deletions++; remOld--; f.raw.push(l); continue; }
      if (c === " " || (l === "" && i < lines.length - 1)) { h.lines.push({ type: "ctx", text: l.slice(1), oldNo: oldNo++, newNo: newNo++ }); remOld--; remNew--; f.raw.push(l); continue; }
      if (c === "\\") { const last = h.lines[h.lines.length - 1]; if (last) last.noEol = true; f.raw.push(l); continue; }
      h = null; remOld = remNew = 0; // malformed hunk: fall through to header parsing
    }
    if (h && l[0] === "\\") { const last = h.lines[h.lines.length - 1]; if (last) last.noEol = true; f.raw.push(l); continue; }
    let m;
    if (l.startsWith("diff --git ")) {
      start(); f.raw.push(l);
      if ((m = l.match(/^diff --git "?a\/(.+?)"? "?b\/(.+?)"?$/))) { f.oldPath = m[1]; f.newPath = m[2]; }
      continue;
    }
    if (l.startsWith("--- ") && lines[i + 1]?.startsWith("+++ ")) {
      if (!f || f.hunks.length || f.sawMinus) start();
      f.sawMinus = true; f.raw.push(l);
      const p = l.slice(4); if (p.startsWith("/dev/null")) f.status = "added"; else f.oldPath = strip(p);
      continue;
    }
    if (!f) continue;
    if (l.startsWith("+++ ")) { f.raw.push(l); const p = l.slice(4); if (p.startsWith("/dev/null")) f.status = "deleted"; else f.newPath = strip(p); continue; }
    if ((m = l.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/))) {
      h = { oldStart: +m[1], oldLines: m[2] == null ? 1 : +m[2], newStart: +m[3], newLines: m[4] == null ? 1 : +m[4], context: m[5] || "", lines: [] };
      f.hunks.push(h); oldNo = h.oldStart; newNo = h.newStart; remOld = h.oldLines; remNew = h.newLines; f.raw.push(l); continue;
    }
    if (f.hunks.length && !h && !/^(new|deleted|old|index|similarity|rename|copy|Binary|GIT binary)/.test(l)) continue; // trailing junk (e.g. email signature)
    f.raw.push(l);
    if (l.startsWith("new file mode")) f.status = "added";
    else if (l.startsWith("deleted file mode")) f.status = "deleted";
    else if ((m = l.match(/^rename from (.+)$/))) { f.oldPath = m[1]; f.status = "renamed"; }
    else if ((m = l.match(/^rename to (.+)$/))) { f.newPath = m[1]; f.status = "renamed"; }
    else if ((m = l.match(/^similarity index (\d+)%/))) f.similarity = +m[1];
    else if (l.startsWith("Binary files ") || l === "GIT binary patch") f.binary = true;
  }
  for (const x of files) {
    x.path = x.status === "deleted" ? x.oldPath : x.newPath || x.oldPath;
    if (x.status === "modified" && x.oldPath && x.newPath && x.oldPath !== x.newPath) x.status = "renamed";
    while (x.raw.length && x.raw[x.raw.length - 1] === "") x.raw.pop();
    x.rawText = x.raw.join("\n") + "\n";
    delete x.raw; delete x.sawMinus;
  }
  return files.filter((x) => x.path);
}

// Minimal LCS line diff -> unified git diff text (used for samples, tests and "compare" mode).
export function makeDiff(path, a, b, { context = 3, status } = {}) {
  const A = a ? a.split("\n") : [], B = b ? b.split("\n") : [];
  const n = A.length, m = B.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops = []; let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { ops.push([" ", A[i], i, j]); i++; j++; }
    else if (i < n && (j >= m || dp[i + 1][j] >= dp[i][j + 1])) { ops.push(["-", A[i], i, j]); i++; }
    else { ops.push(["+", B[j], i, j]); j++; }
  }
  const st = status || (!a ? "added" : !b ? "deleted" : "modified");
  const out = ["diff --git a/" + path + " b/" + path];
  if (st === "added") out.push("new file mode 100644");
  if (st === "deleted") out.push("deleted file mode 100644");
  out.push("index " + (st === "added" ? "0000000" : "3f2a1c4") + ".." + (st === "deleted" ? "0000000" : "9b8e7d6") + (st === "modified" ? " 100644" : ""));
  out.push("--- " + (st === "added" ? "/dev/null" : "a/" + path));
  out.push("+++ " + (st === "deleted" ? "/dev/null" : "b/" + path));
  const ch = ops.map((o, k) => (o[0] !== " " ? k : -1)).filter((k) => k >= 0);
  const groups = [];
  for (const k of ch) { const g = groups[groups.length - 1]; if (g && k - g[1] <= context * 2 + 1) g[1] = k; else groups.push([k, k]); }
  for (const [s0, e0] of groups) {
    const s = Math.max(0, s0 - context), e = Math.min(ops.length, e0 + context + 1);
    const chunk = ops.slice(s, e);
    const oL = chunk.filter((o) => o[0] !== "+").length, nL = chunk.filter((o) => o[0] !== "-").length;
    const oS = oL ? chunk.find((o) => o[0] !== "+")[2] + 1 : chunk[0][2];
    const nS = nL ? chunk.find((o) => o[0] !== "-")[3] + 1 : chunk[0][3];
    let fn = ""; for (let q = (chunk[0][2] || 0) - 1; q >= 0; q--) if (/^\S.*\b(function|def|class|func|fn)\b/.test(A[q] || "")) { fn = " " + A[q].trim().slice(0, 60); break; }
    out.push("@@ -" + oS + "," + oL + " +" + nS + "," + nL + " @@" + fn);
    for (const o of chunk) out.push(o[0] + o[1]);
  }
  return out.join("\n") + "\n";
}
