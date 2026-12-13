// Tiny, safe syntax highlighter (HTML-escaped tokens). Good enough for diffs.
const KW = new Set("import export from default function return const let var if else for while do switch case break continue new class extends implements interface type enum async await try catch finally throw typeof instanceof in of this super null undefined true false def lambda pass yield with as elif None True False self fn pub struct impl mut use mod match func package go defer chan map select SELECT FROM WHERE INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE ALTER ADD DROP COLUMN INDEX PRIMARY KEY REFERENCES NOT NULL DEFAULT UNIQUE ON CONSTRAINT FOREIGN BEGIN COMMIT IF EXISTS TIMESTAMPTZ TEXT UUID BOOLEAN INTEGER".split(" "));
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const RE = /(\/\/.*$|#(?![!{]).*$|--\s.*$|\/\*.*?\*\/)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\x60(?:[^\x60\\]|\\.)*\x60)|(\b\d[\d_.]*\b)|([A-Za-z_$][\w$]*)(?=\s*\()|([A-Za-z_$][\w$]*)/g;

export function highlight(line, lang = "text") {
  if (lang === "text" || lang === "md") return esc(line);
  let out = "", last = 0, m;
  RE.lastIndex = 0;
  while ((m = RE.exec(line))) {
    out += esc(line.slice(last, m.index));
    const [t, com, str, num, fn, id] = m;
    if (com && (lang !== "js" && lang !== "ts" || !com.startsWith("#")) && (lang === "sql" || !com.startsWith("--"))) out += '<span class="hl-c">' + esc(t) + "</span>";
    else if (com) out += esc(t);
    else if (str) out += '<span class="hl-s">' + esc(t) + "</span>";
    else if (num) out += '<span class="hl-n">' + esc(t) + "</span>";
    else if (fn) out += KW.has(fn) ? '<span class="hl-k">' + esc(t) + "</span>" : '<span class="hl-f">' + esc(t) + "</span>";
    else if (id) out += KW.has(id) ? '<span class="hl-k">' + esc(t) + "</span>" : esc(t);
    last = m.index + t.length;
    if (t.length === 0) RE.lastIndex++;
  }
  return out + esc(line.slice(last));
}

// Common prefix/suffix based intra-line change markers for paired -/+ lines.
export function intraline(a, b) {
  let p = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0; while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  return { a: [p, a.length - s], b: [p, b.length - s] };
}
