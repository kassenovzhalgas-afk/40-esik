// 40 есік — интерфейс: ученик, родитель, учитель, психолог, карта зала и демо-класс.
import * as L from './lists.js';
import { t, terr, lang, setLang, name } from './i18n.js';
import { remoteApi, OfflineError } from './api.js';
import { WAGES, RENT } from './data.js';

const LIVE = remoteApi();
const S = { demo: false, demoApi: null, actions: {}, timer: null, filter: { kind: 'all', sphere: '' }, map: null };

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
const offerName = (id) => name(byId(L.OFFERS, id));
const placeName = (id) => t(`pl_${id}`);
const incomeName = (id) => name(byId(L.INCOME, id));
const clsName = (c) => `${c.grade} «${c.letter || ''}»${c.school ? `, ${c.school}` : ''}`;
const COLORS = ['#0f7c83', '#8a5a00', '#c0392b', '#6c4bb4', '#1d7a36', '#2471a3', '#b9770e', '#a93263', '#117864', '#7d6608', '#5b2c6f', '#d35400', '#1f618d', '#239b56', '#943126', '#4d5656'];
const color = (sphereId) => COLORS[Math.max(0, L.SPHERES.findIndex((s) => s.id === sphereId)) % COLORS.length];

function when(iso) {
  return new Intl.DateTimeFormat(lang() === 'kz' ? 'kk-KZ' : 'ru-RU', {
    day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso));
}
function localInput(ms) {
  const d = new Date(ms);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function toast(msg, ms = 3500) {
  const el = $('#toast');
  el.textContent = msg;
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
function shareBox(label, text, { warn = '' } = {}) {
  return `<div class="linkbox"><b>${esc(label)}</b>${warn ? `<p class="warn">${esc(warn)}</p>` : ''}
    <code>${esc(text)}</code>
    <div class="row"><button class="btn small" data-a="copy" data-text="${esc(text)}">${t('copy')}</button>
    <button class="btn small ghost" data-a="share" data-text="${esc(text)}">${t('share')}</button></div></div>`;
}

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

function view(html) {
  const demoBar = S.demo ? `
    <div class="demobar">
      <div class="ribbon">${t('demo_ribbon')}</div>
      <nav class="roles">
        <a href="#/demo/student">${t('role_student')}</a>
        <a href="#/demo/me">${t('role_me')}</a>
        <a href="#/demo/parent">${t('role_parent')}</a>
        <a href="#/demo/teacher">${t('role_teacher')}</a>
        <a href="#/demo/psych">${t('role_psych')}</a>
        <button data-a="demo_reset" title="${esc(t('demo_reset'))}">↺</button>
      </nav>
      <details><summary>?</summary><p>${t('demo_hint')}</p></details>
    </div>` : '';
  $('#main').innerHTML = demoBar + html;
  if (S.lastHash !== location.hash) { S.lastHash = location.hash; window.scrollTo(0, 0); }
}
function fail(e) {
  const msg = e instanceof OfflineError ? t('offline') : e.message === 'no_server' ? '' : t('error', { e: e.message });
  if (e.message === 'no_server') {
    view(`<div class="card"><p>${t('no_server')}</p>
      <a class="btn wide" href="#/demo">${t('demo_jury')}</a></div>`);
    return;
  }
  view(`<div class="card"><p class="err">${esc(msg)}</p><a class="btn ghost" href="${href('')}">${t('home')}</a></div>`);
}
function errBox(code) {
  return `<div class="card"><p class="err">${esc(terr(code))}</p><a class="btn ghost" href="${href('')}">${t('home')}</a></div>`;
}
function headerRender() {
  $('#lang-kz').classList.toggle('on', lang() === 'kz');
  $('#lang-ru').classList.toggle('on', lang() === 'ru');
  $('#home-link').setAttribute('href', href(''));
}

// ───────── главная ─────────

async function home() {
  const code = store.get('my_code');
  const saved = store.get('saved', []);
  view(`
    <section class="hero"><h1>40 есік</h1><p>${t('tagline')}</p></section>
    ${code ? `<a class="btn wide" href="${href(`c/${esc(code)}`)}">${t('my_class_map')} · ${esc(code)}</a>` : ''}
    <form class="card" data-a="go_code">
      <label>${t('home_code')}
        <input name="code" required maxlength="6" autocomplete="off" autocapitalize="characters" placeholder="ABC234" class="code-input"></label>
      <small class="muted">${t('home_code_hint')}</small>
      <button class="btn wide">${t('open')}</button>
    </form>
    <nav class="list">
      <a href="${href('me')}">${t('my_requests')}</a>
      <a href="${href('city')}">${t('city_map')}</a>
      <a href="${href('new')}">${t('teacher_new')}</a>
      <a href="#/demo/student">${t('demo_jury')}<small>${t('demo_jury_hint')}</small></a>
    </nav>
    ${saved.length ? `<h3>${t('saved_here')}</h3><nav class="list">${saved.map((s) => `
      <a href="#/${s.kind === 'teacher' ? 't' : 'e'}/${esc(s.token)}">${esc(s.kind === 'teacher'
        ? t('saved_teacher', { cls: s.cls }) : t('saved_parent', { n: s.n, cls: s.cls }))}</a>`).join('')}</nav>` : ''}
    <p class="muted center">${t('privacy_line')}</p>`);
  S.actions.go_code = (f) => {
    const c = f.code.value.trim().toUpperCase();
    if (c) location.hash = href(`c/${c}`);
  };
}

function remember(entry) {
  const saved = store.get('saved', []).filter((s) => s.token !== entry.token);
  saved.unshift(entry);
  store.set('saved', saved.slice(0, 10));
}

// ───────── карта класса / города ─────────

function pathLine(k) {
  return name(byId(L.EDU, k.edu));
}
function doorTile(k) {
  const tags = [
    k.returned ? `<span class="tag">${t('returned')}</span>` : '',
    k.scope === 'school' ? `<span class="tag soft">${t('scope_school')}</span>` : '',
    k.scope === 'city' && S.map?.class ? `<span class="tag soft">${t('scope_city')}</span>` : '',
  ].join('');
  return `<button class="door" style="--c:${color(k.sphere)}" data-a="open_card" data-id="${k.id}">
    <span class="num">${k.scope === 'class' ? t('card_n', { n: k.number }) : '&nbsp;'}</span>
    <b class="prof">${esc(prof(k.profession))}</b>
    <span class="sph">${esc(sphere(k.sphere))}</span>
    <span class="path">${esc(pathLine(k))}</span>
    <span class="tags">${tags}</span>
    <span class="meta">${k.requested ? `✓ ${t('you_requested')}` : k.interest ? esc(t('want_n', { n: k.interest })) : ''}${k.meeting ? ` · 📅 ${esc(when(k.meeting.starts_at))}` : ''}</span>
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

async function classMap(code) {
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
  S.map = { ...data, code };
  const cards = data.cards.filter(passes);
  const used = new Set(data.cards.map((k) => k.sphere));
  const chip = (kind) => `<button class="chip ${S.filter.kind === kind ? 'on' : ''}" data-a="filter" data-kind="${kind}">${t(`filter_${kind}`)}</button>`;
  view(`
    <h2>${data.class ? esc(t('class_title', { grade: data.class.grade, letter: data.class.letter })) : t('city_title')}</h2>
    ${data.class ? `<p class="muted">${esc(data.class.school)}</p>` : `<p class="muted">${t('city_hint')}</p>`}
    ${cachedAt ? `<p class="warn">${esc(t('offline_map', { time: when(new Date(cachedAt).toISOString()) }))}</p>` : ''}
    <div class="filters">${chip('all')}${chip('no_uni')}${chip('college')}${chip('returned')}
      <select data-change="sphere_filter"><option value="">${t('all_spheres')}</option>
        ${L.SPHERES.filter((s) => used.has(s.id)).map((s) => `<option value="${s.id}" ${S.filter.sphere === s.id ? 'selected' : ''}>${esc(name(s))}</option>`).join('')}
      </select></div>
    ${data.cards.length ? (cards.length ? `<div class="doors">${cards.map(doorTile).join('')}</div>` : `<p class="muted">${t('no_cards_filter')}</p>`)
      : `<p class="card muted">${t('no_cards')}</p>`}
    ${!data.class ? `<a class="btn ghost wide" href="${href('')}">${t('home_code')}</a>` : `<a class="btn ghost wide" href="${href('me')}">${t('my_requests')}</a>`}
    <div id="sheet"></div>`);
  S.actions.filter = (el) => { S.filter.kind = el.dataset.kind; classMap(code); };
  S.actions.sphere_filter = (el) => { S.filter.sphere = el.value; classMap(code); };
  S.actions.open_card = (el) => openSheet(byId(data.cards, el.dataset.id));
}

function numbersBlock(sphereId) {
  const sp = byId(L.SPHERES, sphereId);
  const s = (S.map?.summaries || []).find((x) => x.sphere === sphereId);
  let html = `<div class="numbers"><h4>${t('numbers_title')}</h4>`;
  html += s ? `<p>${esc(t('numbers_parents', { n: s.n, median: incomeName(s.median), min: incomeName(s.min), max: incomeName(s.max) }))}</p>`
    : `<p class="muted">${t('numbers_parents_none')}</p>`;
  const w = WAGES && (sp?.bns ? WAGES.sectors[sp.bns] : WAGES.all);
  const tg = (v) => `${Math.round(v).toLocaleString('ru-RU')} ₸`;
  if (w) {
    html += `<p><b>${esc(t('numbers_wage', { sector: name(w) }))}</b></p><table class="nums">
      <tr><td>${t('city_aktobe_region')}</td><td>${tg(w.aktobe)}</td></tr>
      <tr><td>${t('city_astana')}</td><td>${tg(w.astana)}</td></tr>
      <tr><td>${t('city_almaty')}</td><td>${tg(w.almaty)}</td></tr></table>
      <p class="src">${esc(t('numbers_src', { src: WAGES.src }))}</p>`;
  }
  if (RENT) {
    html += `<p><b>${t('numbers_rent')}</b></p><table class="nums">
      <tr><td>${t('city_aktobe')}</td><td>${tg(RENT.aktobe)}</td></tr>
      <tr><td>${t('city_astana')}</td><td>${tg(RENT.astana)}</td></tr>
      <tr><td>${t('city_almaty')}</td><td>${tg(RENT.almaty)}</td></tr></table>
      <p class="src">${esc(t('numbers_src', { src: RENT.src }))}</p>`;
  }
  return `${html}</div>`;
}

function openSheet(k) {
  const code = S.map.code;
  const inst = k.institution ? byId(L.INSTITUTIONS, k.institution) : null;
  const steps = [t('path_school')];
  if (k.edu === 'courses') steps.push(t('path_courses'));
  if (k.edu === 'college' || k.edu === 'college_university') steps.push(inst && inst.parent === 'college' ? name(inst) : t('path_college'));
  if (k.edu === 'university' || k.edu === 'college_university') steps.push(inst && inst.parent === 'university' ? name(inst) : t('path_university'));
  steps.push(`${t('path_work')}: ${name(byId(L.WORK_PLACE, k.work_place))}${k.employer ? ` · ${name(byId(L.EMPLOYER, k.employer))}` : ''}`);
  const order = L.OFFERS.map((o) => o.id);
  const offers = [...k.offers].sort((x, y) => order.indexOf(x) - order.indexOf(y)).map((o) => (k.requested
    ? `<button class="btn ghost wide" disabled>${k.requested === o ? '✓ ' : ''}${esc(offerName(o))}</button>`
    : code ? `<button class="btn wide" data-a="request" data-offer="${o}">${esc(t('want', { offer: offerName(o) }))}</button>`
      : `<button class="btn ghost wide" disabled>${esc(offerName(o))}</button>`)).join('');
  $('#sheet').innerHTML = `
    <div class="overlay" data-a="close_sheet"></div>
    <div class="sheet" role="dialog" aria-modal="true" style="--c:${color(k.sphere)}">
      <button class="x" data-a="close_sheet" aria-label="${t('close')}">×</button>
      <span class="num">${k.scope === 'class' ? `${t('card_n', { n: k.number })} · ` : ''}${esc(sphere(k.sphere))}</span>
      <h2>${esc(prof(k.profession))}</h2>
      <div class="tags">${k.studied_away ? `<span class="tag">${t('studied_away')}</span>` : ''}${k.returned ? `<span class="tag">${t('returned')}</span>` : ''}</div>
      <h4>${t('path')}</h4>
      <ol class="steps">${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      ${k.meeting ? `<p class="ok">📅 ${esc(t('meeting_on', { when: when(k.meeting.starts_at), place: placeName(k.meeting.place) }))}</p>` : ''}
      <h4>${t('offers_title')}</h4>
      <div class="stack">${offers}</div>
      ${!code ? `<p class="muted">${t('request_need_code')}</p>` : ''}
      ${k.interest ? `<p class="muted">${esc(t('want_n', { n: k.interest }))}</p>` : ''}
      <div id="req-msg"></div>
      ${numbersBlock(k.sphere)}
      <button class="link" data-a="complain_open">${t('complain')}</button>
      <div id="complain"></div>
    </div>`;
  S.actions.close_sheet = () => { $('#sheet').innerHTML = ''; };
  S.actions.request = async (el) => {
    el.disabled = true;
    const args = { p_code: code, p_device: device(), p_card_id: k.id, p_format: el.dataset.offer };
    let r;
    try { r = await call('request_meeting', args); } catch (e) {
      if (e instanceof OfflineError && !S.demo) {
        const q = store.get(QUEUE, []); q.push(args); store.set(QUEUE, q);
        $('#req-msg').innerHTML = `<p class="warn">${t('request_queued')}</p>`;
        return;
      }
      throw e;
    }
    if (r.error) { toast(terr(r.error)); el.disabled = false; return; }
    let msg = `<p class="ok">${esc(t('request_sent', { offer: offerName(el.dataset.offer) }))}</p>`;
    if (r.meeting_id) msg += `<p>${t('request_joined')}</p>`;
    else {
      let pending = r.pending ?? 1;
      if (S.demo && pending < 3) {
        const { classmatesJoin } = await import('./demo.js');
        await classmatesJoin(S.demoApi, k.id, el.dataset.offer);
        pending = 3;
        toast(t('demo_classmates'), 6000);
      }
      msg += `<p>${esc(t('request_wait', { n: Math.min(pending, 3) }))}</p>${pending < 3 ? `<p class="muted">${t('request_alone')}</p>` : ''}`;
    }
    if (S.demo) S.demoApi.meta.lastCard = k.id;
    k.requested = el.dataset.offer;
    $('#req-msg').innerHTML = msg;
    $('#sheet').querySelectorAll('[data-a="request"]').forEach((b) => { b.disabled = true; });
  };
  S.actions.complain_open = () => {
    $('#complain').innerHTML = `<form class="card" data-a="complain_send">
      <h4>${t('complain_title')}</h4><p class="muted">${t('complain_hint')}</p>
      ${['behavior', 'wrong_info', 'contacts', 'other'].map((r, i) => `<label class="radio"><input type="radio" name="reason" value="${r}" ${i === 0 ? 'checked' : ''}> ${t(`reason_${r}`)}</label>`).join('')}
      <label>${t('complain_body')}<textarea name="body" maxlength="300" rows="3"></textarea></label>
      <button class="btn">${t('send')}</button></form>`;
  };
  S.actions.complain_send = async (f) => {
    const r = await call('complain', { p_card_id: k.id, p_reason: f.reason.value, p_body: f.body.value });
    if (r.error) return toast(terr(r.error));
    $('#complain').innerHTML = `<p class="ok">${t('complain_sent')}</p>`;
  };
}

// ───────── мои запросы ─────────

async function me() {
  const r = await call('my_status', { p_device: device() });
  if (r.error) return view(errBox(r.error));
  const path = store.get(key('path'), []);
  const queued = S.demo ? 0 : store.get(QUEUE, []).length;
  const item = (q) => {
    const m = q.meeting;
    let body = '';
    if (!m) body = `<p class="muted">${q.pending < 3 ? esc(t('me_waiting', { n: q.pending })) : t('me_waiting_parent')}</p>`;
    else if (m.status === 'proposed') body = `<p>${esc(t('me_proposed', { when: when(m.starts_at), place: placeName(m.place) }))}</p>`;
    else {
      body = `<p class="ok">📅 ${esc(t('me_confirmed', { when: when(m.starts_at), place: placeName(m.place) }))}</p>`;
      if (!q.confirmed) {
        body += q.attempts_left <= 0 ? `<p class="err">${t('me_locked')}</p>` : `
          <form class="codeform" data-a="code" data-m="${m.id}">
            <label>${t('me_code')}<input name="code" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required class="code-input" autocomplete="one-time-code"></label>
            <label class="check"><input type="checkbox" name="own"> ${t('me_own_parent')}</label>
            <button class="btn">${t('me_confirm')}</button>
            ${q.attempts_left < 5 ? `<small class="muted">${esc(t('me_attempts_left', { n: q.attempts_left }))}</small>` : ''}
          </form>`;
      } else {
        body += `<p class="ok big">${t('me_confirmed_ok')}</p>${q.own_parent ? `<p class="muted">${t('me_own_parent_note')}</p>` : ''}`;
        if (!q.reflected) body += reflectionForm(m.id, q);
      }
    }
    return `<div class="card" style="--c:${color(q.sphere)}"><span class="num">${t('card_n', { n: q.card_number })} · ${esc(offerName(q.format))}</span>
      <h3>${esc(prof(q.profession))}</h3>${body}</div>`;
  };
  view(`
    <h2>${t('me_title')}</h2>
    ${queued ? `<p class="warn">${esc(t('queue_n', { n: queued }))}</p>` : ''}
    ${r.requests.length ? r.requests.map(item).join('') : `<p class="card muted">${t('me_empty')}</p>`}
    <h2>${t('my_path')}</h2><p class="muted">${t('my_path_hint')}</p>
    ${path.length ? `<ul class="path-list">${path.map((p) => `<li><b>${esc(prof(p.profession))}</b> — ${esc(t(`s_${p.surprise}`))}; ${esc(t(`n_${p.next}`))}; ${'★'.repeat(p.interest)}${'☆'.repeat(5 - p.interest)}</li>`).join('')}</ul>` : ''}
  `);
  S.actions.code = async (f) => {
    const res = await call('confirm_code', { p_device: device(), p_meeting_id: f.dataset.m, p_code: f.code.value.trim(), p_own_parent: f.own.checked });
    if (res.error) {
      const msg = res.error === 'wrong_code' ? t('me_attempts_left', { n: res.left }) : res.error === 'locked' ? t('me_locked')
        : res.error === 'expired' ? t('me_expired') : res.error === 'not_started' ? t('me_not_started') : terr(res.error);
      toast(msg);
      if (res.error !== 'not_started') me();
      return;
    }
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

function reflectionForm(meetingId) {
  const radios = (nm, opts) => opts.map((o, i) => `<label class="pill"><input type="radio" name="${nm}" value="${o}" ${i === 0 ? 'required' : ''}><span>${esc(t(`${nm === 'surprise' ? 's' : 'n'}_${o}`))}</span></label>`).join('');
  return `<form class="card refl" data-a="refl" data-m="${meetingId}">
    <h4>${t('refl_title')}</h4>
    <p>${t('refl_surprise')}</p><div class="pills">${radios('surprise', ['salary', 'path', 'work', 'in_aktobe', 'nothing'])}</div>
    <p>${t('refl_next')}</p><div class="pills">${radios('next', ['task', 'visit', 'other_prof', 'nothing'])}</div>
    <p>${t('refl_interest')}</p><div class="pills">${[1, 2, 3, 4, 5].map((v) => `<label class="pill"><input type="radio" name="interest" value="${v}" ${v === 1 ? 'required' : ''}><span>${v}</span></label>`).join('')}</div>
    <button class="btn">${t('refl_send')}</button></form>`;
}

// ───────── учитель: создать класс ─────────

async function newClass() {
  view(`<h2>${t('new_title')}</h2>
    <form class="card" data-a="create_class">
      <label>${t('new_school')}<input name="school" required minlength="2" maxlength="80" placeholder="${esc(t('new_school_ph'))}"></label>
      <div class="row">
        <label>${t('new_grade')}<select name="grade">${[5, 6, 7, 8, 9, 10, 11, 12].map((g) => `<option ${g === 9 ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
        <label>${t('new_letter')}<input name="letter" maxlength="3" placeholder="А"></label>
        <label>${t('new_students')}<input name="students" type="number" min="0" max="60" value="25"></label>
      </div>
      <label>${t('new_lang')}<select name="lang"><option value="kz" ${lang() === 'kz' ? 'selected' : ''}>Қазақша</option><option value="ru" ${lang() === 'ru' ? 'selected' : ''}>Русский</option></select></label>
      <button class="btn wide">${t('new_create')}</button>
    </form>`);
  S.actions.create_class = async (f) => {
    const r = await call('create_class', { p_school: f.school.value, p_grade: Number(f.grade.value), p_letter: f.letter.value, p_lang: f.lang.value, p_students: Number(f.students.value || 0) });
    if (r.error) return toast(terr(r.error));
    const cls = clsName({ grade: Number(f.grade.value), letter: f.letter.value.toUpperCase(), school: f.school.value.trim() });
    store.set(key(`tlinks:${r.teacher_token}`), { parent: r.parent_token, psych: r.psych_token });
    if (!S.demo) remember({ kind: 'teacher', token: r.teacher_token, cls });
    const parentLink = absLink(`p/${r.parent_token}`);
    view(`<h2>${t('created_title')}</h2>
      <div class="card center"><small>${t('created_code')}</small><div class="bigcode">${esc(r.code)}</div></div>
      ${shareBox(t('link_parents'), t('parents_text', { cls, link: parentLink }))}
      ${shareBox(t('link_students'), t('students_text', { code: r.code, link: absLink(`c/${r.code}`) }))}
      ${shareBox(t('link_psych'), absLink(`s/${r.psych_token}`))}
      ${shareBox(t('link_teacher'), absLink(`t/${r.teacher_token}`), { warn: t('link_teacher_warn') })}
      <a class="btn wide" href="${href(`t/${r.teacher_token}`)}">${t('open_dashboard')}</a>`);
  };
}

// ───────── учитель: панель класса ─────────

const stName = (s) => t(`st_${s}`);

async function teacher(token) {
  const d = await call('teacher_dashboard', { p_token: token });
  if (d.error) return view(errBox(d.error));
  const c = d.class;
  const m = d.metric;
  const pct = m.students ? Math.round((100 * m.confirmed) / m.students) : 0;
  const links = store.get(key(`tlinks:${token}`), {});
  const newCards = d.cards.filter((k) => !k.approved && !k.hidden);
  const withReq = d.cards.filter((k) => k.pending > 0);
  const cardLine = (k) => `<b>${t('card_n', { n: k.number })}</b> ${esc(prof(k.profession))} <span class="muted">· ${esc(sphere(k.sphere))} · ${esc(name(byId(L.EDU, k.edu)))}${k.institution ? ` · ${esc(name(byId(L.INSTITUTIONS, k.institution)))}` : ''} · ${esc(t(`v_${k.visibility}`))}</span>`;
  const fwd = (k) => t('t_forward_text', { n: k.number, prof: prof(k.profession), k: k.pending });
  const meetingRow = (x) => {
    const line = esc(t('t_meeting_line', { n: x.card_number, prof: prof(x.profession), when: when(x.starts_at), place: placeName(x.place), format: offerName(x.format) }));
    let act = '';
    if (!x.host) act = `<p class="muted">${esc(t('t_guest', { k: x.my_students }))}</p>`;
    else if (x.status === 'proposed') act = `<div class="row"><button class="btn small" data-a="m_confirm" data-id="${x.id}">${t('t_confirm')}</button><button class="btn small ghost" data-a="m_cancel" data-id="${x.id}">${t('t_cancel')}</button></div>`;
    else if (x.status === 'confirmed' || x.status === 'done') {
      act = `<form class="row" data-a="m_attended" data-id="${x.id}"><label>${t('t_attended_q')}<input name="n" type="number" min="0" max="60" value="${x.attended ?? x.requests}" required></label><button class="btn small">${t('t_attended_set')}</button></form>`;
      if (x.status === 'confirmed') act += `<button class="btn small ghost" data-a="m_cancel" data-id="${x.id}">${t('t_cancel')}</button>`;
      if (x.attended !== null) act += `<p class="ok">${esc(t('t_attended', { a: x.attended, c: x.confirmations }))}</p>`;
    }
    return `<div class="card"><p>${line} <span class="badge">${esc(stName(x.status))}</span></p>
      ${x.complaints_open ? `<p class="err">${esc(t('t_complaints_open', { k: x.complaints_open }))}</p>` : ''}${act}</div>`;
  };
  view(`
    <h2>${t('t_title')}: ${esc(clsName(c))}</h2>
    <div class="row wrap"><span class="badge big">${esc(t('t_code', { code: c.code }))}</span>
      <form class="row" data-a="students"><label>${esc(t('t_students', { n: '' }))}<input name="n" type="number" min="0" max="60" value="${c.students}"></label><button class="btn small ghost">${t('t_edit_students')}</button></form></div>

    <div class="card metric">
      <h3>${t('t_metric')}</h3>
      ${m.final ? `<p class="muted">${t('t_metric_final')}</p>` : `<p class="muted">${esc(t('t_metric_day', { d: Math.min(14, n(m.day) + 1) }))}</p>`}
      <div class="bar"><i style="width:${Math.min(100, pct)}%"></i><b style="left:60%"></b></div>
      <p><b>${esc(t('t_metric_main', { x: m.confirmed, n: m.students, p: pct }))}</b></p>
      <p class="muted">${esc(t('t_metric_sub', { prov: m.provisional, req: m.requesters, appr: m.approved, cards: m.cards, refl: m.reflections, avg: m.interest_avg ?? '—' }))}</p>
    </div>

    ${newCards.length ? `<h3>${t('t_approve_title')}</h3><p class="muted">${t('t_approve_hint')}</p>
      ${newCards.map((k) => `<div class="card">${cardLine(k)}<div class="row"><button class="btn small" data-a="approve" data-id="${k.id}">${t('approve')}</button><button class="btn small ghost" data-a="hide" data-id="${k.id}">${t('hide')}</button></div></div>`).join('')}` : ''}

    <h3>${t('t_requests_title')}</h3>
    ${withReq.length ? withReq.map((k) => `<div class="card"><p><b>${esc(t('t_req_line', { n: k.number, prof: prof(k.profession), k: k.pending }))}</b>
        ${k.pending_other ? `<span class="muted">${esc(t('t_req_other', { k: k.pending_other }))}</span>` : ''}</p>
        ${k.pending < 3 ? `<p class="muted">${t('t_req_small')}</p>` : ''}
        <div class="row"><button class="btn small" data-a="copy" data-text="${esc(fwd(k))}">${t('copy_text')}</button><button class="btn small ghost" data-a="share" data-text="${esc(fwd(k))}">${t('share')}</button></div></div>`).join('')
      : `<p class="muted">—</p>`}

    <h3>${t('t_meetings_title')}</h3>
    ${d.meetings.length ? d.meetings.map(meetingRow).join('') : `<p class="muted">${t('t_no_meetings')}</p>`}

    <h3>${t('t_complaints_title')}</h3>
    ${complaintsList(d.complaints)}

    <h3>${t('t_cards_title')} (${d.cards.length})</h3>
    ${d.cards.map((k) => `<div class="card compact">${cardLine(k)} <span class="badge">${esc(k.hidden ? t('status_hidden') : k.approved ? t('status_visible') : t('status_pending'))}</span>
      ${k.approved ? `<button class="btn small ghost" data-a="${k.hidden ? 'unhide' : 'hide'}" data-id="${k.id}">${k.hidden ? t('unhide') : t('hide')}</button>` : ''}</div>`).join('')}

    <h3>${t('t_links_title')}</h3>
    ${links.parent ? shareBox(t('link_parents'), t('parents_text', { cls: clsName(c), link: absLink(`p/${links.parent}`) })) : ''}
    ${shareBox(t('link_students'), t('students_text', { code: c.code, link: absLink(`c/${c.code}`) }))}
    ${links.psych ? shareBox(t('link_psych'), absLink(`s/${links.psych}`)) : ''}
    <div class="row wrap"><button class="btn small ghost" data-a="new_link" data-kind="parent">${t('t_new_parent_link')}</button>
      <button class="btn small ghost" data-a="new_link" data-kind="psych">${t('t_new_psych_link')}</button>
      <a class="btn small ghost" href="${href(`hall/${c.code}`)}">${t('t_hall')}</a></div>`);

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
  S.actions.new_link = async (el) => {
    if (!confirm(t('t_new_link_warn'))) return;
    const r = await call('teacher_new_link', { p_token: token, p_kind: el.dataset.kind });
    if (r.error) return toast(terr(r.error));
    store.set(key(`tlinks:${token}`), { ...links, [el.dataset.kind]: r.token });
    again();
  };
}

function complaintsList(list) {
  if (!list.length) return `<p class="muted">${t('t_no_complaints')}</p>`;
  return list.map((x) => `<div class="card ${x.resolved ? 'compact muted' : ''}">
    <p><b>${t('card_n', { n: x.card_number })} ${esc(prof(x.profession))}</b> · ${esc(t(`reason_${x.reason}`))} · ${esc(when(x.created_at))}</p>
    ${x.body ? `<blockquote>${esc(x.body)}</blockquote>` : ''}
    ${x.resolved ? `<span class="badge">${t('resolve')}</span>` : `<div class="row"><button class="btn small" data-a="c_hide" data-id="${x.card_id}" data-hidden="${x.card_hidden ? 1 : 0}">${x.card_hidden ? t('unhide') : t('hide')}</button>
      <button class="btn small ghost" data-a="resolve" data-id="${x.id}">${t('resolve')}</button></div>`}</div>`).join('');
}

// ───────── психолог ─────────

async function psych(token) {
  const d = await call('psych_view', { p_token: token });
  if (d.error) return view(errBox(d.error));
  view(`<h2>${t('psych_title')}</h2><p class="muted">${esc(clsName(d.class))} · ${t('psych_hint')}</p>${complaintsList(d.complaints)}`);
  const run = async (fn, args) => { const r = await call(fn, args); if (r.error) toast(terr(r.error)); psych(token); };
  S.actions.resolve = (el) => run('resolve_complaint', { p_token: token, p_complaint_id: el.dataset.id });
  S.actions.c_hide = (el) => run('psych_card', { p_token: token, p_card_id: el.dataset.id, p_action: el.dataset.hidden === '1' ? 'unhide' : 'hide' });
}

// ───────── родитель: карточка ─────────

function cardForm(v = {}, submitLabel, action) {
  const opt = (items, cur, none) => `${none ? `<option value="">${esc(none)}</option>` : ''}${items.map((i) => `<option value="${i.id}" ${cur === i.id ? 'selected' : ''}>${esc(name(i))}</option>`).join('')}`;
  const radio = (nm, items, cur) => items.map((i, idx) => `<label class="radio"><input type="radio" name="${nm}" value="${i.id}" ${(cur ? cur === i.id : idx === 0) ? 'checked' : ''} data-change="${nm}"> ${esc(name(i))}</label>`).join('');
  const offers = v.offers || ['talk'];
  const vis = ['class', 'parallel', 'school', 'city'].map((id) => ({ id, kz: t(`v_${id}`), ru: t(`v_${id}`) }));
  return `<form class="card cardform" data-a="${action}">
    <label>${t('f_sphere')}<select name="sphere" required data-change="sphere">${opt(L.SPHERES, v.sphere, t('f_choose'))}</select></label>
    <label>${t('f_profession')}<select name="profession" required>${professionOptions(v.sphere, v.profession)}</select></label>
    <fieldset><legend>${t('f_edu')}</legend>${radio('edu', L.EDU, v.edu || 'university')}</fieldset>
    <label id="inst-wrap">${t('f_institution')}<select name="institution">${institutionOptions(v.edu || 'university', v.institution)}</select></label>
    <label class="check"><input type="checkbox" name="studied_away" ${v.studied_away ? 'checked' : ''}> ${t('f_studied_away')}</label>
    <label class="check"><input type="checkbox" name="returned" ${v.returned ? 'checked' : ''}> ${t('f_returned')}</label>
    <fieldset><legend>${t('f_work_place')}</legend>${radio('work_place', L.WORK_PLACE, v.work_place)}</fieldset>
    <label>${t('f_employer')}<select name="employer">${opt(L.EMPLOYER, v.employer, t('f_none'))}</select></label>
    <label>${t('f_income')}<select name="income">${opt(L.INCOME, v.income, t('f_none'))}</select><small class="muted">${t('f_income_hint')}</small></label>
    <fieldset><legend>${t('f_offers')}</legend>${L.OFFERS.map((o) => `<label class="check"><input type="checkbox" name="offers" value="${o.id}" ${offers.includes(o.id) ? 'checked' : ''}> ${esc(name(o))}</label>`).join('')}</fieldset>
    <fieldset><legend>${t('f_visibility')}</legend>${radio('visibility', vis, v.visibility || 'class')}</fieldset>
    ${action === 'card_create' ? `<label class="check consent"><input type="checkbox" name="consent" required> ${t('f_consent')}</label>` : `<p class="warn">${t('f_update_warn')}</p>`}
    <button class="btn wide">${submitLabel}</button></form>`;
}
function professionOptions(sphereId, cur) {
  const list = L.PROFESSIONS.filter((p) => p.s === sphereId);
  return `<option value="">${esc(t('f_choose'))}</option>${list.map((p) => `<option value="${p.id}" ${cur === p.id ? 'selected' : ''}>${esc(name(p))}</option>`).join('')}`;
}
function institutionOptions(edu, cur) {
  const types = edu === 'college' ? ['college'] : edu === 'university' ? ['university'] : edu === 'college_university' ? ['college', 'university'] : [];
  const list = L.INSTITUTIONS.filter((i) => types.includes(i.parent));
  return `<option value="">${esc(t('f_none'))}</option>${list.map((i) => `<option value="${i.id}" ${cur === i.id ? 'selected' : ''}>${esc(name(i))}</option>`).join('')}`;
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
  view(`<h2>${esc(t('p_title', { cls }))}</h2><p class="muted">${t('p_hint')}</p>${cardForm({}, t('f_save'), 'card_create')}`);
  bindCardForm();
  S.actions.card_create = async (f) => {
    const card = readCard(f);
    if (!card.offers.length) return toast(terr('bad_offers'));
    const r = await call('create_card', { p_parent_token: token, p_card: card, p_consent: f.consent.checked });
    if (r.error) return toast(terr(r.error));
    if (S.demo) S.demoApi.meta.cards[r.card_id] = r.edit_token;
    else remember({ kind: 'parent', token: r.edit_token, n: r.number, cls });
    view(`<h2>${esc(t('p_created', { n: r.number }))}</h2>
      ${shareBox(t('link_teacher'), absLink(`e/${r.edit_token}`), { warn: t('p_secret') })}
      <a class="btn wide" href="${href(`e/${r.edit_token}`)}">${t('p_open_card')}</a>`);
  };
}

async function parentCard(token) {
  const d = await call('parent_view', { p_edit_token: token });
  if (d.error) return view(errBox(d.error));
  const k = d.card;
  const rq = d.requests;
  const active = d.meetings.find((x) => ['proposed', 'confirmed'].includes(x.status) && new Date(x.starts_at).getTime() > api().now() - 2 * 3600e3);
  const status = k.hidden ? t('status_hidden') : k.approved ? t('status_visible') : t('status_pending');
  const defTime = S.demo ? Date.now() + 10 * 60e3 : (() => { const x = new Date(Date.now() + 24 * 3600e3); x.setHours(14, 0, 0, 0); return x.getTime(); })();
  const small = rq.pending < 3;
  const propose = !active && rq.pending > 0 ? `
    <form class="card" data-a="propose"><h3>${t('e_propose_title')}</h3>
      ${rq.quorum ? '' : `<p class="muted">${t('e_small')}</p>`}
      <label>${t('e_when')}<input type="datetime-local" name="at" required value="${localInput(defTime)}"></label>
      <label>${t('e_place')}<select name="place">${['school', 'video', 'work'].filter((p) => !(small && p === 'work')).map((p) => `<option value="${p}">${placeName(p)}</option>`).join('')}</select></label>
      <label>${t('e_format')}<select name="format">${k.offers.filter((o) => !(small && o !== 'talk')).map((o) => `<option value="${o}">${esc(offerName(o))}</option>`).join('')}</select></label>
      <button class="btn wide">${t('e_propose')}</button></form>` : '';
  const meetingRow = (x) => `<div class="card"><p><b>${esc(when(x.starts_at))}</b>, ${esc(placeName(x.place))}, ${esc(offerName(x.format))} <span class="badge">${esc(stName(x.status))}</span></p>
    <p class="muted">${esc(t('e_meeting_counts', { r: x.requests, c: x.confirmations }))}</p>
    ${['confirmed', 'done'].includes(x.status) ? `<button class="btn" data-a="reveal" data-id="${x.id}">${t('e_show_code')}</button><div id="code-${x.id}"></div>` : ''}
    ${['proposed', 'confirmed'].includes(x.status) ? `<button class="btn small ghost" data-a="p_cancel" data-id="${x.id}">${t('e_cancel')}</button>` : ''}
    ${['confirmed', 'done'].includes(x.status) ? `<div class="row wrap"><span>${t('e_next')}:</span>${['visit', 'task', 'none'].map((v) => `<button class="chip ${x.next_step === v ? 'on' : ''}" data-a="next" data-id="${x.id}" data-v="${v}">${t(`next_${v}`)}</button>`).join('')}</div>` : ''}
  </div>`;
  view(`<h2>${esc(t('e_title', { n: k.number }))}</h2>
    <p class="muted">${esc(clsName(d.class))}</p>
    <div class="card" style="--c:${color(k.sphere)}"><h3>${esc(prof(k.profession))}</h3><p>${esc(sphere(k.sphere))} · ${esc(name(byId(L.EDU, k.edu)))}</p>
      <span class="badge">${esc(status)}</span></div>
    <div class="card"><p><b>${esc(t('e_requests', { t: rq.total, p: rq.pending }))}</b></p>
      <p class="muted">${esc(t('e_by_format', rq))}</p>${rq.quorum ? `<p class="ok">${t('e_quorum')}</p>` : ''}</div>
    ${propose}
    ${d.meetings.map(meetingRow).join('')}
    <div class="row wrap"><a class="btn ghost" href="${href(`e/${token}/edit`)}">${t('e_edit')}</a>
      <button class="btn ghost danger" data-a="p_delete">${t('e_delete')}</button></div>`);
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
    if (r.error) { box.innerHTML = `<p class="warn">${r.error === 'too_early' ? t('e_too_early') : esc(terr(r.error))}</p>`; return; }
    box.innerHTML = `<div class="codeshow"><small>${t('e_code_title')}</small><div class="bigcode">${esc(r.code)}</div>
      <p class="${r.expired ? 'err' : 'muted'}">${r.expired ? t('e_code_expired') : esc(t('e_code_hint', { until: when(r.valid_until) }))}</p></div>`;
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
    view(`<div class="card"><p class="ok">${t('e_deleted')}</p><a class="btn ghost" href="${href('')}">${t('home')}</a></div>`);
  };
}

async function parentEdit(token) {
  const d = await call('parent_view', { p_edit_token: token });
  if (d.error) return view(errBox(d.error));
  view(`<h2>${esc(t('e_title', { n: d.card.number }))}</h2>${cardForm(d.card, t('f_update'), 'card_update')}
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
  const tick = async () => {
    let d;
    try { d = await call('class_map', { p_code: code, p_device: null }); } catch { return; }
    if (d.error) return view(errBox(d.error));
    S.map = { ...d, code };
    view(`<div class="hall"><h1>${t('hall_title')}</h1><p>${esc(t('hall_count', { n: d.cards.length }))}</p>
      <div class="doors big">${d.cards.map(doorTile).join('')}</div></div>`);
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
  let parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  S.demo = parts[0] === 'demo';
  if (S.demo) parts = parts.slice(1);
  headerRender();
  document.body.classList.toggle('is-demo', S.demo);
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
        $('#main').insertAdjacentHTML('beforeend', `<a class="btn ghost wide" href="#/demo/parent/new">${t('demo_parent_new')}</a>`);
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
  if (a === 'demo_reset') {
    import('./demo.js').then(async ({ resetDemo }) => {
      S.demoApi = await resetDemo(lang());
      store.set('demo:path', []);
      store.set('demo:device', null);
      location.hash = '#/demo/student';
      route();
    });
    return;
  }
  const fn = S.actions[a];
  if (fn) { e.preventDefault(); Promise.resolve(fn(el, e)).catch(fail); }
});
document.addEventListener('submit', (e) => {
  const f = e.target;
  const fn = S.actions[f.dataset.a];
  if (fn) { e.preventDefault(); Promise.resolve(fn(f, e)).catch(fail); }
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (!el) return;
  const fn = S.actions[el.dataset.change];
  if (fn) fn(el, e);
});
window.addEventListener('hashchange', route);

setLang(lang());
route();
flushQueue();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
