// Tiny Cmd/Ctrl+K command palette + toast + shortcut help. No dependencies.
export function toast(msg) {
  let t = document.querySelector(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = msg; t.classList.add("show");
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 1800);
}

export function download(name, text, type = "text/plain") {
  const blob = text instanceof Blob ? text : new Blob([text], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  toast("Downloaded " + name);
}

export async function copy(text, what = "Copied") {
  try { await navigator.clipboard.writeText(text); toast(what + " to clipboard"); }
  catch { const ta = document.createElement("textarea"); ta.value = text; document.body.append(ta); ta.select(); document.execCommand("copy"); ta.remove(); toast(what + " to clipboard"); }
}

export function fuzzy(q, s) {
  q = q.toLowerCase(); s = s.toLowerCase();
  let i = 0; for (const ch of s) if (ch === q[i]) i++;
  return i === q.length;
}

export function palette(getCommands) {
  const dlg = document.createElement("dialog");
  dlg.className = "palette";
  dlg.innerHTML = '<input placeholder="Type a command…" aria-label="Command"><ul role="listbox"></ul>';
  document.body.append(dlg);
  const input = dlg.querySelector("input"), ul = dlg.querySelector("ul");
  let items = [], sel = 0;
  const render = () => {
    items = getCommands().filter((c) => fuzzy(input.value, c.name));
    sel = Math.min(sel, Math.max(0, items.length - 1));
    ul.innerHTML = items.map((c, i) => '<li role="option" data-i="' + i + '" aria-selected="' + (i === sel) + '"><span>' + c.name + "</span><span>" + (c.hint || "") + "</span></li>").join("") || '<li><span class="dim">No commands</span></li>';
  };
  const run = (i) => { const c = items[i]; if (!c) return; dlg.close(); c.run(); };
  input.addEventListener("input", () => { sel = 0; render(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { sel = Math.min(items.length - 1, sel + 1); render(); e.preventDefault(); }
    if (e.key === "ArrowUp") { sel = Math.max(0, sel - 1); render(); e.preventDefault(); }
    if (e.key === "Enter") { run(sel); e.preventDefault(); }
  });
  ul.addEventListener("click", (e) => { const li = e.target.closest("li[data-i]"); if (li) run(+li.dataset.i); });
  return { open() { input.value = ""; sel = 0; render(); dlg.showModal(); input.focus(); }, el: dlg };
}

export function helpDialog(rows) {
  const dlg = document.createElement("dialog");
  dlg.className = "help";
  dlg.innerHTML = '<div class="panel-head">Keyboard shortcuts<span class="spacer"></span><button class="btn sm ghost" data-close>Esc</button></div><table>' + rows.map(([k, d]) => "<tr><td>" + k.split(" ").map((x) => "<kbd>" + x + "</kbd>").join(" ") + "</td><td>" + d + "</td></tr>").join("") + "</table>";
  dlg.querySelector("[data-close]").onclick = () => dlg.close();
  document.body.append(dlg);
  return dlg;
}

export function isTyping(e) {
  const t = e.target;
  return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
}

export function initTheme(key) {
  const saved = localStorage.getItem(key);
  document.documentElement.dataset.theme = saved || "dark";
  return () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next; localStorage.setItem(key, next);
  };
}

export function onDropFile(handler) {
  const ov = document.createElement("div");
  ov.className = "drop"; ov.innerHTML = "<div>Drop a file to analyze it locally — nothing is uploaded</div>";
  document.body.append(ov);
  let depth = 0;
  addEventListener("dragenter", (e) => { e.preventDefault(); depth++; ov.classList.add("show"); });
  addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; ov.classList.remove("show"); } });
  addEventListener("dragover", (e) => e.preventDefault());
  addEventListener("drop", async (e) => {
    e.preventDefault(); depth = 0; ov.classList.remove("show");
    const f = e.dataTransfer?.files?.[0]; if (f) handler(f.name, await f.text());
  });
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
