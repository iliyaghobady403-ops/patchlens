import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createServer, listen } from "../bin/serve.js";
import { findChrome } from "./find-chrome.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const chrome = findChrome();

test("UI renders the AI-PR sample with zero console errors; clusters, noise toggle, views and palette work", { skip: !chrome && !process.env.CI ? "no Chrome found (set CHROME_PATH)" : false, timeout: 60000 }, async () => {
  const { chromium } = await import("playwright-core");
  const server = createServer(ROOT); const port = await listen(server);
  const browser = await chromium.launch({ executablePath: chrome, args: ["--no-sandbox"] });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("http://127.0.0.1:" + port + "/", { waitUntil: "networkidle" });
    await page.waitForSelector(".cl");
    assert.equal(await page.locator(".cl").count(), 4, "formatting cluster hidden by default");
    assert.equal(await page.locator("#strip .seg2").count(), 5);
    assert.match(await page.textContent("#stats"), /5 clusters/);
    assert.match(await page.textContent(".cl.sel"), /Auth middleware rewrite/);
    assert.ok((await page.locator("table.diff tr").count()) > 20);
    await page.keyboard.press("f");
    assert.equal(await page.locator(".cl").count(), 5);
    await page.keyboard.press("ArrowDown");
    assert.match(await page.textContent("#sthead"), /Test suite/);
    await page.keyboard.press("s");
    assert.equal(await page.getAttribute("#vunified", "aria-pressed"), "true");
    await page.keyboard.press("]");
    assert.equal(await page.locator(".tab.cur").count(), 1);
    await page.fill("#q", "billing");
    assert.equal(await page.locator(".cl").count(), 1);
    await page.keyboard.press("Escape");
    await page.keyboard.press("3");
    await page.waitForFunction(() => window.__patchlens.preset === "python");
    assert.match(await page.textContent("#clusters"), /Reports module/);
    await page.keyboard.press("Control+k");
    assert.ok(await page.isVisible("dialog.palette[open]"));
    await page.keyboard.press("Escape");
    assert.match(await page.textContent("footer"), /Built by @qyyur/);
  } finally { await browser.close(); server.close(); }
  assert.deepEqual(errors, []);
});
