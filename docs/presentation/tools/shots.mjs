// Кадры для презентации — настоящие экраны демо-класса (тестовые данные), снятые Chrome по CDP.
//   node docs/presentation/tools/shots.mjs [адрес приложения]   (по умолчанию — живая версия)
// Телефон 390 × 844, плотность 2 → PNG 780 × 1688 в docs/presentation/assets/. Для каждого кадра печатается видимый текст.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { platform, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.argv[2] ?? 'https://kassenovzhalgas-afk.github.io/40-esik/app/';
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const PORT = 9500 + Math.floor(Math.random() * 300);
const prof = mkdtempSync(join(tmpdir(), '40esik-shots-'));
const CHROME = process.env.CHROME ?? {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  linux: 'google-chrome',
}[platform()];
const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`,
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
// Что реально видно, с точными границами — по ним выбирают кадр (--y) в presentation.html:
//   «верх–низ: текст» — блок со своим текстом; «▭ верх–низ: тег.класс» — плашка со своим фоном шире 300 px.
// Перекрытое оверлеем или нижней панелью не попадает: проверка elementFromPoint в середине блока.
const PROFILE = `(() => {
  const H = innerHeight, out = [];
  const seen = (el, r) => { const y = (Math.max(r.top, 0) + Math.min(r.bottom, H)) / 2, x = r.left + Math.min(r.width / 2, 24);
    const hit = document.elementFromPoint(x, y); return !!hit && (hit === el || el.contains(hit) || hit.contains(el)); };
  for (const el of document.body.querySelectorAll('*')) {
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || r.bottom <= 0 || r.top >= H) continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').replace(/\\s+/g, ' ').trim();
    const bg = getComputedStyle(el).backgroundColor; const solid = bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent';
    if (own && seen(el, r)) out.push([Math.round(r.top), Math.round(r.bottom), own.slice(0, 50)]);
    else if (!own && solid && r.width >= 300 && r.height >= 40 && seen(el, r))
      out.push([Math.round(r.top), Math.round(r.bottom), '▭ ' + el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.split(' ')[0] : '')]);
  }
  out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return out.map(([a, b, t]) => a + '–' + b + ': ' + t);
})()`;
const profiles = {};
const shot = async (name) => {
  // всплывающее уведомление живёт 3,5 с — ждём, пока скроется, чтобы не закрывало экран
  for (let i = 0; i < 40 && (await ev(`(() => { const t = document.querySelector('#toast'); return !!t && !t.hidden; })()`)); i++) await sleep(150);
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
    // после сброса сначала открывается «Угадай свой класс» — для кадра карты пропускаем
    await ev(`document.querySelector('[data-a="guess_skip"]')?.click()`); await sleep(900);
    await ev('scrollTo(0, 0)'); await shot(`map-${lng}`);
  }
  // русская версия: весь сценарий
  await ev(`[...document.querySelectorAll('[data-a="open_card"]')].find((x) => (x.querySelector('.vnum, .dnum, .num')?.innerText || '').replace(/\\s/g, '').endsWith('2')).click()`); await sleep(900);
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
