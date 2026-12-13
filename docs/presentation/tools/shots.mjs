// Кадры для презентации — настоящие экраны демо-класса (тестовые данные), снятые Chrome по CDP.
//   node docs/presentation/tools/shots.mjs [адрес приложения]   (по умолчанию — живая версия)
// Телефон 390 × 844, плотность 2 → PNG 780 × 1688 в docs/presentation/assets/. Для каждого кадра печатается видимый текст.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.argv[2] ?? 'https://kassenovzhalgas-afk.github.io/40-esik/app/';
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const PORT = 9500 + Math.floor(Math.random() * 300);
const prof = mkdtempSync(join(tmpdir(), '40esik-shots-'));
const proc = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${prof}`, '--no-first-run', '--hide-scrollbars', '--force-color-profile=srgb', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws; let id = 0; const pend = new Map();
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => {
  const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description ?? expression.slice(0, 80));
  return m.result?.result?.value;
};
const go = async (hash) => { await ev(`location.hash = ${JSON.stringify(hash)}`); await sleep(1000); };
const click = async (sel) => { const r = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`); await sleep(900); if (!r) throw new Error('нет элемента ' + sel); };
// прокрутить так, чтобы элемент оказался сразу под шапкой
const scrollTo = async (sel) => { await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('нет ${sel}'); e.scrollIntoView({ block: 'start' }); const h = document.querySelector('header')?.getBoundingClientRect().height || 0; const sc = (n) => { for (let p = n.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight) return p; } return document.scrollingElement; }; const c = sc(e); c.scrollTop -= (c === document.scrollingElement ? h + 8 : 8); return true; })()`); await sleep(400); };
// Что реально видно: верхний элемент в точках по вертикали (оверлеи учитываются) → «y: текст», для кадрирования.
const PROFILE = `(() => { const rows = []; let last = '';
  for (let y = 2; y < innerHeight; y += 22) { const el = document.elementFromPoint(120, y); if (!el) continue;
    const box = el.closest('p, h1, h2, h3, h4, button, a, label, li, td, tr, .tag, .num, .prof, header, form, [id], [class]') || el;
    const t = ((box.innerText || box.value || '').trim().split('\\n')[0] || '[' + box.tagName.toLowerCase() + '.' + (box.className || '') + ']').slice(0, 60);
    if (t !== last) { rows.push(y + ': ' + t); last = t; } }
  return rows; })()`;
const profiles = {};
const shot = async (name) => {
  await sleep(300);
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(OUT, name + '.png'), Buffer.from(r.result.data, 'base64'));
  profiles[name] = await ev(PROFILE);
  console.log(`${name}.png\n  ${profiles[name].join('\n  ')}`);
};

try {
  let page;
  for (let i = 0; i < 120 && !page; i++) { try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); } catch {} if (!page) await sleep(150); }
  ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } };
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: BASE + '#/demo/student' }); await sleep(2500);
  for (const lng of ['kz', 'ru']) {
    await ev(`localStorage.setItem('lang', '${lng}')`); await send('Page.reload'); await sleep(2500);
    await go('#/demo/student'); await click('[data-a="demo_reset"]'); await sleep(600);
    await ev('scrollTo(0, 0)'); await shot(`map-${lng}`);
  }
  // русская версия: весь сценарий
  await ev(`[...document.querySelectorAll('[data-a="open_card"]')].find((x) => (x.querySelector('.num')?.innerText || '').replace(/\\s/g, '').endsWith('2')).click()`); await sleep(900);
  await shot('card-ru');
  await scrollTo('.numbers'); await shot('numbers-ru');
  await scrollTo('[data-a="request"][data-offer="talk"]');
  await click('[data-a="request"][data-offer="talk"]'); await sleep(300); await shot('request-ru');
  await go('#/demo/parent'); await ev(`document.querySelector('form[data-a="propose"]').requestSubmit()`); await sleep(1200);
  await go('#/demo/teacher'); await ev('scrollTo(0, 0)'); await shot('teacher-ru');
  await click('[data-a="m_confirm"]');
  await go('#/demo/parent'); await click('[data-a="reveal"]');
  const code = await ev(`(document.querySelector('[id^="code-"]')?.innerText.match(/\\b\\d{4}\\b/) || [''])[0]`);
  await scrollTo('[id^="code-"]'); await shot('code-ru');
  await go('#/demo/me');
  await ev(`(() => { const f = document.querySelector('form[data-a="code"]'); f.code.value = '${code}'; f.requestSubmit(); })()`); await sleep(1300);
  await ev('scrollTo(0, 0)'); await shot('confirmed-ru');
  await go('#/demo/parent/new'); await ev('scrollTo(0, 0)'); await shot('parent-form-ru');
  writeFileSync(join(OUT, 'shots.json'), JSON.stringify(profiles, null, 1));
} catch (e) { console.error('ОШИБКА:', e.message); process.exitCode = 1; }
finally { try { ws?.close(); } catch {} proc.kill(); await sleep(300); rmSync(prof, { recursive: true, force: true }); }
