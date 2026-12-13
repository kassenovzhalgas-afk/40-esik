#!/usr/bin/env node
// Сборка docs/presentation.pdf из docs/presentation/presentation.html через Google Chrome по CDP — без npm-зависимостей.
//   node docs/presentation/tools/build.mjs
// Перед печатью проверяет вёрстку: поля, наезды блоков, переполнение, разорванные слова, висячие предлоги,
// контраст, шрифты (только PT Sans), кадры приложения; печатает список мест «нужно: …». После — факты самого PDF.
// На Mac дополнительно: swift docs/presentation/tools/pdf_render.swift docs/presentation.pdf <папка> — отрисовка страниц,
// swift docs/presentation/tools/qr_decode.swift <png> — проверка QR, swift docs/presentation/tools/pdf_text.swift — текстовый слой.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { platform, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'presentation.html');
const OUT = process.env.OUT ?? join(ROOT, '..', 'presentation.pdf');
const CHROME = process.env.CHROME ?? {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  linux: 'google-chrome',
}[platform()];
const SLIDES = 10;

const PORT = 9400 + Math.floor(Math.random() * 400);
const prof = mkdtempSync(join(tmpdir(), '40esik-deck-'));
const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, '--no-first-run',
  '--no-default-browser-check', '--hide-scrollbars', '--force-color-profile=srgb', '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws; let id = 0; const pend = new Map();
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => {
  const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description ?? 'eval failed');
  return m.result?.result?.value;
};

// Проверка вёрстки внутри страницы.
const AUDIT = String.raw`(() => {
  const SHORT = new Set('в во на с со к ко у о об от до по за из без для при про над под и а но не ни что как или уже все это их его её ей'.split(' '));
  const PUN = /^[—–·:;,.!?«»"()\-−%₸№$]+$/u;
  const rgb = (c) => (c.match(/[\d.]+/g) || []).slice(0, 4).map(Number);
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length === 3 || (c.length === 4 && c[3] > 0.5)) return c.slice(0, 3); } return [246, 244, 239]; };
  const hit = (a, b) => a.x < b.r - 1 && b.x < a.r - 1 && a.y < b.b - 1 && b.y < a.b - 1;
  const res = [];
  document.querySelectorAll('.slide').forEach((s, i) => {
    const sr = s.getBoundingClientRect();
    const rel = (r) => ({ x: Math.round(r.left - sr.left), y: Math.round(r.top - sr.top), r: Math.round(r.right - sr.left), b: Math.round(r.bottom - sr.top) });
    const issues = []; let words = 0;
    // блоки верхнего уровня: поля и наезды
    const blocks = [...s.children].map((el) => ({ el, b: rel(el.getBoundingClientRect()), foot: el.classList.contains('foot'),
      name: (el.className || el.tagName.toLowerCase()) + ' «' + el.textContent.trim().replace(/\s+/g, ' ').slice(0, 26) + '»' }));
    for (const k of blocks) {
      const minY = k.foot ? 990 : 80, maxY = k.foot ? 1050 : 990;
      if (k.b.x < 100 || k.b.r > 1820 || k.b.y < minY || k.b.b > maxY) issues.push('вне полей: ' + k.name + ' ' + JSON.stringify(k.b));
    }
    for (let a = 0; a < blocks.length; a++) for (let c = a + 1; c < blocks.length; c++) {
      if (s.id === 's1' && blocks[a].el.classList.contains('phone') && blocks[c].el.classList.contains('phone')) continue; // два телефона внахлёст — задумано
      if (hit(blocks[a].b, blocks[c].b)) issues.push('наезжает: ' + blocks[a].name + ' × ' + blocks[c].name);
    }
    // переполнение блоков с заданным размером
    s.querySelectorAll('.phone').forEach((ph) => { const img = ph.querySelector('img').getBoundingClientRect(); const r = ph.getBoundingClientRect();
      if (img.bottom < r.bottom - 9 - 1) issues.push('пустота внизу кадра: ' + ph.querySelector('img').getAttribute('src')); });
    s.querySelectorAll('.card, .band, .chain > div, td, p, h1, h2, li').forEach((el) => {
      if (el.scrollHeight > el.clientHeight + 2 && getComputedStyle(el).overflow !== 'visible') issues.push('не влезает по высоте: «' + el.textContent.trim().slice(0, 30) + '»');
      if (el.scrollWidth > el.clientWidth + 2) issues.push('не влезает по ширине: «' + el.textContent.trim().slice(0, 30) + '»');
    });
    s.querySelectorAll('.card[style*="height"]').forEach((el) => { const last = [...el.children].pop(); if (last && last.getBoundingClientRect().bottom > el.getBoundingClientRect().bottom - 20) issues.push('текст у края карточки: «' + el.textContent.trim().slice(0, 30) + '»'); });
    // текст: слова, разрывы, висячие короткие слова, контраст
    const tw = document.createTreeWalker(s, NodeFilter.SHOW_TEXT); const toks = [];
    for (let n; (n = tw.nextNode());) {
      const el = n.parentElement; if (el.closest('script, style, svg')) continue;
      const re = /[^\s\u00a0]+/g; let m; const v = n.nodeValue;
      while ((m = re.exec(v))) {
        if (!PUN.test(m[0])) words++;
        const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
        const rr = [...r.getClientRects()].filter((x) => x.width > 0); if (!rr.length) continue;
        if (rr.length > 1 && Math.abs(rr[0].top - rr[rr.length - 1].top) > 4) issues.push('слово разорвано: ' + m[0]);
        toks.push({ w: m[0], el, top: rr[0].top, bot: rr[0].bottom, right: rr[rr.length - 1].right });
      }
      const cs = getComputedStyle(el); const k = ratio(rgb(cs.color), bgOf(el)); const px = parseFloat(cs.fontSize); const bold = +cs.fontWeight >= 700;
      const need = px >= 24 || (bold && px >= 18.6) ? 3 : 4.5;
      if (v.trim() && k < need) issues.push('контраст ' + k.toFixed(2) + ' при ' + px + ' px: «' + v.trim().slice(0, 24) + '»');
      if (v.trim() && px < 22) issues.push('мелко (' + px + ' px): «' + v.trim().slice(0, 24) + '»');
    }
    for (let t = 0; t < toks.length - 1; t++) {
      const a = toks[t], b = toks[t + 1];
      const sameBlock = a.el.closest('p, li, td, h1, h2, div') === b.el.closest('p, li, td, h1, h2, div');
      if (sameBlock && b.top >= a.bot - 2) {
        const last = a.w.split('\u00a0').pop().toLowerCase().replace(/[^а-яёa-z-]/giu, '');
        if (SHORT.has(last)) issues.push('висит «' + a.w + '» в конце строки');
        if (/^[—–]$/.test(b.w)) issues.push('тире в начале строки после «' + a.w + '»');
      }
    }
    // заголовок без хвоста из 1–2 слов на последней строке
    s.querySelectorAll('h1').forEach((h) => {
      const ws = toks.filter((t) => t.el.closest('h1') === h && !t.el.closest('.door')); const lastTop = ws.length ? ws[ws.length - 1].top : 0;
      const tail = ws.filter((t) => Math.abs(t.top - lastTop) < 4).length;
      if (ws.length && Math.abs(ws[0].top - lastTop) > 4 && tail <= 2) issues.push('хвост заголовка: ' + tail + ' сл. на последней строке');
    });
    // flex-контейнер с голым текстом дробит его на отдельные элементы (span становится отдельным блоком)
    s.querySelectorAll('*').forEach((el) => {
      const d = getComputedStyle(el).display; if (!/flex|grid/.test(d) || el.classList.contains('tl') || el.classList.contains('door')) return; // в «двери» одна цифра — так задумано
      if ([...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) issues.push('голый текст во flex/grid: «' + el.textContent.trim().slice(0, 30) + '»');
    });
    const needs = [...s.querySelectorAll('.need')].map((n) => n.textContent.trim());
    res.push({ slide: i + 1, words, issues, needs });
  });
  const imgs = [...document.images].map((im) => ({ src: im.getAttribute('src'), ok: im.complete && im.naturalWidth === 780 && im.naturalHeight === 1688 }));
  const links = [...document.querySelectorAll('a[href]')].map((a) => a.href);
  return { slides: res, count: document.querySelectorAll('.slide').length, badImages: imgs.filter((x) => !x.ok), images: imgs.length, links };
})()`;

