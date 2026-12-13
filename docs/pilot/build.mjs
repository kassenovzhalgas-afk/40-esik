#!/usr/bin/env node
// Сборка docs/pilot/curator-memo.pdf (A4: памятка KZ, памятка RU, согласие KZ/RU) из curator-memo.html
// через Google Chrome по CDP — без npm-зависимостей, как презентация. Проверяет, что ни один лист не обрезан,
// ничего не вылезает за поля, картинки загрузились, текст нарисован одним шрифтом (без подмены букв)
// и в PDF столько страниц, сколько листов в HTML. Запуск: node docs/pilot/build.mjs  (Chrome — CHROME=…)
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { platform, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const NAME = process.argv[2] || 'curator-memo'; // node docs/pilot/build.mjs test-kit — комплект тест-раунда
const SRC = join(here, `${NAME}.html`);
const OUT = join(here, `${NAME}.pdf`);
const CHROME = process.env.CHROME || {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  linux: 'google-chrome',
}[platform()];
const PORT = 9300 + Math.floor(Math.random() * 500);
const MM = 96 / 25.4;
const prof = mkdtempSync(join(tmpdir(), 'memo-'));
const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`,
  '--no-first-run', '--no-default-browser-check', '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws; let seq = 0; const waiting = new Map();
const send = (method, params = {}) => new Promise((res) => { const id = ++seq; waiting.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const val = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
let failed = false;
const bad = (msg) => { failed = true; console.log('✗ ' + msg); };

try {
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    await sleep(150);
    try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page'); } catch { /* Chrome ещё стартует */ }
  }
  if (!target) throw new Error('Chrome не ответил: проверьте путь CHROME=' + CHROME);
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } };
  await send('Page.enable'); await send('DOM.enable'); await send('CSS.enable');
  await send('Emulation.setEmulatedMedia', { media: 'print' });
  await send('Page.navigate', { url: pathToFileURL(SRC).href });
  for (let i = 0; i < 80; i++) { await sleep(100); if (await val(`document.readyState === 'complete'`)) break; }
  await val('document.fonts.ready.then(() => true)');

  // Каждый лист: текст над подвалом не наезжает на него и ничего не вылезает за правое поле.
  const pages = await val(`[...document.querySelectorAll('.page')].map((p, i) => {
    const box = p.getBoundingClientRect(), right = box.right - parseFloat(getComputedStyle(p).paddingRight) + 1;
    const body = p.querySelector('.body'); let used = 0;  // .body раздвигает блоки: свободно = высота − сумма блоков
    for (const c of body.children) { const cs = getComputedStyle(c); used += c.offsetHeight + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom); }
    return { n: i + 1, lang: p.lang, scroll: p.scrollHeight - p.clientHeight, free: (body.clientHeight - used) / ${MM},
      blocks: [...body.children].map((c) => (c.className || c.tagName.toLowerCase()) + ' ' + (c.offsetHeight / ${MM}).toFixed(1)
        + (c.classList.contains('cols') || c.classList.contains('today') ? ' [' + [...c.children].map((x) => (x.offsetHeight / ${MM}).toFixed(1)).join(' | ') + ']' : '')),
      wide: [...p.querySelectorAll('*')].filter((el) => el.getBoundingClientRect().right > right).map((el) => el.className || el.tagName) };
  })`);
  for (const p of pages) {
    console.log(`лист ${p.n} (${p.lang}): свободно ${p.free.toFixed(1)} мм` + (process.env.DEBUG ? ` · блоки, мм: ${p.blocks.join(', ')}` : ''));
    if (p.scroll > 0 || p.free < 1.5) bad(`лист ${p.n}: не помещается (за краем ${p.scroll}px, свободно ${p.free.toFixed(1)} мм)`);
    if (p.wide.length) bad(`лист ${p.n}: за правым полем — ${p.wide.join(', ')}`);
  }
  const imgs = await val(`[...document.images].map((i) => [i.getAttribute('src'), i.naturalWidth])`);
  for (const [src, w] of imgs) if (!w) bad('картинка не загрузилась: ' + src);

  // Шрифты, которыми Chrome на самом деле нарисовал текст: второй шрифт = буквы, которых нет в основном.
  const { result: { root } } = await send('DOM.getDocument', { depth: -1 });
  const fonts = new Map();
  const walk = async (node) => {
    if (node.nodeType === 1) {
      const r = await send('CSS.getPlatformFontsForNode', { nodeId: node.nodeId });
      for (const f of r.result?.fonts ?? []) fonts.set(f.familyName, (fonts.get(f.familyName) ?? 0) + f.glyphCount);
    }
    for (const c of node.children ?? []) await walk(c);
  };
  await walk(root);
  console.log('шрифты:', [...fonts].map(([f, n]) => `${f} — ${n} глифов`).join('; '));
  if (fonts.size !== 1) bad('текст нарисован не одним шрифтом — какой-то буквы нет в основном');

  const pdf = await send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true,
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
  if (!pdf.result?.data) throw new Error('printToPDF: ' + JSON.stringify(pdf.error ?? pdf));
  const buf = Buffer.from(pdf.result.data, 'base64');
  writeFileSync(OUT, buf);
  const count = (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  console.log(`PDF: ${OUT} — ${count || '?'} стр., ${(buf.length / 1024).toFixed(0)} КБ`);
  if (count && count !== pages.length) bad(`в PDF ${count} стр., а листов в HTML ${pages.length}`);
} catch (e) {
  failed = true; console.log('✗ ' + e.message);
} finally {
  ws?.close(); proc.kill(); await sleep(300);
  rmSync(prof, { recursive: true, force: true });
}
console.log(failed ? 'Есть ошибки.' : 'Готово: все листы помещаются.');
process.exit(failed ? 1 : 0);
