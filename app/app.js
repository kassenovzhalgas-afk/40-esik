// 40 есік — интерфейс: ученик, родитель, учитель, психолог, карта зала и демо-класс.
import * as L from './lists.js';
import { t, terr, lang, setLang, name, formatWhen, schoolName } from './i18n.js';
import { remoteApi, OfflineError } from './api.js';
import { WAGES, RENT } from './data.js';

const LIVE = remoteApi();
const S = { demo: false, demoApi: null, actions: {}, timer: null, filter: { kind: 'all', sphere: '' }, map: null, role: '', dirty: false };

// ───────── утилиты ─────────

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const byId = (arr, id) => arr.find((x) => x.id === id);
const store = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const key = (k) => (S.demo ? `demo:${k}` : k);
const href = (p = '') => `#/${S.demo ? 'demo/' : ''}${p}`;
const base = () => location.href.split('#')[0];
const absLink = (p) => `${base()}${href(p)}`;
const n = (v) => Number(v || 0);

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
function device() {
  let d = store.get(key('device'));
  if (!d) { d = uuid(); store.set(key('device'), d); }
  return d;
}

const prof = (id) => name(byId(L.PROFESSIONS, id)) || id;
const sphere = (id) => name(byId(L.SPHERES, id)) || id;
const offerName = (id) => t(`offer_${id}`);
const placeName = (id) => t(`pl_${id}`);
const incomeName = (id) => name(byId(L.INCOME, id));
const eduName = (id) => t(`edu_${id}`);
const clsName = (c) => `${c.grade} «${c.letter || ''}»${c.school ? `, ${schoolName(c.school)}` : ''}`;
const when = (iso) => formatWhen(new Date(iso), lang());
function localInput(ms) {
  const d = new Date(ms);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// У каждой сферы свой цвет двери и свой значок (значки — в index.html, #i-s-…). Белый текст читается на всех.
// цвета сфер — приглушённые краски дверей во дворе; белый текст на каждом — контраст не ниже 4,5:1
// краска сферы: насыщенная — для значков и линий, светлая (--cs) — для фона двери
const COLORS = {
  mining: '#b5562e', industry: '#2f6db5', energy: '#a87400', construction: '#cc4f2b', transport: '#1b7f9f', it: '#6550d6',
  finance: '#2a8553', health: '#d1405d', education: '#16877c', state: '#3f5fa8', professional: '#8a57c2', trade: '#c06a16',
  service: '#bf4479', agro: '#55902a', creative: '#cc4a8a', business: '#7a5c48',
};
const color = (id) => COLORS[id] || COLORS.business;
function soft(hex, k = 0.86) {
  const v = parseInt(hex.slice(1), 16);
  const mix = (c) => Math.round(c + (255 - c) * k).toString(16).padStart(2, '0');
  return `#${mix(v >> 16)}${mix((v >> 8) & 255)}${mix(v & 255)}`;
}
const paint = (id) => `--c:${color(id)};--cs:${soft(color(id))}`;

// ───────── лица за дверями ─────────
// Рисованный человек вместо фото: у родителя нет фото и имени. Причёска и тон кожи — от номера карточки,
// поэтому у каждой двери своё лицо; у сферы — своя деталь: каска, стетоскоп, очки.
const SKIN = ['#f5d3b3', '#ebc09a', '#d9a47c', '#c68b62'];
const HAIR = ['#2b211c', '#3a2a21', '#4a3326', '#1f1b18'];
const HAT = ['industry', 'mining', 'construction', 'energy'];
const GLASSES = ['education', 'it', 'finance', 'professional'];
function seedOf(str) {
  let h = 7;
  for (const ch of String(str)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}
function avatar(seed, sphereId, head = false) {
  const h = seedOf(seed);
  const skin = SKIN[h % 4];
  const hair = HAIR[(h >>> 3) % 4];
  const style = (h >>> 5) % 4;
  const shirt = color(sphereId);
  const hairs = [
    `<path d="M19.5 26c-.5-8.5 5-14.5 12.5-14.5s13 6 12.5 14.5c-1.5-3.5-4-6-6.5-6.5-3 2-8.5 2.8-13 1.6-2.4 1-4.6 2.7-5.5 4.9z" fill="${hair}"/>`,
    `<path d="M18.5 30c-1-11 5-18.5 13.5-18.5S46.5 19 45.5 30c-.3 3-1 5.5-2.5 7.5V27c-4-1-9.5-4-11-7.5-1.5 3.5-7 6.5-11.5 7.5v10.5c-1.5-2-2.2-4.5-2-7.5z" fill="${hair}"/>`,
    `<g fill="${hair}"><circle cx="22" cy="21" r="5"/><circle cx="28" cy="16.5" r="5.5"/><circle cx="35" cy="16" r="5.5"/><circle cx="41.5" cy="20.5" r="5"/><circle cx="20.5" cy="26" r="3.5"/><circle cx="43.5" cy="26" r="3.5"/></g>`,
    `<path d="M19.5 27c-1-9 4.5-15.5 12.5-15.5 7 0 12.5 5 12.5 12.5v2.5c-2-4-5-6.5-9-7.5-4.5 3-11 5-16 8z" fill="${hair}"/>`,
  ];
  const top = HAT.includes(sphereId)
    ? `<path d="M19.5 20.5c-.4 2.6 0 4.6.5 5.5h24c.5-.9.9-2.9.5-5.5z" fill="${hair}"/><path d="M18.5 22.5a13.5 12.5 0 0 1 27 0z" fill="#ffc53d"/><rect x="15.5" y="21" width="33" height="4" rx="2" fill="#e9a400"/><path d="M32 10.5v10" stroke="#e9a400" stroke-width="2.2"/>`
    : hairs[style];
  const extra = sphereId === 'health'
    ? '<path d="M25 46c0 6 3.5 9 7 9s7-3 7-9" stroke="#eef3f6" stroke-width="2" fill="none"/><circle cx="32" cy="55" r="2.2" fill="#eef3f6"/>'
    : GLASSES.includes(sphereId)
      ? '<g fill="none" stroke="#2b211c" stroke-width="1.5"><circle cx="27.3" cy="28" r="3.7"/><circle cx="36.7" cy="28" r="3.7"/><path d="M31 28h2"/></g>' : '';
  return `<svg class="face" viewBox="${head ? '13 7 38 38' : '0 0 64 64'}" aria-hidden="true">
    <path d="M7 66c1-14 11.5-22 25-22s24 8 25 22z" fill="${shirt}"/>
    <path d="M26.5 44.5 32 50l5.5-5.5" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2" stroke-linejoin="round"/>
    <rect x="27.5" y="35" width="9" height="10" rx="4" fill="${skin}"/>
    <circle cx="32" cy="27" r="12.5" fill="${skin}"/>
    <circle cx="24.6" cy="31.2" r="2.1" fill="#f0826a" opacity=".35"/><circle cx="39.4" cy="31.2" r="2.1" fill="#f0826a" opacity=".35"/>
    <circle cx="27.4" cy="28" r="1.45" fill="#2b211c"/><circle cx="36.6" cy="28" r="1.45" fill="#2b211c"/>
    <path d="M28.3 32.6c2.1 1.9 5.3 1.9 7.4 0" stroke="#2b211c" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    ${top}${extra}</svg>`;
}
// знак сферы в квадратной плитке — как логотип компании в карточке вакансии; без нарисованных лиц
const ava = (seed, sphereId, cls = '') => `<span class="ava tile${cls ? ` ${cls}` : ''}">${ic(`s-${sphereId}`)}</span>`;
const ic = (id, cls = '') => `<svg class="ic${cls ? ` ${cls}` : ''}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const mi = (id, cls = '') => `<span class="mi${cls ? ` ${cls}` : ''}">${ic(id)}</span>`;
const note = (icon, text, kind = '') => `<p class="note${kind ? ` ${kind}` : ''}">${ic(icon)}<span>${esc(text)}</span></p>`;
const empty = (icon, title, body = '', actions = '', cls = '') => `<div class="empty${cls ? ` ${cls}` : ''}">${mi(icon, 'xl')}<h3>${esc(title)}</h3>${body ? `<p>${esc(body)}</p>` : ''}${actions}</div>`;
const stBadge = (s) => `<span class="badge st-${s}">${esc(t(`st_${s}`))}</span>`;
const kt = (v) => t('k_tenge', { n: Math.round(v / 1000).toLocaleString('ru-RU') });
// места в группе: встреча собирается, когда запросов трое
const seats = (k, max = 3) => `<span class="seats" role="img" aria-label="${Math.min(k, max)}/${max}">${Array.from({ length: max }, (_, i) => `<i${i < k ? ' class="on"' : ''}>${ic('user')}</i>`).join('')}<b>${Math.min(k, max)}/${max}</b></span>`;
// поле кода из клеток: настоящий input поверх клеток, поэтому работают вставка и автозаполнение
const otp = (nm, len, id, numeric = false) => `<div class="otp" style="--n:${len}">
  <input id="${id}" name="${nm}" maxlength="${len}" required ${numeric ? `inputmode="numeric" pattern="[0-9]{${len}}" autocomplete="one-time-code"` : 'autocapitalize="characters" autocomplete="off" spellcheck="false"'}>
  ${'<span class="otp-c"></span>'.repeat(len)}</div>`;
function paintOtp(input) {
  const cells = input.parentElement.querySelectorAll('.otp-c');
  const focused = document.activeElement === input;
  cells.forEach((c, i) => {
    c.textContent = input.value[i] || '';
    c.classList.toggle('cur', focused && i === Math.min(input.value.length, cells.length - 1));
  });
}

function toast(msg, ms = 3500) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = true;
  void el.offsetWidth; // перезапуск анимации появления
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, ms);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); } catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.append(ta); ta.select();
    try { document.execCommand('copy'); } catch {}
    ta.remove();
  }
  toast(t('copied'));
}
async function share(text) {
  if (navigator.share) { try { await navigator.share({ text }); return; } catch {} }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}
function shareBox(label, text, { warn = '', icon = 'link', main = false, hint = '' } = {}) {
  const copyBtn = `<button class="btn sm${main ? ' ghost' : ''}" data-a="copy" data-text="${esc(text)}">${ic('copy')}${t('copy')}</button>`;
  const shareBtn = `<button class="btn sm ${main ? 'gold' : 'ghost'}" data-a="share" data-text="${esc(text)}">${ic('share')}${t(main ? 'share_self' : 'share')}</button>`;
  return `<div class="share${main ? ' main' : ''}"><div class="share-h">${ic(icon)}<span>${esc(label)}</span></div>
    ${hint ? `<p class="share-hint">${esc(hint)}</p>` : ''}
    <p class="share-t">${esc(text)}</p>
    <div class="row wrap">${main ? shareBtn + copyBtn : copyBtn + shareBtn}</div>
    ${warn ? note('alert', warn, 'warn') : ''}</div>`;
}
// одно сообщение со всеми ссылками класса — учитель отправляет его себе и больше ничего не теряет
const teacherPack = (cls, code, tok, parent, psych) => t('teacher_pack', {
  cls, code, teacher: absLink(`t/${tok}`), parents: absLink(`p/${parent}`), students: absLink(`c/${code}`), psych: absLink(`s/${psych}`),
});

// ───────── доступ к API ─────────

function api() {
  return S.demo ? S.demoApi : LIVE;
}
async function call(fn, args) {
  const a = api();
  if (!a) throw new Error('no_server');
  return a.call(fn, args);
}

// очередь запросов без сети: уходит, когда сеть появилась
const QUEUE = 'queue_v1';
async function flushQueue() {
  if (!LIVE) return;
  const q = store.get(QUEUE, []);
  if (!q.length) return;
  const left = [];
  for (const item of q) {
    try { await LIVE.call('request_meeting', item); } catch (e) { if (e instanceof OfflineError) left.push(item); }
  }
  store.set(QUEUE, left);
  if (left.length < q.length) toast(t('queue_sent'));
}
window.addEventListener('online', flushQueue);

// ───────── каркас страницы ─────────

// вкладки демо: [маршрут, значок]; второе — к какой вкладке относится экран
const ROLES = [['student', 'door'], ['me', 'ticket'], ['parent', 'home'], ['teacher', 'board'], ['psych', 'shield']];
const ROLE_OF = { '': 'student', student: 'student', c: 'student', city: 'student', me: 'me', parent: 'parent', p: 'parent', e: 'parent', teacher: 'teacher', t: 'teacher', new: 'teacher', hall: 'teacher', psych: 'psych', s: 'psych' };

function chrome() {
  $('#lang-kz').classList.toggle('on', lang() === 'kz');
  $('#lang-ru').classList.toggle('on', lang() === 'ru');
  $('#home-link').setAttribute('href', href(''));
  const dark = document.documentElement.dataset.theme === 'dark';
  const tb = $('#theme-btn');
  tb.setAttribute('aria-pressed', String(dark));
  tb.setAttribute('aria-label', t(dark ? 'theme_light' : 'theme_dark'));
  tb.title = t(dark ? 'theme_light' : 'theme_dark');
  tb.innerHTML = ic(dark ? 'sun' : 'moon');
  // зелёная кнопка в шапке — как «Войти» у Astana Hub: главное действие ученика, мои встречи
  const cta = $('#head-cta');
  cta.hidden = S.demo || /^#\/me\b/.test(location.hash) || !store.get('my_code');
  cta.setAttribute('href', href('me'));
  cta.textContent = t('my_requests');
  document.body.classList.toggle('is-demo', S.demo);
  const bar = $('#demobar');
  const tabs = $('#tabbar');
  bar.hidden = !S.demo;
  tabs.hidden = !S.demo;
  if (!S.demo) { bar.innerHTML = ''; tabs.innerHTML = ''; return; }
  bar.innerHTML = `<div class="demobar-in">
      <span class="demotxt">${t('demo_ribbon')}</span>
      <button class="iconbtn" data-a="demo_help" aria-expanded="false" aria-label="${esc(t('demo_how'))}" title="${esc(t('demo_how'))}">${ic('help')}</button>
      <button class="iconbtn" data-a="demo_reset" aria-label="${esc(t('demo_reset'))}" title="${esc(t('demo_reset'))}">${ic('reset')}</button>
    </div>
    <ol class="demohelp" hidden>${[1, 2, 3, 4, 5].map((i) => `<li>${t(`demo_step${i}`)}</li>`).join('')}</ol>`;
  tabs.innerHTML = `<div class="tabs-in">${ROLES.map(([r]) => `<a href="#/demo/${r}"${S.role === r ? ' class="on" aria-current="page"' : ''}>${t(`role_${r}`)}</a>`).join('')}</div>`;
  tabs.querySelector('.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
}

function view(html, { stage = '', wide = false, dark = false } = {}) {
  $('#stage').innerHTML = stage;
  const m = $('#main');
  m.className = wide ? 'wide' : '';
  m.innerHTML = html;
  document.body.classList.toggle('dark', dark);
  if (S.lastHash !== location.hash) { S.lastHash = location.hash; window.scrollTo(0, 0); }
}
function fail(e) {
  if (e.message === 'no_server') {
    view(empty('door', t('no_server'), '', `<a class="btn gold" href="#/demo">${ic('eye')}${t('demo_jury')}</a>`));
    return;
  }
  const off = e instanceof OfflineError;
  view(empty(off ? 'wifioff' : 'alert', off ? t('offline') : t('error', { e: e.message }), '', `<a class="btn ghost" href="${href('')}">${t('home')}</a>`));
}
function errBox(code) {
  return empty('alert', terr(code), '', `<a class="btn ghost" href="${href('')}">${t('home')}</a>`);
}

// шторка снизу (на широком экране — окно по центру)
function sheet(html, c) {
  const root = $('#sheet');
  root.innerHTML = `<div class="overlay" data-a="close_sheet"></div><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1" style="${c}">${html}</div>`;
  document.body.classList.add('locked');
  void root.offsetWidth; // чтобы сработал переход
  root.classList.add('open');
  $('.sheet', root).focus({ preventScroll: true });
}
function closeSheet(now = false) {
  const root = $('#sheet');
  root.classList.remove('open');
  document.body.classList.remove('locked');
  if (now) { root.innerHTML = ''; return; }
  setTimeout(() => { if (!root.classList.contains('open')) root.innerHTML = ''; }, 320);
}

// ───────── главная ─────────

// Фасад: 40 дверей — примерно столько взрослых рядом с одним классом. Покрашенные — родители, которые уже открыли свою дверь.
const LIT = [1, 4, 6, 9, 12, 15, 17, 20, 22, 27, 29, 31, 34, 38];
const PAINT = ['health', 'industry', 'education', 'trade', 'transport', 'agro', 'construction', 'it', 'finance', 'mining', 'service', 'state', 'energy', 'creative'];
function facade() {
  let k = 0;
  return Array.from({ length: 40 }, (_, i) => {
    if (!LIT.includes(i)) return '<i></i>';
    const sp = PAINT[k % PAINT.length];
    return `<i class="on" style="--k:${k++};${paint(sp)}">${avatar(`f${i}`, sp, true)}</i>`;
  }).join('');
}
const menuRow = (to, icon, title, sub = '') => `<a href="${to}">${mi(icon)}<span><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>${ic('chev', 'chev')}</a>`;

async function home() {
  const code = store.get('my_code');
  const saved = store.get('saved', []);
  // как на главной Astana Hub: светлая карточка «о чём это» и тёмная карточка с главным действием
  const stage = `<section class="stage home"><div class="stage-in">
    <div class="hero-card">
      <h1>${t('home_title')}</h1>
      <p class="lead">${t('tagline')}</p>
    </div>
    <div class="stage-copy code-card">
      <form class="codebox" data-a="go_code" novalidate>
        <label class="lbl" for="class-code">${t('home_code')}</label>
        ${otp('code', 6, 'class-code')}
        <button class="btn gold wide">${t('open')}</button>
        <small>${t('home_code_hint')}</small>
      </form>
      ${code ? `<a class="btn ghost wide" href="${href(`c/${esc(code)}`)}">${ic('door')}${t('my_class_map')}: ${esc(code)}</a>` : ''}
      <a class="btn ghost wide" href="#/demo/student">${ic('eye')}${t('demo_jury')}</a>
    </div>
  </div></section>`;
  view(`<div class="home-b">
    <h2 class="h-sec">${t('how_title')}</h2>
    <ol class="steps3">
      <li>${mi('door')}<b>${t('how1')}</b><span>${t('how1_sub')}</span></li>
      <li>${mi('users')}<b>${t('how2')}</b><span>${t('how2_sub')}</span></li>
      <li>${mi('key')}<b>${t('how3')}</b><span>${t('how3_sub')}</span></li>
    </ol>
    <nav class="menu">
      ${menuRow(href('me'), 'ticket', t('my_requests'))}
      ${menuRow(href('city'), 'city', t('city_map'), t('city_map_sub'))}
      ${menuRow(href('new'), 'board', t('teacher_new'), t('teacher_new_sub'))}
    </nav></div>
    ${saved.length ? `<h2 class="h-sec">${t('saved_here')}</h2><nav class="menu">${saved.map((s) => (s.kind === 'teacher'
      ? menuRow(`#/t/${esc(s.token)}`, 'board', t('saved_teacher', { cls: s.cls }))
      : menuRow(`#/e/${esc(s.token)}`, 'door', t('saved_parent', { n: s.n, cls: s.cls })))).join('')}</nav>` : ''}
    <p class="privacy">${ic('lock')}${t('privacy_line')}</p>
    <p class="credit"><a href="https://commons.wikimedia.org/wiki/Category:Aktobe" target="_blank" rel="noopener">${t('photo_credit')}</a></p>`, { stage });
  S.actions.go_code = (f) => {
    const c = f.code.value.trim().toUpperCase();
    if (c.length < 6) { toast(t('home_code_short')); f.code.focus(); return; }
    location.hash = href(`c/${c}`);
  };
}

function remember(entry) {
  const saved = store.get('saved', []).filter((s) => s.token !== entry.token);
  saved.unshift(entry);
  store.set('saved', saved.slice(0, 10));
}

// ───────── карта класса / города ─────────

function door(k, i = 0) {
  const plate = !S.map?.class ? '' : k.scope === 'class' ? t('card_n', { n: k.number }) : t(`scope_${k.scope}`);
  const meta = k.meeting ? `${ic('calendar')}<span>${esc(when(k.meeting.starts_at))}</span>`
    : k.requested ? `${ic('check')}<span>${t('you_requested')}</span>`
      : `<span>${esc(eduName(k.edu))}${k.returned ? ` · ${t('returned_short')}` : ''}</span>`;
  return `<button class="door${k.requested || k.meeting ? ' lit' : ''}" style="${paint(k.sphere)};--i:${Math.min(i, 18)}" data-a="open_card" data-id="${k.id}">
    ${plate ? `<span class="plate"><span class="num">${esc(plate)}</span>${k.interest ? `<span class="want">${ic('users')}${k.interest}</span>` : ''}</span>` : ''}
    ${ava(`${k.sphere}${k.number}`, k.sphere, 'dicon')}
    <b class="prof">${esc(prof(k.profession))}</b>
    <span class="dmeta">${meta}</span>
    <i class="knob"></i>
  </button>`;
}

// строка списка на карте класса: кто за дверью, какие встречи предлагает и сколько учеников уже хотят (группа — от трёх)
const offersOf = (k) => { const order = L.OFFERS.map((o) => o.id); return [...k.offers].sort((x, y) => order.indexOf(x) - order.indexOf(y)); };
function doorRow(k) {
  const plate = !S.map?.class ? '' : k.scope === 'class' ? t('card_n', { n: k.number }) : t(`scope_${k.scope}`);
  const sub = [k.employer ? name(byId(L.EMPLOYER, k.employer)) : '', eduName(k.edu), k.returned ? t('returned_short') : ''].filter(Boolean).join(' · ');
  const got = Math.min(n(k.interest), 3);
  const mine = k.requested || k.meeting;
  // статус — первой меткой, как «новое» у вакансии: встреча, запрос, группа собрана или сколько уже хотят
  const status = k.meeting ? `<span class="vst ok">${ic('calendar')}${esc(when(k.meeting.starts_at))}</span>`
    : k.requested ? `<span class="vst ok">${ic('check')}${t('you_requested')}</span>`
      : got >= 3 ? `<span class="vst ok">${ic('users')}${t('quorum_ok')}</span>`
        : got ? `<span class="vst want">${ic('users')}${t('want_of3', { n: got })}</span>` : '';
  return `<button class="drow${mine ? ' lit' : ''}" style="${paint(k.sphere)}" data-a="open_card" data-id="${k.id}" data-q="${esc(`${prof(k.profession)} ${sphere(k.sphere)}`.toLowerCase())}">
    <span class="vtop">${ava(`${k.sphere}${k.number}`, k.sphere, 'vava')}<span class="vco">${esc(sphere(k.sphere))}</span>${plate ? `<span class="vnum">${esc(plate)}</span>` : ''}</span>
    <b class="vtitle">${esc(prof(k.profession))}</b>
    ${sub ? `<span class="vdesc">${esc(sub)}</span>` : ''}
    <span class="vpills">${status}${offersOf(k).map((o) => `<span class="vpill">${ic(o)}${esc(offerName(o))}</span>`).join('')}
      <span class="dgo${mine ? ' ghost' : ''}">${mine ? t('open') : t('want_btn')}</span></span>
  </button>`;
}

function passes(k) {
  const f = S.filter;
  if (f.sphere && k.sphere !== f.sphere) return false;
  if (f.kind === 'no_uni') return ['school', 'courses', 'college'].includes(k.edu);
  if (f.kind === 'college') return ['college', 'college_university'].includes(k.edu);
  if (f.kind === 'returned') return k.returned;
  return true;
}

async function classMap(code, still = false) {
  const mapKey = key(`map:${code || 'city'}`);
  let data;
  let cachedAt = null;
  try {
    data = await call('class_map', { p_code: code || null, p_device: device() });
    if (!data.error) store.set(mapKey, { at: Date.now(), data });
  } catch (e) {
    const c = store.get(mapKey);
    if (e instanceof OfflineError && c) { data = c.data; cachedAt = c.at; } else throw e;
  }
  if (data.error) return view(errBox(data.error));
  if (code && !S.demo) store.set('my_code', code.toUpperCase());
  S.map = { ...data, code, cachedAt };
  if (!still && guessReady() && !store.get(guessKey())) return guessQuiz();
  renderMap(still);
}

// ───────── «Угадай свой класс» ─────────
// До первого открытия карты ученик угадывает, сколько родителей его класса работают в самом Актобе,
// пришли без вуза и вернулись. Потом видит правду. Догадка анонимна; учитель видит итог класса.

const GQ = ['city', 'no_uni', 'returned'];
const classCards = () => (S.map?.cards || []).filter((k) => k.scope === 'class');
const guessReady = () => Boolean(S.map?.class && S.map.code) && classCards().length >= 5;
const guessKey = () => key(`guess:${S.map.code}`);
const pctOf = (x, total) => (total ? ((100 * x) / total).toFixed(1) : 0);
function truthOf(cards) {
  return {
    city: cards.filter((k) => k.work_place === 'city').length,
    no_uni: cards.filter((k) => ['school', 'courses', 'college'].includes(k.edu)).length,
    returned: cards.filter((k) => k.returned).length,
  };
}
const twoBars = (labelA, a, labelB, b, total, fmt) => `
  <div class="brow"><span>${esc(labelA)}</span><b>${esc(fmt(a))}</b><div class="bar"><i style="width:${pctOf(a, total)}%"></i></div></div>
  <div class="brow home"><span>${esc(labelB)}</span><b>${esc(fmt(b))}</b><div class="bar"><i style="width:${pctOf(b, total)}%"></i></div></div>`;

function guessQuiz() {
  const N = classCards().length;
  const start = Math.round(N / 2);
  const stage = `<section class="stage map"><div class="stage-in">
    <p class="eyebrow">${t('guess_eyebrow')}</p><h1>${t('guess_title')}</h1>
    <p class="stage-sub">${esc(t('guess_lead', { n: N }))}</p></div></section>`;
  // Ползунка не видно, пока ученик не нажал на шкалу: середина шкалы не подсказывает ответ,
  // а «Проверить» без ответа на все три вопроса не отправляет в итог класса значения по умолчанию.
  view(`<form class="card guess" data-a="guess_send" novalidate>
      ${GQ.map((q, i) => `<fieldset class="gq"><legend><span class="gnum">${i + 1}</span><span class="gq-t">${t(`guess_q_${q}`)}</span></legend>
        <div class="grange"><input type="range" class="untouched" name="${q}" min="0" max="${N}" step="1" value="${start}" style="--p:${((100 * start) / N).toFixed(1)}%" data-input="guess_move" aria-label="${esc(t(`q_${q}`))}">
          <output>${esc(t('of_n', { x: '?', n: N }))}</output></div>
        <p class="gneed">${t('guess_need')}</p>
      </fieldset>`).join('')}
      <button class="btn gold wide">${ic('eye')}${t('guess_go')}</button>
      <p class="gpriv">${ic('shield')}<span>${t('guess_private')}</span></p>
    </form>
    <button class="linkbtn gskip" data-a="guess_skip">${t('guess_skip')}</button>`, { stage });
  // Пока палец или мышь держат шкалу, классы не меняем: смена стиля ползунка посреди перетаскивания
  // в Chrome обрывает перетаскивание (проверено). Ползунок появляется, когда шкалу отпустили.
  let held = null;
  S.actions.guess_move = (el) => {
    const v = Number(el.value);
    const fs = el.closest('.gq');
    if (held !== el) {
      el.classList.remove('untouched');
      fs.classList.remove('need');
    }
    el.style.setProperty('--p', `${((100 * v) / N).toFixed(1)}%`);
    fs.querySelector('output').textContent = t('of_n', { x: v, n: N });
  };
  // отпустили шкалу — ответ выбран, даже если нажали ровно туда, где стоял невидимый ползунок (тогда нет события input)
  $('form.guess').addEventListener('pointerdown', (e) => {
    if (!e.target.matches?.('.grange input')) return;
    const el = e.target;
    held = el;
    const letGo = () => {
      document.removeEventListener('pointerup', letGo);
      document.removeEventListener('pointercancel', letGo);
      held = null;
      if (el.isConnected) S.actions.guess_move(el);
    };
    document.addEventListener('pointerup', letGo);
    document.addEventListener('pointercancel', letGo);
  });
  S.actions.guess_skip = () => { store.set(guessKey(), { skipped: true }); renderMap(); window.scrollTo(0, 0); };
  S.actions.guess_send = async (f) => {
    const miss = [...f.querySelectorAll('input.untouched')];
    if (miss.length) {
      miss.forEach((x) => x.closest('.gq').classList.add('need'));
      miss[0].closest('.gq').scrollIntoView({ block: 'center', behavior: 'smooth' });
      miss[0].focus({ preventScroll: true });
      return;
    }
    const g = Object.fromEntries(GQ.map((q) => [q, Number(f.elements.namedItem(q).value)]));
    // правду считает база; без сети или на старой базе — по карте класса, она та же
    let res = { g, truth: truthOf(classCards()), n: N, offline: false };
    try {
      const r = await call('log_guess', { p_code: S.map.code, p_device: device(), p_guesses: g });
      if (r.ok) res = { ...res, truth: r.truth, n: r.n };
    } catch (e) {
      if (e instanceof OfflineError) res.offline = true; else console.warn(e);
    }
    store.set(guessKey(), res);
    guessReveal(res);
  };
}

function guessReveal(res) {
  const { g, truth, n: N } = res;
  const exact = GQ.filter((q) => g[q] === truth[q]).length;
  const of = (x) => t('of_n', { x, n: N });
  // одна шкала на вопрос: заливка — правда, кольцо — ответ ученика (как «было → стало» в калькуляторе)
  const row = (q) => {
    const d = truth[q] - g[q];
    return `<div class="gr"><b class="gr-q">${t(`q_${q}`)}</b>
      <div class="gtrack" style="--g:${pctOf(g[q], N)}%;--r:${pctOf(truth[q], N)}%" aria-hidden="true"><i class="gfill"></i><i class="gmark"></i></div>
      <div class="glegend"><span class="you"><i></i>${esc(t('guess_you'))}: <b>${esc(of(g[q]))}</b></span><span class="real"><i></i>${esc(t('guess_real'))}: <b>${esc(of(truth[q]))}</b></span></div>
      <p class="gdiff${d === 0 ? ' ok' : ''}">${d === 0 ? ic('check') : ''}${esc(d === 0 ? t('guess_exact') : t(d > 0 ? 'guess_more' : 'guess_less', { n: Math.abs(d) }))}</p></div>`;
  };
  // самый большой промах — крупно, одной фразой
  const miss = GQ.reduce((a, q) => (Math.abs(truth[q] - g[q]) > Math.abs(truth[a] - g[a]) ? q : a), GQ[0]);
  const stage = `<section class="stage map"><div class="stage-in">
    <p class="eyebrow">${t('guess_reveal_eyebrow')}</p><h1>${t('guess_reveal_title')}</h1>
    <p class="stage-sub">${esc(t('guess_score', { n: exact }))}</p></div></section>`;
  view(`${res.offline ? note('wifioff', t('guess_offline'), 'warn') : ''}
    <section class="card guess-r">${GQ.map(row).join('')}</section>
    ${truth[miss] !== g[miss] ? `<div class="gcall">${ic('alert')}<p><b>${esc(t(`q_${miss}`))}.</b> ${esc(t('guess_callout', { g: of(g[miss]), r: of(truth[miss]) }))}</p></div>` : ''}
    <p class="gpunch">${t('guess_punch')}</p>
    <button class="btn gold wide" data-a="guess_open">${ic('door')}${t('guess_open')}</button>`, { stage });
  window.scrollTo(0, 0); // экран сменился без смены адреса
  S.actions.guess_open = () => { renderMap(); window.scrollTo(0, 0); };
}

function renderMap(still = false) {
  const { cards: all, cachedAt } = S.map;
  const c = S.map.class;
  const cards = all.filter(passes);
  const used = new Set(all.map((k) => k.sphere));
  const mine = all.filter((k) => k.scope === 'class').length;
  const gs = guessReady() ? store.get(guessKey()) : null;
  const chip = (kind) => `<button class="chip${S.filter.kind === kind ? ' on' : ''}" data-a="filter" data-kind="${kind}">${t(`filter_${kind}`)}</button>`;
  const links = c ? `<nav class="vlinks">
      ${guessReady() ? `<button class="vlink" data-a="guess_again">${ic('eye')}${t(gs && !gs.skipped ? 'guess_mine' : 'guess_title')}</button>` : ''}
      ${all.length ? `<button class="vlink" data-a="numbers_open">${ic('chart')}${t('numbers_short')}</button>` : ''}</nav>` : '';
  const stage = `<section class="stage map"><div class="stage-in">
    ${c ? `<nav class="crumbs" aria-label="${esc(schoolName(c.school))}"><span>${esc(schoolName(c.school))}</span>${ic('chev')}<span>${esc(t('class_title', { grade: c.grade, letter: c.letter }))}</span></nav>
      <h1>${esc(t('class_title', { grade: c.grade, letter: c.letter }))}</h1>
      <p class="stage-sub">${t('map_lead')}</p>${links}`
    : `<p class="eyebrow">${t('city_aktobe')}</p><h1>${t('city_title')}</h1><p class="stage-sub">${t('city_hint')}</p>`}
  </div></section>`;
  view(`
    ${cachedAt ? note('wifioff', t('offline_map', { time: when(new Date(cachedAt).toISOString()) }), 'warn') : ''}
    ${all.length ? '<div class="toolbar">' : ''}
    ${all.length > 5 ? `<label class="search">${ic('search')}<input type="search" data-input="search" value="${esc(S.filter.q || '')}" placeholder="${esc(t('search_prof'))}" aria-label="${esc(t('search_prof'))}" enterkeyhint="search" autocomplete="off"></label>` : ''}
    ${all.length ? `<div class="filters">${chip('all')}${chip('no_uni')}${chip('college')}${chip('returned')}
      <label class="chip sel${S.filter.sphere ? ' on' : ''}">${ic('filter')}<select data-change="sphere_filter" aria-label="${esc(t('all_spheres'))}">
        <option value="">${t('all_spheres')}</option>
        ${L.SPHERES.filter((s) => used.has(s.id)).map((s) => `<option value="${s.id}"${S.filter.sphere === s.id ? ' selected' : ''}>${esc(name(s))}</option>`).join('')}
      </select></label></div></div>` : ''}
    ${c && all.length ? `<p class="vcount">${esc(t('doors_open', { n: mine }))}</p>` : ''}
    ${all.length ? (cards.length ? `<div class="drows${still ? ' still' : ''}">${cards.map(doorRow).join('')}</div>
      <div id="no-hit" hidden>${empty('filter', t('no_cards_filter'))}</div>` : empty('filter', t('no_cards_filter')))
      : empty('door', t('no_cards_title'), t('no_cards'))}
    ${!c ? `<a class="btn ghost wide" href="${href('')}">${ic('key')}${t('home_code')}</a>` : ''}`, { stage, wide: true });
  S.actions.filter = (el) => { S.filter.kind = el.dataset.kind; renderMap(true); };
  S.actions.sphere_filter = (el) => { S.filter.sphere = el.value; renderMap(true); };
  S.actions.open_card = (el) => openSheet(byId(all, el.dataset.id));
  // поиск фильтрует уже нарисованные строки: экран не перерисовывается, клавиатура не прячется
  S.actions.search = (el) => {
    S.filter.q = el.value;
    const q = el.value.trim().toLowerCase();
    let hits = 0;
    document.querySelectorAll('.drows .drow').forEach((d) => { const ok = !q || d.dataset.q.includes(q); d.hidden = !ok; hits += ok; });
    const none = $('#no-hit');
    if (none) none.hidden = hits > 0;
  };
  if (S.filter.q) S.actions.search($('.search input'));
  S.actions.numbers_open = () => {
    sheet(`<button class="x" data-a="close_sheet" aria-label="${esc(t('close'))}">${ic('x')}</button>
      <div class="sheet-body solo"><h2 id="sheet-title" class="sr">${t('numbers_title')}</h2>${numbersBlock('')}</div>`, '');
    S.actions.close_sheet = () => closeSheet();
  };
  S.actions.guess_again = () => { if (gs && !gs.skipped) guessReveal(gs); else { guessQuiz(); window.scrollTo(0, 0); } };
}

// «Остаться или уехать — в цифрах»: зарплата отрасли и аренда в Актобе, Астане и Алматы
function numbersBlock(sphereId) {
  const sp = byId(L.SPHERES, sphereId);
  const s = (S.map?.summaries || []).find((x) => x.sphere === sphereId);
  const w = WAGES && (sp?.bns ? WAGES.sectors[sp.bns] : WAGES.all);
  const bars = (rows) => {
    const max = Math.max(...rows.map((r) => r[1]));
    return rows.map(([label, v, home]) => `<div class="brow${home ? ' home' : ''}"><span>${esc(label)}</span><b>${esc(kt(v))}</b>
      <div class="bar"><i style="width:${((100 * v) / max).toFixed(1)}%"></i></div></div>`).join('');
  };
  const srcs = [WAGES && name(WAGES.src), RENT && name(RENT.src)].filter(Boolean).join('; ');
  return `<section class="numbers">
    <h3>${ic('chart')}${t('numbers_title')}</h3>
    ${w ? `<p class="nlabel">${esc(t('numbers_wage', { sector: name(w) }))}</p>
      ${bars([[t('city_aktobe_region'), w.aktobe, 1], [t('city_astana'), w.astana], [t('city_almaty'), w.almaty]])}` : ''}
    ${RENT ? `<p class="nlabel">${t('numbers_rent')}</p>
      ${bars([[t('city_aktobe'), RENT.aktobe, 1], [t('city_astana'), RENT.astana], [t('city_almaty'), RENT.almaty]])}` : ''}
    ${w && RENT ? `<p class="nlabel">${t('numbers_share')}</p>
      ${[[t('city_aktobe'), RENT.aktobe / w.aktobe, 1], [t('city_astana'), RENT.astana / w.astana], [t('city_almaty'), RENT.almaty / w.almaty]]
        .map(([label, sh, home]) => `<div class="brow rshare${home ? ' home' : ''}"><span>${esc(label)}</span><b>${esc(t('pct', { p: Math.round(100 * sh) }))}</b>
          <div class="bar"><i style="width:${Math.min(100, 100 * sh).toFixed(1)}%"></i></div></div>`).join('')}
      <p class="src">${t('numbers_share_note')}</p>` : ''}
    ${s ? `<p class="nparents">${ic('users')}<span>${esc(t('numbers_parents', { n: s.n, median: incomeName(s.median), min: incomeName(s.min), max: incomeName(s.max) }))}</span></p>` : ''}
    ${srcs ? `<p class="src">${esc(t('numbers_src', { src: srcs }))}</p>` : ''}
  </section>`;
}

function offerRow(k, o, code) {
  const act = k.requested
    ? (k.requested === o ? `<span class="badge b-ok">${ic('check')}${t('requested')}</span>` : '')
    : code ? `<button class="btn sm gold" data-a="request" data-offer="${o}">${t('want_btn')}</button>` : '';
  return `<div class="offer${k.requested === o ? ' on' : ''}"><span class="oic">${ic(o)}</span>
    <span class="otext"><b>${esc(offerName(o))}</b><small>${t(`offer_${o}_meta`)}</small></span>${act}</div>`;
}

function openSheet(k) {
  const code = S.map.code;
  const inst = k.institution ? byId(L.INSTITUTIONS, k.institution) : null;
  const steps = [['school', t('path_school')]];
  if (k.edu === 'courses') steps.push(['book', t('path_courses')]);
  if (k.edu === 'college' || k.edu === 'college_university') steps.push(['cap', t('path_college'), inst && inst.parent === 'college' ? name(inst) : '']);
  if (k.edu === 'university' || k.edu === 'college_university') steps.push(['cap', t('path_university'), inst && inst.parent === 'university' ? name(inst) : '']);
  steps.push(['work', t('path_work'), [name(byId(L.WORK_PLACE, k.work_place)), k.employer ? name(byId(L.EMPLOYER, k.employer)) : ''].filter(Boolean).join(' · ')]);
  const order = L.OFFERS.map((o) => o.id);
  const offers = [...k.offers].sort((x, y) => order.indexOf(x) - order.indexOf(y));
  const tags = [k.returned ? ['back', t('returned')] : null, k.studied_away ? ['cap', t('studied_away')] : null].filter(Boolean);
  const renderOffers = () => offers.map((o) => offerRow(k, o, code)).join('');
  sheet(`
    <button class="x" data-a="close_sheet" aria-label="${esc(t('close'))}">${ic('x')}</button>
    <div class="sheet-top">
      ${ava(`${k.sphere}${k.number}`, k.sphere, 'sheet-door')}
      <p class="eyebrow">${k.scope === 'class' ? `${esc(t('card_n', { n: k.number }))} · ` : ''}${esc(sphere(k.sphere))}</p>
      <h2 id="sheet-title">${esc(prof(k.profession))}</h2>
      ${tags.length ? `<div class="tags">${tags.map(([icon, x]) => `<span class="tag">${ic(icon)}${esc(x)}</span>`).join('')}</div>` : ''}
    </div>
    <div class="sheet-body">
      ${k.meeting ? `<div class="when">${ic('calendar')}<div><small>${t('meeting_title')}</small><b>${esc(when(k.meeting.starts_at))}</b><span>${ic('pin')}${esc(placeName(k.meeting.place))}</span></div></div>` : ''}
      <h3 class="h-sub">${t('path')}</h3>
      <ol class="path">${steps.map(([icon, title, sub]) => `<li><span class="dot">${ic(icon)}</span><div><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div></li>`).join('')}</ol>
      <h3 class="h-sub">${t('offers_title')}${k.interest ? `<span class="badge b-gold">${ic('users')}${esc(t('want_n', { n: k.interest }))}</span>` : ''}</h3>
      <div class="offers">${renderOffers()}</div>
      ${!code ? note('key', t('request_need_code')) : ''}
      <div id="req-msg"></div>
      ${numbersBlock(k.sphere)}
      <button class="linkbtn" data-a="complain_open">${ic('flag')}${t('complain')}</button>
      <div id="complain" class="complain"></div>
    </div>`, paint(k.sphere));

  S.actions.close_sheet = () => {
    closeSheet();
    if (S.dirty) { S.dirty = false; classMap(code, true).catch(fail); }
  };
  S.actions.request = async (el) => {
    const buttons = () => $('#sheet').querySelectorAll('[data-a="request"]');
    buttons().forEach((b) => { b.disabled = true; });
    const format = el.dataset.offer;
    const args = { p_code: code, p_device: device(), p_card_id: k.id, p_format: format };
    let r;
    try { r = await call('request_meeting', args); } catch (e) {
      if (e instanceof OfflineError && !S.demo) {
        const q = store.get(QUEUE, []); q.push(args); store.set(QUEUE, q);
        $('#req-msg').innerHTML = note('wifioff', t('request_queued'), 'warn');
        return;
      }
      throw e;
    }
    if (r.error) { toast(terr(r.error)); buttons().forEach((b) => { b.disabled = false; }); return; }
    let pending = r.pending ?? 1;
    if (!r.meeting_id && S.demo && pending < 3) {
      const { classmatesJoin } = await import('./demo.js');
      await classmatesJoin(S.demoApi, k.id, format);
      pending = 3;
      toast(t('demo_classmates'), 6500);
    }
    if (S.demo) S.demoApi.meta.lastCard = k.id;
    k.requested = format;
    S.dirty = true;
    $('#sheet .offers').innerHTML = renderOffers();
    $('#req-msg').innerHTML = `<div class="sent">${mi('check', 'ok')}<b>${t('request_sent')}</b>
      ${r.meeting_id ? `<p>${t('request_joined')}</p>` : `${seats(pending)}<p>${pending >= 3 ? t('request_group') : t('request_wait')}</p>
        ${pending < 3 ? `<p class="hint">${t('request_alone')}</p>` : ''}`}
      <a class="btn wide" href="${href('me')}">${ic('ticket')}${t('my_requests')}</a></div>`;
    $('#req-msg').scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  S.actions.complain_open = () => {
    $('#complain').innerHTML = `<form class="card" data-a="complain_send">
      <h3 class="card-h">${ic('flag')}${t('complain_title')}</h3>
      <div class="pills">${['behavior', 'wrong_info', 'contacts', 'other'].map((x, i) => `<label><input type="radio" name="reason" value="${x}"${i === 0 ? ' checked' : ''}><span>${t(`reason_${x}`)}</span></label>`).join('')}</div>
      <label class="field"><span>${t('complain_body')}</span><textarea name="body" maxlength="300" rows="3"></textarea></label>
      ${note('lock', t('complain_hint'))}
      <button class="btn wide">${ic('send')}${t('send')}</button></form>`;
    $('#complain').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  S.actions.complain_send = async (f) => {
    const r = await call('complain', { p_card_id: k.id, p_reason: f.reason.value, p_body: f.body.value });
    if (r.error) return toast(terr(r.error));
    $('#complain').innerHTML = note('checkc', t('complain_sent'), 'ok');
  };
}

// ───────── мои встречи ─────────

function ticket(q) {
  const m = q.meeting;
  const live = !!m && ['confirmed', 'done'].includes(m.status);
  const done = 1 + (m || q.pending >= 3 ? 1 : 0) + (live ? 1 : 0) + (q.confirmed ? 1 : 0);
  const stepper = `<ol class="stepper">${['step_req', 'step_group', 'step_time', 'step_code'].map((s, i) => `<li class="${i < done ? 'done' : i === done ? 'now' : ''}"><i>${i < done ? ic('check') : ''}</i><span>${t(s)}</span></li>`).join('')}</ol>`;
  const whenBox = (x) => `<div class="when">${ic('calendar')}<div><b>${esc(when(x.starts_at))}</b><span>${ic('pin')}${esc(placeName(x.place))}</span></div></div>`;
  let body;
  if (!m) {
    body = q.pending < 3
      ? `<div class="wait">${seats(q.pending)}<p>${t('request_wait')}</p></div><p class="hint">${t('request_alone')}</p>`
      : `<p class="status">${ic('clock')}<span>${t('me_waiting_parent')}</span></p>`;
  } else if (m.status === 'proposed') {
    body = `${whenBox(m)}<p class="status">${ic('clock')}<span>${t('me_proposed')}</span></p>`;
  } else {
    body = whenBox(m);
    if (!q.confirmed) {
      body += q.attempts_left <= 0 ? note('lock', t('me_locked'), 'err') : `
        <form class="codeform" data-a="code" data-m="${m.id}" novalidate>
          <label class="lbl" for="otp-${m.id}">${t('me_code')}</label>
          ${otp('code', 4, `otp-${m.id}`, true)}
          ${q.attempts_left < 5 ? note('alert', t('me_attempts_left', { n: q.attempts_left }), 'err') : ''}
          <label class="check"><input type="checkbox" name="own"><span>${t('me_own_parent')}</span></label>
          <button class="btn gold wide">${ic('check')}${t('me_confirm')}</button>
        </form>`;
    } else {
      body += `<div class="success${S.justConfirmed === m.id ? ' burst' : ''}">${mi('check', 'xl')}<b>${t('me_confirmed_ok')}</b>${q.own_parent ? `<small>${t('me_own_parent_note')}</small>` : ''}</div>`;
      if (!q.reflected) body += reflectionForm(m.id);
    }
  }
  return `<article class="ticket" style="${paint(q.sphere)}">
    <header class="ticket-h">${ava(`${q.sphere}${q.card_number}`, q.sphere, 'tic')}
      <div><small>${esc(t('card_n', { n: q.card_number }))} · ${esc(offerName(q.format))}</small><h3>${esc(prof(q.profession))}</h3></div></header>
    ${stepper}
    <div class="ticket-b">${body}</div>
  </article>`;
}

function reflectionForm(meetingId) {
  const pills = (nm, opts, pre) => `<div class="pills">${opts.map((o, i) => `<label><input type="radio" name="${nm}" value="${o}"${i === 0 ? ' required' : ''}><span>${esc(t(`${pre}_${o}`))}</span></label>`).join('')}</div>`;
  return `<form class="refl" data-a="refl" data-m="${meetingId}">
    <h4>${ic('edit')}${t('refl_title')}</h4>
    <p class="q">${t('refl_surprise')}</p>${pills('surprise', ['salary', 'path', 'work', 'in_aktobe', 'nothing'], 's')}
    <p class="q">${t('refl_next')}</p>${pills('next', ['task', 'visit', 'other_prof', 'nothing'], 'n')}
    <p class="q">${t('refl_interest')}</p>
    <div class="stars">${[5, 4, 3, 2, 1].map((v) => `<input type="radio" id="st-${meetingId}-${v}" name="interest" value="${v}"${v === 1 ? ' required' : ''}><label for="st-${meetingId}-${v}" aria-label="${v}">${ic('star')}</label>`).join('')}</div>
    <button class="btn wide">${t('refl_send')}</button></form>`;
}

async function me() {
  const r = await call('my_status', { p_device: device() });
  if (r.error) return view(errBox(r.error));
  const path = store.get(key('path'), []);
  const queued = S.demo ? 0 : store.get(QUEUE, []).length;
  const myCode = store.get('my_code');
  const mapLink = S.demo ? '#/demo/student' : myCode ? href(`c/${myCode}`) : href('');
  view(`
    <header class="page-h"><h1>${t('me_title')}</h1></header>
    ${queued ? note('wifioff', t('queue_n', { n: queued }), 'warn') : ''}
    ${r.requests.length ? r.requests.map(ticket).join('')
      : empty('ticket', t('me_empty_title'), t('me_empty'), `<a class="btn gold" href="${mapLink}">${ic('door')}${t('me_open_map')}</a>`)}
    ${path.length ? `<h2 class="h-sec">${ic('pin')}${t('my_path')}</h2>
      <div class="mypath">${path.map((p) => {
        const sp = byId(L.PROFESSIONS, p.profession)?.s || 'business';
        return `<div class="pathcard" style="${paint(sp)}"><span class="cdot">${ic(`s-${sp}`)}</span><div><b>${esc(prof(p.profession))}</b>
        <span class="stars-ro" role="img" aria-label="${p.interest}/5">${[1, 2, 3, 4, 5].map((v) => ic('star', v <= p.interest ? 'on' : '')).join('')}</span>
        <div class="tags">${p.surprise !== 'nothing' ? `<span class="tag">${esc(t(`s_${p.surprise}`))}</span>` : ''}<span class="tag">${esc(t(`n_${p.next}`))}</span></div></div></div>`;
      }).join('')}</div>
      <p class="privacy">${ic('lock')}${t('my_path_hint')}</p>` : ''}`);
  S.justConfirmed = null;
  S.actions.code = async (f) => {
    const c = f.code.value.trim();
    if (!/^\d{4}$/.test(c)) { toast(t('me_code_short')); f.code.focus(); return; }
    const res = await call('confirm_code', { p_device: device(), p_meeting_id: f.dataset.m, p_code: c, p_own_parent: f.own.checked });
    if (res.error) {
      const msg = res.error === 'wrong_code' ? t('me_attempts_left', { n: res.left }) : res.error === 'locked' ? t('me_locked')
        : res.error === 'expired' ? t('me_expired') : res.error === 'not_started' ? t('me_not_started') : terr(res.error);
      // неверный код и конец попыток видны плашкой под полями после перерисовки — без второго сообщения
      if (!['wrong_code', 'locked'].includes(res.error)) toast(msg);
      if (res.error !== 'not_started') me();
      else { f.code.value = ''; paintOtp(f.code); }
      return;
    }
    S.justConfirmed = f.dataset.m;
    me();
  };
  S.actions.refl = async (f) => {
    const q = r.requests.find((x) => x.meeting && x.meeting.id === f.dataset.m);
    const args = { p_device: device(), p_meeting_id: f.dataset.m, p_surprise: f.surprise.value, p_next: f.next.value, p_interest: Number(f.interest.value) };
    const res = await call('submit_reflection', args);
    if (res.error) return toast(terr(res.error));
    const list = store.get(key('path'), []);
    list.unshift({ at: Date.now(), profession: q.profession, surprise: args.p_surprise, next: args.p_next, interest: args.p_interest });
    store.set(key('path'), list.slice(0, 50));
    toast(t('refl_thanks'));
    me();
  };
}

// ───────── учитель: создать класс ─────────

async function newClass() {
  view(`<header class="page-h"><p class="eyebrow">${t('teacher_new_sub')}</p><h1>${t('new_title')}</h1></header>
    <form class="card" data-a="create_class">
      <label class="field"><span>${t('new_school')}</span><input name="school" required minlength="2" maxlength="80" placeholder="${esc(t('new_school_ph'))}"></label>
      <div class="row" style="align-items:start">
        <label class="field" style="flex:1"><span>${t('new_grade')}</span><select name="grade">${[5, 6, 7, 8, 9, 10, 11, 12].map((g) => `<option${g === 11 ? ' selected' : ''}>${g}</option>`).join('')}</select></label>
        <label class="field" style="flex:1"><span>${t('new_letter')}</span><input name="letter" maxlength="3" placeholder="А"></label>
        <label class="field" style="flex:1.2"><span>${t('new_students')}</span><input name="students" type="number" min="0" max="60" value="25" inputmode="numeric"></label>
      </div>
      <div class="field"><span>${t('new_lang')}</span><div class="seg">
        <label><input type="radio" name="lang" value="kz"${lang() === 'kz' ? ' checked' : ''}><span>Қазақша</span></label>
        <label><input type="radio" name="lang" value="ru"${lang() === 'ru' ? ' checked' : ''}><span>Русский</span></label></div></div>
      <button class="btn gold wide">${t('new_create')}</button>
    </form>`);
  S.actions.create_class = async (f) => {
    const r = await call('create_class', { p_school: f.school.value, p_grade: Number(f.grade.value), p_letter: f.letter.value, p_lang: f.lang.value, p_students: Number(f.students.value || 0) });
    if (r.error) return toast(terr(r.error));
    const cls = clsName({ grade: Number(f.grade.value), letter: f.letter.value.toUpperCase(), school: f.school.value.trim() });
    store.set(key(`tlinks:${r.teacher_token}`), { parent: r.parent_token, psych: r.psych_token });
    if (!S.demo) remember({ kind: 'teacher', token: r.teacher_token, cls });
    view(`<div class="done-h">${mi('checkc', 'xl ok')}<h1>${t('created_title')}</h1><p class="sub">${esc(cls)}</p></div>
      <div class="pass"><small>${t('created_code')}</small><div class="bigcode">${esc(r.code)}</div></div>
      <ol class="launch">
        <li>${shareBox(t('created_step1'), teacherPack(cls, r.code, r.teacher_token, r.parent_token, r.psych_token), { icon: 'key', main: true, hint: t('created_step1_hint'), warn: t('created_step1_warn') })}</li>
        <li>${shareBox(t('created_step2'), t('parents_text', { cls, link: absLink(`p/${r.parent_token}`) }), { icon: 'home' })}</li>
        <li>${shareBox(t('created_step3'), t('students_text', { code: r.code, link: absLink(`c/${r.code}`) }), { icon: 'users' })}</li>
        <li>${shareBox(t('created_step4'), absLink(`s/${r.psych_token}`), { icon: 'shield' })}</li>
      </ol>
      <a class="btn gold wide" href="${href(`t/${r.teacher_token}`)}">${t('open_dashboard')}</a>`);
  };
}

// ───────── учитель: панель класса ─────────

const item = (icon, title, sub, actions, kicker = '', c = '') => `<div class="item"${c ? ` style="--c:${c}"` : ''}>
  ${mi(icon, c ? 'tint' : 'gold')}<div class="item-b">${kicker ? `<small class="kicker">${esc(kicker)}</small>` : ''}<b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}<div class="row wrap">${actions}</div></div></div>`;

async function teacher(token) {
  const d = await call('teacher_dashboard', { p_token: token });
  if (d.error) return view(errBox(d.error));
  const c = d.class;
  const m = d.metric;
  const pct = m.students ? Math.round((100 * m.confirmed) / m.students) : 0;
  const goal = Math.ceil(n(m.students) * 0.6);
  const links = store.get(key(`tlinks:${token}`), {});
  const newCards = d.cards.filter((k) => !k.approved && !k.hidden);
  const withReq = d.cards.filter((k) => k.pending > 0);
  const proposed = d.meetings.filter((x) => x.host && x.status === 'proposed');
  const others = d.meetings.filter((x) => !(x.host && x.status === 'proposed'));
  const openC = d.complaints.filter((x) => !x.resolved).length;
  const todo = newCards.length + proposed.length + withReq.length + (openC ? 1 : 0);
  const cardTitle = (k) => `${t('card_n', { n: k.number })} ${prof(k.profession)}`;
  const cardSub = (k) => [sphere(k.sphere), eduName(k.edu), k.institution ? name(byId(L.INSTITUTIONS, k.institution)) : '', t(`v_${k.visibility}`)].filter(Boolean).join(' · ');
  const fwd = (k) => t('t_forward_text', { n: k.number, prof: prof(k.profession), k: k.pending, link: base() });
  const meetTitle = (x) => `${t('card_n', { n: x.card_number })} ${prof(x.profession)}`;
  const meetSub = (x) => `${when(x.starts_at)} · ${placeName(x.place)} · ${offerName(x.format)}`;
  const R = 52;
  const C = 2 * Math.PI * R;
  const ring = `<div class="ring"><svg viewBox="0 0 120 120" aria-hidden="true">
      <circle class="trk" cx="60" cy="60" r="${R}"/>
      ${pct ? `<circle class="val" cx="60" cy="60" r="${R}" stroke-dasharray="${((C * Math.min(100, pct)) / 100).toFixed(1)} ${C.toFixed(1)}"/>` : ''}
      <circle class="goal" cx="${(60 + R * Math.cos(2 * Math.PI * 0.6)).toFixed(1)}" cy="${(60 + R * Math.sin(2 * Math.PI * 0.6)).toFixed(1)}" r="5"/></svg>
    <div class="ring-c"><b>${pct}%</b><small>${esc(t('t_metric_main', { x: m.confirmed, n: m.students }))}</small></div></div>`;
  const meetingRow = (x) => {
    let act = '';
    if (!x.host) act = `<p class="muted sm">${esc(t('t_guest', { k: x.my_students }))}</p>`;
    else if (x.status === 'confirmed' || x.status === 'done') {
      act = `<form class="att" data-a="m_attended" data-id="${x.id}"><label>${t('t_attended_q')}<input name="n" type="number" min="0" max="60" value="${x.attended ?? x.requests}" required inputmode="numeric"></label><button class="btn sm">${t('t_attended_set')}</button></form>`;
      if (x.attended !== null) act += `<p class="okline">${ic('check')}${esc(t('t_attended', { a: x.attended, c: x.confirmations }))}</p>`;
      if (x.status === 'confirmed') act += `<button class="linkbtn danger" data-a="m_cancel" data-id="${x.id}">${ic('x')}${t('t_cancel')}</button>`;
    }
    return `<article class="card meet"><div class="mhead">${mi('calendar', 'gold')}<div><b>${esc(meetTitle(x))}</b><small>${esc(meetSub(x))}</small></div>${stBadge(x.status)}</div>
      ${x.complaints_open ? note('flag', t('t_complaints_open', { k: x.complaints_open }), 'err') : ''}${act}</article>`;
  };
  view(`
    <header class="page-h">
      <p class="eyebrow">${t('t_title')}</p>
      <h1>${esc(clsName(c))}</h1>
      <div class="row wrap hrow">
        <button class="codepill" data-a="copy" data-text="${esc(c.code)}" title="${esc(t('copy'))}">${ic('key')}<b>${esc(c.code)}</b>${ic('copy')}</button>
        <form class="inline" data-a="students"><label>${ic('users')}<span>${t('t_students')}</span><input name="n" type="number" min="0" max="60" value="${c.students}" inputmode="numeric"></label><button class="btn sm ghost">${t('save')}</button></form>
      </div>
    </header>
    <section class="card metric">${ring}
      <div class="mstats">
        <p class="eyebrow">${m.final ? t('t_metric_final') : esc(t('t_metric_day', { d: Math.min(14, n(m.day) + 1) }))}</p>
        <h3>${t('t_metric')}</h3>
        <p class="goalline">${esc(t('t_goal', { n: goal }))}</p>
        <ul>
          <li><b>${m.requesters}</b>${t('t_m_req')}</li>
          <li><b>${m.provisional}</b>${t('t_m_code')}</li>
          <li><b>${m.approved}/${m.cards}</b>${t('t_m_cards')}</li>
          <li><b>${m.reflections}${m.interest_avg ? ` · ★${m.interest_avg}` : ''}</b>${t('t_m_refl')}</li>
        </ul>
      </div>
      <details class="mhelp"><summary>${ic('help')}${t('t_metric_how')}</summary><p>${t('t_metric_help')}</p></details>
    </section>
    ${guessPanel(m.guess)}

    <h2 class="h-sec">${t('t_todo')}${todo ? `<span class="count">${todo}</span>` : ''}</h2>
    ${todo ? '' : `<div class="allgood">${ic('checkc')}<span>${t('t_todo_none')}</span></div>`}
    ${newCards.map((k) => item(`s-${k.sphere}`, cardTitle(k), cardSub(k), `<button class="btn sm gold" data-a="approve" data-id="${k.id}">${ic('check')}${t('approve')}</button>
      <button class="btn sm ghost" data-a="hide" data-id="${k.id}">${ic('eyeoff')}${t('hide')}</button>`, t('t_new_card'), color(k.sphere))).join('')}
    ${proposed.map((x) => item('calendar', meetTitle(x), meetSub(x), `<button class="btn sm gold" data-a="m_confirm" data-id="${x.id}">${ic('check')}${t('t_confirm')}</button>
      <button class="btn sm ghost" data-a="m_cancel" data-id="${x.id}">${t('t_cancel')}</button>`, t('t_proposed'))).join('')}
    ${withReq.map((k) => item('send', t('t_req_line', { n: k.number, prof: prof(k.profession), k: k.pending }),
      `${k.pending < 3 ? t('t_req_small') : t('t_forward_hint')}${k.pending_other ? ` ${t('t_req_other', { k: k.pending_other })}` : ''}`,
      `<button class="btn sm" data-a="copy" data-text="${esc(fwd(k))}">${ic('copy')}${t('copy_text')}</button>
      <button class="btn sm ghost" data-a="share" data-text="${esc(fwd(k))}">${ic('share')}${t('share')}</button>`, t('t_requests'))).join('')}
    ${openC ? item('flag', t('t_complaints_open', { k: openC }), '', `<button class="btn sm" data-a="goto" data-to="complaints">${t('t_open')}${ic('arrow')}</button>`, t('t_complaints_title')) : ''}

    <h2 class="h-sec">${t('t_meetings_title')}</h2>
    ${others.length ? others.map(meetingRow).join('') : `<p class="muted">${t('t_no_meetings')}</p>`}

    ${d.complaints.length ? `<h2 class="h-sec" id="complaints">${t('t_complaints_title')}</h2>${complaintsList(d.complaints)}` : ''}

    <h2 class="h-sec">${t('t_more')}</h2>
    <details class="fold"><summary>${t('t_cards_title')}<span class="count soft">${d.cards.length}</span>${ic('chevd', 'chev')}</summary><div class="fold-b">
      ${d.cards.map((k) => `<div class="crow" style="${paint(k.sphere)}"><span class="cdot">${ic(`s-${k.sphere}`)}</span>
        <div><b>${esc(cardTitle(k))}</b><small>${esc(cardSub(k))}</small></div>
        ${k.hidden ? `<span class="badge">${t('status_hidden')}</span>` : k.approved ? '' : `<span class="badge b-warn">${t('status_pending')}</span>`}
        ${k.approved ? `<button class="iconbtn line" data-a="${k.hidden ? 'unhide' : 'hide'}" data-id="${k.id}" aria-label="${esc(k.hidden ? t('unhide') : t('hide'))}" title="${esc(k.hidden ? t('unhide') : t('hide'))}">${ic(k.hidden ? 'eye' : 'eyeoff')}</button>` : ''}</div>`).join('')}
    </div></details>
    <details class="fold"><summary>${t('t_links_title')}${ic('chevd', 'chev')}</summary><div class="fold-b">
      ${links.parent && links.psych ? shareBox(t('created_step1'), teacherPack(clsName(c), c.code, token, links.parent, links.psych), { icon: 'key', main: true, warn: t('created_step1_warn') })
        : note('alert', t('t_links_elsewhere'), 'warn')}
      ${links.parent ? shareBox(t('link_parents'), t('parents_text', { cls: clsName(c), link: absLink(`p/${links.parent}`) }), { icon: 'home' }) : ''}
      ${shareBox(t('link_students'), t('students_text', { code: c.code, link: absLink(`c/${c.code}`) }), { icon: 'users' })}
      ${links.psych ? shareBox(t('link_psych'), absLink(`s/${links.psych}`), { icon: 'shield' }) : ''}
      <div class="row wrap"><button class="btn sm ghost" data-a="new_link" data-kind="parent">${ic('reset')}${t('t_new_parent_link')}</button>
        <button class="btn sm ghost" data-a="new_link" data-kind="psych">${ic('reset')}${t('t_new_psych_link')}</button></div>
    </div></details>
    <a class="btn ghost wide" href="${href(`hall/${c.code}`)}">${ic('tv')}${t('t_hall')}</a>`);

  const again = () => teacher(token);
  const run = async (fn, args) => { const r = await call(fn, args); if (r.error) toast(terr(r.error)); again(); };
  S.actions.approve = (el) => run('teacher_card', { p_token: token, p_card_id: el.dataset.id, p_action: 'approve' });
  S.actions.hide = (el) => run('teacher_card', { p_token: token, p_card_id: el.dataset.id, p_action: 'hide' });
  S.actions.unhide = (el) => run('teacher_card', { p_token: token, p_card_id: el.dataset.id, p_action: 'unhide' });
  S.actions.m_confirm = (el) => run('teacher_meeting', { p_token: token, p_meeting_id: el.dataset.id, p_action: 'confirm' });
  S.actions.m_cancel = (el) => run('teacher_meeting', { p_token: token, p_meeting_id: el.dataset.id, p_action: 'cancel' });
  S.actions.m_attended = (f) => run('teacher_meeting', { p_token: token, p_meeting_id: f.dataset.id, p_action: 'attended', p_value: Number(f.n.value) });
  S.actions.students = (f) => run('teacher_update', { p_token: token, p_students: Number(f.n.value) });
  S.actions.resolve = (el) => run('resolve_complaint', { p_token: token, p_complaint_id: el.dataset.id });
  S.actions.c_hide = (el) => run('psych_card', { p_token: token, p_card_id: el.dataset.id, p_action: el.dataset.hidden === '1' ? 'unhide' : 'hide' });
  S.actions.goto = (el) => document.getElementById(el.dataset.to)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  S.actions.new_link = async (el) => {
    if (!confirm(t('t_new_link_warn'))) return;
    const r = await call('teacher_new_link', { p_token: token, p_kind: el.dataset.kind });
    if (r.error) return toast(terr(r.error));
    store.set(key(`tlinks:${token}`), { ...links, [el.dataset.kind]: r.token });
    again();
  };
}

// итог «Угадай свой класс» для учителя: средние доли «думали» и «на деле», без имён
function guessPanel(gs) {
  if (!gs) return ''; // база без «Угадай свой класс» или старый снимок метрики
  const pc = (x) => t('pct', { p: x });
  return `<section class="card guess-t"><h3>${ic('eye')}${t('t_guess_title')}</h3>
    ${gs.devices ? `<p class="muted">${esc(t('t_guess_n', { n: gs.devices }))}</p>
      ${GQ.filter((q) => gs.q[q]).map((q) => {
        const x = gs.q[q];
        return `<div class="gr"><b class="gr-q">${t(`q_${q}`)}</b>${twoBars(t('t_guess_thought'), Number(x.guess), t('guess_real'), Number(x.truth), 100, pc)}
          <p class="gdiff">${esc(t('t_guess_split', { u: x.under, e: x.exact, o: x.over }))}</p></div>`;
      }).join('')}` : `<p class="muted">${t('t_guess_none')}</p>`}
    <details class="mhelp"><summary>${ic('help')}${t('t_metric_how')}</summary><p>${t('t_guess_help')}</p></details>
  </section>`;
}

function complaintsList(list) {
  return list.map((x) => `<article class="card complaint${x.resolved ? ' done' : ''}">
    <div class="mhead">${mi('flag', x.resolved ? '' : 'err')}<div><b>${esc(t('card_n', { n: x.card_number }))} ${esc(prof(x.profession))}</b>
      <small>${esc(t(`reason_${x.reason}`))} · ${esc(when(x.created_at))}</small></div>${x.resolved ? `<span class="badge b-ok">${ic('check')}${t('resolve')}</span>` : ''}</div>
    ${x.body ? `<blockquote>${esc(x.body)}</blockquote>` : ''}
    ${x.resolved ? '' : `<div class="row wrap"><button class="btn sm" data-a="c_hide" data-id="${x.card_id}" data-hidden="${x.card_hidden ? 1 : 0}">${ic(x.card_hidden ? 'eye' : 'eyeoff')}${x.card_hidden ? t('unhide') : t('hide')}</button>
      <button class="btn sm ghost" data-a="resolve" data-id="${x.id}">${ic('check')}${t('resolve')}</button></div>`}
  </article>`).join('');
}

// ───────── психолог ─────────

async function psych(token) {
  const d = await call('psych_view', { p_token: token });
  if (d.error) return view(errBox(d.error));
  view(`<header class="page-h"><p class="eyebrow">${esc(clsName(d.class))}</p><h1>${t('psych_title')}</h1><p class="sub">${t('psych_hint')}</p></header>
    ${d.complaints.length ? complaintsList(d.complaints) : empty('shield', t('t_no_complaints'), t('psych_empty'), '', 'ok')}`);
  const run = async (fn, args) => { const r = await call(fn, args); if (r.error) toast(terr(r.error)); psych(token); };
  S.actions.resolve = (el) => run('resolve_complaint', { p_token: token, p_complaint_id: el.dataset.id });
  S.actions.c_hide = (el) => run('psych_card', { p_token: token, p_card_id: el.dataset.id, p_action: el.dataset.hidden === '1' ? 'unhide' : 'hide' });
}

// ───────── родитель: карточка ─────────

function cardForm(v = {}, submitLabel, action) {
  const opt = (items, cur, none) => `${none ? `<option value="">${esc(none)}</option>` : ''}${items.map((i) => `<option value="${i.id}"${cur === i.id ? ' selected' : ''}>${esc(name(i))}</option>`).join('')}`;
  const radios = (nm, items, cur) => items.map((i, idx) => `<label><input type="radio" name="${nm}" value="${i.id}"${(cur ? cur === i.id : idx === 0) ? ' checked' : ''} data-change="${nm}"><span>${esc(i.label ?? name(i))}</span></label>`).join('');
  const offers = v.offers || ['talk'];
  const vis = ['class', 'parallel', 'school', 'city'].map((id) => ({ id, label: t(`v_${id}`) }));
  const legend = (i, text) => `<legend><i>${i}</i>${text}</legend>`;
  return `<form class="cardform" data-a="${action}">
    <fieldset class="fs">${legend(1, t('f_step_prof'))}
      <label class="field"><span>${t('f_sphere')}</span><select name="sphere" required data-change="sphere">${opt(L.SPHERES, v.sphere, t('f_choose'))}</select></label>
      <label class="field"><span>${t('f_profession')}</span><select name="profession" required>${professionOptions(v.sphere, v.profession)}</select></label>
    </fieldset>
    <fieldset class="fs">${legend(2, t('f_edu'))}
      <div class="opts">${radios('edu', L.EDU, v.edu || 'university')}</div>
      <label class="field" id="inst-wrap"><span>${t('f_institution')}</span><select name="institution">${institutionOptions(v.edu || 'university', v.institution)}</select></label>
      <label class="check"><input type="checkbox" name="studied_away"${v.studied_away ? ' checked' : ''}><span>${t('f_studied_away')}</span></label>
      <label class="check"><input type="checkbox" name="returned"${v.returned ? ' checked' : ''}><span>${t('f_returned')}</span></label>
    </fieldset>
    <fieldset class="fs">${legend(3, t('f_work_place'))}
      <div class="seg" style="margin-bottom:14px">${radios('work_place', L.WORK_PLACE, v.work_place)}</div>
      <label class="field"><span>${t('f_employer')}</span><select name="employer">${opt(L.EMPLOYER, v.employer, t('f_none'))}</select></label>
      <label class="field"><span>${t('f_income')}</span><select name="income">${opt(L.INCOME, v.income, t('f_none'))}</select></label>
      ${note('lock', t('f_income_hint'))}
    </fieldset>
    <fieldset class="fs">${legend(4, t('f_offers'))}
      <div class="opts">${L.OFFERS.map((o) => `<label class="box"><input type="checkbox" name="offers" value="${o.id}"${offers.includes(o.id) ? ' checked' : ''}><span>${esc(name(o))}</span></label>`).join('')}</div>
    </fieldset>
    <fieldset class="fs">${legend(5, t('f_visibility'))}
      <div class="seg">${radios('visibility', vis, v.visibility || 'class')}</div>
    </fieldset>
    ${action === 'card_create' ? `<label class="check consent"><input type="checkbox" name="consent" required><span>${t('f_consent')}</span></label>` : note('alert', t('f_update_warn'), 'warn')}
    <div class="cta"><button class="btn gold wide">${submitLabel}</button></div>
  </form>`;
}
function professionOptions(sphereId, cur) {
  const list = L.PROFESSIONS.filter((p) => p.s === sphereId);
  return `<option value="">${esc(t(sphereId ? 'f_choose' : 'f_choose_sphere'))}</option>${list.map((p) => `<option value="${p.id}"${cur === p.id ? ' selected' : ''}>${esc(name(p))}</option>`).join('')}`;
}
function institutionOptions(edu, cur) {
  const types = edu === 'college' ? ['college'] : edu === 'university' ? ['university'] : edu === 'college_university' ? ['college', 'university'] : [];
  const list = L.INSTITUTIONS.filter((i) => types.includes(i.parent));
  return `<option value="">${esc(t('f_none'))}</option>${list.map((i) => `<option value="${i.id}"${cur === i.id ? ' selected' : ''}>${esc(name(i))}</option>`).join('')}`;
}
function bindCardForm() {
  S.actions.sphere = (el) => { el.form.profession.innerHTML = professionOptions(el.value); };
  S.actions.edu = (el) => {
    const f = el.form;
    f.institution.innerHTML = institutionOptions(el.value);
    $('#inst-wrap').hidden = el.value === 'school' || el.value === 'courses';
  };
  const f = $('.cardform');
  if (f) $('#inst-wrap').hidden = ['school', 'courses'].includes(f.edu.value);
}
function readCard(f) {
  const offers = [...f.querySelectorAll('input[name="offers"]:checked')].map((x) => x.value);
  return {
    sphere: f.sphere.value, profession: f.profession.value, edu: f.edu.value,
    institution: ['school', 'courses'].includes(f.edu.value) ? '' : f.institution.value,
    studied_away: f.studied_away.checked, returned: f.returned.checked, work_place: f.work_place.value,
    employer: f.employer.value, income: f.income.value, offers, visibility: f.visibility.value,
  };
}

async function parentNew(token) {
  const info = await call('parent_class_info', { p_parent_token: token });
  if (info.error) return view(errBox(info.error));
  const cls = clsName(info.class);
  view(`<header class="page-h"><p class="eyebrow">${esc(cls)}</p><h1>${t('p_title')}</h1></header>
    <ul class="promises"><li>${ic('lock')}<span>${t('p_b1')}</span></li><li>${ic('eye')}<span>${t('p_b2')}</span></li><li>${ic('checkc')}<span>${t('p_b3')}</span></li></ul>
    ${cardForm({}, t('f_save'), 'card_create')}`);
  bindCardForm();
  S.actions.card_create = async (f) => {
    const card = readCard(f);
    if (!card.offers.length) return toast(terr('bad_offers'));
    const r = await call('create_card', { p_parent_token: token, p_card: card, p_consent: f.consent.checked });
    if (r.error) return toast(terr(r.error));
    if (S.demo) S.demoApi.meta.cards[r.card_id] = r.edit_token;
    else remember({ kind: 'parent', token: r.edit_token, n: r.number, cls });
    view(`<div class="done-h">${mi('checkc', 'xl ok')}<h1>${esc(t('p_created', { n: r.number }))}</h1><p class="sub">${t('p_created_sub')}</p></div>
      ${shareBox(t('link_teacher'), absLink(`e/${r.edit_token}`), { warn: t('p_secret'), icon: 'key' })}
      <a class="btn gold wide" href="${href(`e/${r.edit_token}`)}">${t('p_open_card')}</a>`);
  };
}

async function parentCard(token) {
  const d = await call('parent_view', { p_edit_token: token });
  if (d.error) return view(errBox(d.error));
  const k = d.card;
  const rq = d.requests;
  const active = d.meetings.find((x) => ['proposed', 'confirmed'].includes(x.status) && new Date(x.starts_at).getTime() > api().now() - 2 * 3600e3);
  const status = k.hidden ? ['status_hidden', ''] : k.approved ? ['status_visible', 'b-ok'] : ['status_pending', 'b-warn'];
  const defTime = S.demo ? Date.now() + 10 * 60e3 : (() => { const x = new Date(Date.now() + 24 * 3600e3); x.setHours(14, 0, 0, 0); return x.getTime(); })();
  const small = rq.pending < 3;
  const order = L.OFFERS.map((o) => o.id);
  const offers = [...k.offers].sort((x, y) => order.indexOf(x) - order.indexOf(y));
  const places = ['school', 'video', 'work'].filter((p) => !(small && p === 'work'));
  const formats = offers.filter((o) => !(small && o !== 'talk'));
  const seg = (nm, items, label) => `<div class="seg">${items.map((v, i) => `<label><input type="radio" name="${nm}" value="${v}"${i === 0 ? ' checked' : ''}><span>${esc(label(v))}</span></label>`).join('')}</div>`;
  const propose = !active && rq.pending > 0 ? `
    <form class="card" data-a="propose">
      <h3 class="card-h">${ic('calendar')}${t('e_propose_title')}</h3>
      ${rq.quorum ? '' : note('alert', t('e_small'))}
      <label class="field"><span>${t('e_when')}</span><input type="datetime-local" name="at" required value="${localInput(defTime)}"></label>
      <div class="field"><span>${t('e_place')}</span>${seg('place', places, placeName)}</div>
      <div class="field"><span>${t('e_format')}</span>${seg('format', formats, offerName)}</div>
      <button class="btn gold wide">${t('e_propose')}</button></form>` : '';
  const meetingRow = (x) => {
    const live = ['confirmed', 'done'].includes(x.status);
    return `<article class="card meet">
      <div class="mhead">${mi('calendar', 'gold')}<div><b>${esc(when(x.starts_at))}</b><small>${esc(placeName(x.place))} · ${esc(offerName(x.format))}</small></div>${stBadge(x.status)}</div>
      <p class="muted sm">${esc(t('e_meeting_counts', { r: x.requests, c: x.confirmations }))}</p>
      ${x.status === 'proposed' ? note('clock', t('e_wait_teacher')) : ''}
      ${live ? `<button class="btn gold wide" data-a="reveal" data-id="${x.id}">${ic('key')}${t('e_show_code')}</button><div id="code-${x.id}"></div>` : ''}
      ${live ? `<div class="nextstep"><span class="lbl">${t('e_next')}</span><div class="row wrap">${['visit', 'task', 'none'].map((v) => `<button class="chip${x.next_step === v ? ' on' : ''}" data-a="next" data-id="${x.id}" data-v="${v}">${t(`next_${v}`)}</button>`).join('')}</div></div>` : ''}
      ${['proposed', 'confirmed'].includes(x.status) ? `<button class="linkbtn danger" data-a="p_cancel" data-id="${x.id}">${ic('x')}${t('e_cancel')}</button>` : ''}
    </article>`;
  };
  view(`<header class="page-h"><p class="eyebrow">${esc(clsName(d.class))}</p><h1>${esc(t('e_title', { n: k.number }))}</h1></header>
    <section class="mycard" style="${paint(k.sphere)}">${ava(`${k.sphere}${k.number}`, k.sphere, 'mydoor')}
      <div><b>${esc(prof(k.profession))}</b><small>${esc(sphere(k.sphere))} · ${esc(eduName(k.edu))}</small><span class="badge ${status[1]}">${t(status[0])}</span></div></section>
    <section class="card">
      <div class="reqs-top"><div class="bignum">${rq.total}</div><div><b>${t('e_requests_title', { n: rq.total })}</b>${rq.pending ? `<small>${esc(t('e_requests_sub', { p: rq.pending }))}</small>` : ''}</div>${rq.pending ? seats(rq.pending) : ''}</div>
      ${rq.pending ? `<div class="row wrap fmt">${offers.filter((o) => n(rq[o])).map((o) => `<span class="badge">${ic(o)}${esc(offerName(o))} · ${n(rq[o])}</span>`).join('')}</div>` : ''}
      ${rq.quorum ? note('users', t('e_quorum'), 'ok') : ''}
    </section>
    ${propose}
    ${d.meetings.map(meetingRow).join('')}
    <div class="row wrap actions"><a class="btn ghost" href="${href(`e/${token}/edit`)}">${ic('edit')}${t('e_edit')}</a>
      <button class="btn ghost danger" data-a="p_delete">${ic('trash')}${t('e_delete')}</button></div>`);
  const again = () => parentCard(token);
  S.actions.propose = async (f) => {
    const r = await call('propose_meeting', { p_edit_token: token, p_starts_at: new Date(f.at.value).toISOString(), p_place: f.place.value, p_format: f.format.value });
    if (r.error) return toast(terr(r.error));
    toast(t('e_proposed_ok'));
    again();
  };
  S.actions.reveal = async (el) => {
    const r = await call('parent_meeting', { p_edit_token: token, p_meeting_id: el.dataset.id, p_action: 'reveal' });
    const box = $(`#code-${el.dataset.id}`);
    if (r.error) { box.innerHTML = note('clock', r.error === 'too_early' ? t('e_too_early') : terr(r.error), 'warn'); return; }
    el.hidden = true;
    box.innerHTML = `<div class="codeshow"><small>${t('e_code_title')}</small><div class="bigcode">${esc(r.code)}</div>
      <p class="${r.expired ? 'err' : ''}">${r.expired ? t('e_code_expired') : esc(t('e_code_hint', { until: when(r.valid_until) }))}</p></div>`;
  };
  S.actions.p_cancel = async (el) => {
    const r = await call('parent_meeting', { p_edit_token: token, p_meeting_id: el.dataset.id, p_action: 'cancel' });
    if (r.error) toast(terr(r.error));
    again();
  };
  S.actions.next = async (el) => {
    const r = await call('parent_meeting', { p_edit_token: token, p_meeting_id: el.dataset.id, p_action: 'next', p_value: el.dataset.v });
    if (r.error) toast(terr(r.error)); else toast(t('e_next_set', { v: t(`next_${el.dataset.v}`) }));
    again();
  };
  S.actions.p_delete = async () => {
    if (!confirm(t('e_delete_q'))) return;
    const r = await call('delete_card', { p_edit_token: token });
    if (r.error) return toast(terr(r.error));
    store.set('saved', store.get('saved', []).filter((s) => s.token !== token));
    view(empty('checkc', t('e_deleted'), '', `<a class="btn ghost" href="${href('')}">${t('home')}</a>`));
  };
}

async function parentEdit(token) {
  const d = await call('parent_view', { p_edit_token: token });
  if (d.error) return view(errBox(d.error));
  view(`<header class="page-h"><p class="eyebrow">${esc(clsName(d.class))}</p><h1>${esc(t('e_title', { n: d.card.number }))}</h1></header>
    ${cardForm(d.card, t('f_update'), 'card_update')}
    <a class="btn ghost wide" href="${href(`e/${token}`)}">${t('back')}</a>`);
  bindCardForm();
  S.actions.card_update = async (f) => {
    const card = readCard(f);
    if (!card.offers.length) return toast(terr('bad_offers'));
    const r = await call('update_card', { p_edit_token: token, p_card: card });
    if (r.error) return toast(terr(r.error));
    location.hash = href(`e/${token}`);
  };
}

// ───────── карта зала (экран на финале) ─────────

async function hall(code) {
  let last = '';
  const tick = async () => {
    let d;
    try { d = await call('class_map', { p_code: code, p_device: null }); } catch { return; }
    if (d.error) { view(errBox(d.error)); return; }
    const sig = JSON.stringify([d.cards, d.guess]);
    if (sig === last) return; // перерисовываем только новое, иначе анимация дверей мигает каждые 5 секунд
    last = sig;
    S.map = { ...d, code };
    const own = d.class ? d.cards.filter((k) => k.scope === 'class') : d.cards;
    const tr = truthOf(own);
    const gq = d.guess?.q || {};
    // крупно — что на самом деле в классе; ниже, если ответили 3+ учеников, — что они думали
    const facts = own.length ? `<div class="hall-facts">${GQ.map((q) => `<div class="hf">
        <b>${tr[q]}<small> / ${own.length}</small></b><span>${t(`q_${q}`)}</span>
        ${gq[q] ? `<em>${esc(t('t_guess_row', { g: gq[q].guess, r: gq[q].truth }))}</em>` : ''}</div>`).join('')}</div>
      <p class="hall-sub">${esc(t('hall_facts', { n: own.length }))}${d.guess ? ` · ${esc(t('t_guess_n', { n: d.guess.devices }))}` : ''}</p>` : '';
    view(`<div class="hall"><p class="eyebrow">${d.class ? esc(clsName(d.class)) : ''}</p><h1>${t('hall_title')}</h1>
      <p class="hall-n">${esc(d.class ? t('doors_open', { n: own.length }) : t('hall_count', { n: d.cards.length }))}</p>
      ${facts}
      <div class="doors big">${d.cards.map(door).join('')}</div></div>`, { wide: true, dark: true });
  };
  await tick();
  S.timer = setInterval(tick, 5000);
}

// ───────── демо ─────────

async function ensureDemo() {
  if (!S.demoApi) {
    const { loadDemo } = await import('./demo.js');
    S.demoApi = await loadDemo(lang());
  }
  return S.demoApi.meta;
}

// ───────── маршрутизация ─────────

async function route() {
  clearInterval(S.timer);
  S.actions = {};
  S.dirty = false;
  closeSheet(true);
  let parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  S.demo = parts[0] === 'demo';
  if (S.demo) parts = parts.slice(1);
  S.role = S.demo ? ROLE_OF[parts[0] || ''] || '' : '';
  chrome();
  try {
    if (S.demo) {
      const meta = await ensureDemo();
      if (!parts.length || parts[0] === 'student') return await classMap(meta.code);
      if (parts[0] === 'teacher') return await teacher(meta.teacher);
      if (parts[0] === 'psych') return await psych(meta.psych);
      if (parts[0] === 'parent' && parts[1] === 'new') return await parentNew(meta.parent);
      if (parts[0] === 'parent') {
        const cardId = meta.lastCard && meta.cards[meta.lastCard] ? meta.lastCard : Object.keys(meta.cards)[0];
        await parentCard(meta.cards[cardId]);
        $('#main').insertAdjacentHTML('beforeend', `<a class="btn ghost wide" href="#/demo/parent/new">${ic('plus')}${t('demo_parent_new')}</a>`);
        return;
      }
    }
    const [p0, p1, p2] = parts;
    if (!p0) return await home();
    if (p0 === 'c' && p1) return await classMap(p1.toUpperCase());
    if (p0 === 'city') return await classMap(null);
    if (p0 === 'me') return await me();
    if (p0 === 'new') return await newClass();
    if (p0 === 't' && p1) return await teacher(p1);
    if (p0 === 'p' && p1) return await parentNew(p1);
    if (p0 === 'e' && p1 && p2 === 'edit') return await parentEdit(p1);
    if (p0 === 'e' && p1) return await parentCard(p1);
    if (p0 === 's' && p1) return await psych(p1);
    if (p0 === 'hall' && p1) return await hall(p1.toUpperCase());
    return await home();
  } catch (e) {
    console.error(e);
    fail(e);
  }
}

// ───────── события ─────────

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el || el.tagName === 'FORM') return;
  const a = el.dataset.a;
  if (a === 'copy') { e.preventDefault(); copy(el.dataset.text); return; }
  if (a === 'share') { e.preventDefault(); share(el.dataset.text); return; }
  if (a === 'lang') { setLang(el.dataset.l); route(); return; }
  if (a === 'theme') {
    const dark = document.documentElement.dataset.theme !== 'dark';
    if (dark) document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme;
    try { localStorage.setItem('40esik:theme', dark ? 'dark' : 'light'); } catch {}
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#121517' : '#f9f9f9');
    chrome();
    return;
  }
  if (a === 'demo_help') {
    const box = $('.demohelp');
    box.hidden = !box.hidden;
    el.setAttribute('aria-expanded', String(!box.hidden));
    return;
  }
  if (a === 'demo_reset') {
    import('./demo.js').then(async ({ resetDemo }) => {
      S.demoApi = await resetDemo(lang());
      store.set('demo:path', []);
      store.set('demo:device', null);
      Object.keys(localStorage).filter((k) => k.startsWith('demo:map:') || k.startsWith('demo:tlinks:') || k.startsWith('demo:guess:')).forEach((k) => localStorage.removeItem(k));
      toast(t('demo_reset_done'));
      if (location.hash === '#/demo/student') route(); else location.hash = '#/demo/student';
    });
    return;
  }
  const fn = S.actions[a];
  if (fn) { e.preventDefault(); Promise.resolve(fn(el, e)).catch(fail); }
});
document.addEventListener('submit', (e) => {
  const f = e.target;
  const fn = S.actions[f.dataset.a];
  if (!fn) return;
  e.preventDefault();
  if (f.dataset.busy) return; // второе нажатие, пока первое ещё идёт по сети
  f.dataset.busy = '1';
  const btns = [...f.querySelectorAll('button')];
  btns.forEach((b) => { b.disabled = true; });
  Promise.resolve(fn(f, e)).catch(fail).finally(() => { delete f.dataset.busy; btns.forEach((b) => { b.disabled = false; }); });
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (!el) return;
  const fn = S.actions[el.dataset.change];
  if (fn) fn(el, e);
});
// клетки кода: только цифры (или буквы и цифры для кода класса), заглавными
document.addEventListener('input', (e) => {
  const el = e.target;
  const live = el.closest?.('[data-input]');
  if (live) { S.actions[live.dataset.input]?.(live, e); return; }
  if (!el.matches || !el.matches('.otp input')) return;
  const v = el.value.toUpperCase().replace(el.inputMode === 'numeric' ? /\D/g : /[^A-Z0-9]/g, '').slice(0, el.maxLength);
  if (v !== el.value) el.value = v;
  paintOtp(el);
});
document.addEventListener('focusin', (e) => { if (e.target.matches?.('.otp input')) paintOtp(e.target); });
document.addEventListener('focusout', (e) => { if (e.target.matches?.('.otp input')) paintOtp(e.target); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#sheet').classList.contains('open')) S.actions.close_sheet?.();
});
// Фон — размытые виды Актобе (Wikimedia Commons, авторы в docs/CREDITS.md). Картинки уже размыты и весят по нескольку КБ,
// поэтому в браузере нет дорогого filter: blur. Листаются сами раз в 7 с; на вкладке в фоне и при «уменьшить движение» стоят.
const BG = [1, 2, 3, 4, 5, 6].map((n) => `img/aktobe/${n}.jpg`);
function backdrop() {
  const track = $('.bg-track');
  if (!track) return;
  track.innerHTML = [...BG, BG[0]].map((u) => `<i style="background-image:url('${u}')"></i>`).join('');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let i = 0;
  setInterval(() => {
    if (document.hidden) return;
    i += 1;
    track.style.transition = 'transform 1.4s cubic-bezier(.45, 0, .2, 1)';
    track.style.transform = `translateX(${-i * 100}%)`;
    if (i === BG.length) {
      setTimeout(() => { track.style.transition = 'none'; track.style.transform = 'none'; i = 0; }, 1500);
    }
  }, 7000);
}
backdrop();
window.addEventListener('hashchange', route);

setLang(lang());
route();
flushQueue();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