function pdfFacts(buf) {
  const s = buf.toString('latin1');
  return {
    pages: new Set([...s.matchAll(/(\d+) 0 obj\s*<<(?:(?!endobj)[\s\S])*?\/Type\s*\/Page(?![s\w])/g)].map((m) => m[1])).size,
    boxes: [...new Set([...s.matchAll(/\/MediaBox\s*\[\s*([-\d.\s]+)\]/g)].map((m) => m[1].trim().replace(/\s+/g, ' ')))],
    fonts: [...new Set([...s.matchAll(/\/BaseFont\s*\/([^\s/<>[\]()]+)/g)].map((m) => m[1]))],
    fontFiles: (s.match(/\/FontFile[23]?(?=[\s/<])/g) || []).length,
    type3: (s.match(/\/Subtype\s*\/Type3/g) || []).length,
    uris: [...new Set([...s.matchAll(/\/URI\s*\(([^)]*)\)/g)].map((m) => m[1]))],
  };
}

try {
  let page;
  for (let i = 0; i < 120 && !page; i++) {
    try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); } catch { /* ждём */ }
    if (!page) await sleep(150);
  }
  if (!page) throw new Error('Chrome не ответил: проверьте путь CHROME=' + CHROME);
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } };
  for (const m of ['Page.enable', 'DOM.enable', 'CSS.enable']) await send(m);
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { media: 'print' });
  await send('Page.navigate', { url: pathToFileURL(SRC).href });
  for (let i = 0; i < 100 && (await ev('document.readyState').catch(() => '')) !== 'complete'; i++) await sleep(100);
  await ev('document.fonts.ready.then(() => Promise.all([...document.images].map((i) => i.decode().catch(() => null)))).then(() => true)');
  await sleep(300);

  // Шрифты, которыми Chrome на самом деле нарисовал текст.
  await ev(`document.querySelectorAll('.slide').forEach((s, i) => s.querySelectorAll('p, h1, h2, li, td, th, span, b, a, div').forEach((e, k) => e.setAttribute('data-aid', (i + 1) + '/' + k))); true`);
  const doc = await send('DOM.getDocument', { depth: -1 });
  const q = await send('DOM.querySelectorAll', { nodeId: doc.result.root.nodeId, selector: '[data-aid]' });
  const used = new Map(); const odd = new Set();
  for (const nodeId of q.result.nodeIds) {
    const f = await send('CSS.getPlatformFontsForNode', { nodeId });
    for (const x of f.result?.fonts ?? []) {
      const key = `${x.familyName} (${x.postScriptName})`;
      used.set(key, (used.get(key) ?? 0) + x.glyphCount);
      if (!/^PT Sans( Narrow)?$/.test(x.familyName)) {
        const t = await send('DOM.resolveNode', { nodeId });
        const txt = await send('Runtime.callFunctionOn', { objectId: t.result.object.objectId, functionDeclaration: 'function(){return this.closest(".slide").id + ": " + this.textContent.trim().slice(0,40)}', returnByValue: true });
        odd.add(`${key} в «${txt.result.result.value}»`);
      }
    }
  }
  await ev(`document.querySelectorAll('[data-aid]').forEach((e) => e.removeAttribute('data-aid')); true`);

  const a = await ev(AUDIT);
  let bad = 0;
  console.log(`Слайдов: ${a.count}${a.count !== SLIDES ? ' ✗ нужно ' + SLIDES : ''}`);
  if (a.count !== SLIDES) bad++;
  for (const s of a.slides) {
    if (s.issues.length) bad++;
    console.log(`${String(s.slide).padStart(2)} | ${String(s.words).padStart(3)} слов | ${s.issues.join('; ') || 'ок'}`);
  }
  console.log('Шрифты:', [...used].map(([k, v]) => `${k} — ${v} глифов`).join('; '));
  if (odd.size) { bad++; console.log('Замены шрифта:\n  ' + [...odd].join('\n  ')); }
  console.log('Кадры:', a.images, a.badImages.length ? 'НЕ ЗАГРУЗИЛИСЬ: ' + JSON.stringify(a.badImages) : 'все 780 × 1688');
  if (a.badImages.length) bad++;
  const needs = a.slides.flatMap((s) => s.needs.map((n) => `слайд ${s.slide}: ${n}`));
  console.log(needs.length ? `Места «нужно» (${needs.length}):\n  ` + needs.join('\n  ') : 'Мест «нужно» нет');

  // PDF: страница 1920 × 1080 pt = 2560 × 1440 CSS px. Вёрстку 1920 × 1080 px увеличиваем CSS zoom 4/3, а не параметром scale:
  // так области ссылок совпадают с текстом и QR. Размер листа задаёт @page (иначе Chrome центрирует страницу на бумаге).
  await send('Emulation.clearDeviceMetricsOverride');
  await ev(`document.head.insertAdjacentHTML('beforeend', '<style id="pdf-size">@page { size: 1920pt 1080pt; margin: 0 } html { zoom: ' + 4 / 3 + ' } html, body { background: #f6f4ef }</style>'); true`);
  const pdf = await send('Page.printToPDF', { paperWidth: 1920 / 72, paperHeight: 1080 / 72, scale: 1, marginTop: 0, marginBottom: 0,
    marginLeft: 0, marginRight: 0, printBackground: true, preferCSSPageSize: true, displayHeaderFooter: false });
  if (!pdf.result?.data) throw new Error('printToPDF: ' + JSON.stringify(pdf.error ?? pdf));
  const buf = Buffer.from(pdf.result.data, 'base64');
  writeFileSync(OUT, buf);
  const f = pdfFacts(buf);
  console.log(`PDF: ${OUT}\n  ${(buf.length / 1048576).toFixed(2)} МиБ, страниц ${f.pages}, MediaBox ${f.boxes.join(' / ')}`);
  console.log(`  шрифты (${f.fonts.length}, встроенных файлов ${f.fontFiles}, Type3 ${f.type3}): ${f.fonts.join(', ')}`);
  console.log(`  ссылки: ${f.uris.join(' | ') || 'нет'}`);
  if (f.pages !== SLIDES) { console.log(`  ✗ страниц не ${SLIDES}`); bad++; }
  if (f.boxes.length !== 1 || f.boxes[0] !== '0 0 1920 1080') { console.log('  ✗ размер страницы не 1920 × 1080 pt'); bad++; }
  if (bad) { console.log(`ИТОГ: замечаний — ${bad}`); process.exitCode = 1; } else console.log('ИТОГ: вёрстка и PDF без замечаний');
} catch (e) {
  console.error('ОШИБКА:', e.message); process.exitCode = 2;
} finally {
  try { ws?.close(); } catch { /* закрыт */ }
  proc.kill(); await sleep(300); rmSync(prof, { recursive: true, force: true });
}
