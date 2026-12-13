// 40 есік — встроенный движок демо-класса: те же функции, что в db/api.sql, но в памяти телефона.
// Демо работает без базы и без сети. Поведение сверяется с базой общими тестами (tests/contract.mjs).
import { DICT_KINDS } from './lists.js';

const M = 60e3;
const H = 60 * M;
const D = 24 * H;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const DICT = new Map(Object.entries(DICT_KINDS).map(([k, items]) => [k, new Map(items.map((i) => [i.id, i.parent ?? null]))]));
const inDict = (kind, code, parents) => {
  const m = DICT.get(kind);
  if (typeof code !== 'string' || !m.has(code)) return false;
  return !parents || parents.includes(m.get(code));
};

const bytes = (n) => crypto.getRandomValues(new Uint8Array(n));
const token = () => [...bytes(20)].map((b) => b.toString(16).padStart(2, '0')).join('');
// crypto.randomUUID есть не во всех старых браузерах Android
export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : (() => {
  const b = bytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
})());
const len = (s) => [...String(s ?? '')].length;
const trim = (s) => String(s ?? '').trim();
const str = (v) => (v == null ? null : typeof v === 'string' ? v : JSON.stringify(v));
const nz = (v) => { const s = str(v); return s === '' ? null : s; };
const iso = (t) => (t == null ? null : new Date(t).toISOString());
const schoolKey = (s) => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const E = (error, extra = {}) => ({ error, ...extra });
const count = (arr, f) => arr.reduce((n, x) => n + (f(x) ? 1 : 0), 0);
// round в Postgres: половина — от нуля
const rnd = (x) => { const y = Number(x.toFixed(9)); return Math.sign(y) * Math.round(Math.abs(y)); };
const GUESS_Q = ['city', 'no_uni', 'returned'];

export function emptyState() {
  return { classes: [], cards: [], meetings: [], requests: [], attempts: [], confirmations: [], reflections: [], complaints: [], guesses: [] };
}

export class LocalApi {
  constructor({ state = emptyState(), clock = () => Date.now(), offset = 0 } = {}) {
    this.s = state;
    this.clock = clock;
    this.offset = offset;
    this.onChange = null;
  }

  now() { return this.clock() + this.offset; }
  travel(ms) { this.offset += ms; }

  async call(fn, args = {}) {
    const f = this[`fn_${fn}`];
    if (!f) throw new Error(`unknown function ${fn}`);
    const r = f.call(this, args);
    if (this.onChange) this.onChange();
    return JSON.parse(JSON.stringify(r));
  }

  // ───── служебное ─────

  label(c) { return { school: c.school, grade: c.grade, letter: c.letter, lang: c.lang }; }
  // демо, сохранённое на телефоне до появления «Угадай свой класс», не знает этой таблицы
  guesses() { if (!this.s.guesses) this.s.guesses = []; return this.s.guesses; }
  classBy(field, value) { return this.s.classes.find((c) => c[field] === value) || null; }
  card(id) { return this.s.cards.find((k) => k.id === id) || null; }
  classOf(k) { return this.s.classes.find((c) => c.id === k.class_id); }
  meeting(id) { return this.s.meetings.find((m) => m.id === id) || null; }

  visible(k, kc, v) {
    if (!v) return k.visibility === 'city';
    return k.class_id === v.id || k.visibility === 'city'
      || (k.visibility === 'school' && kc.school_key === v.school_key)
      || (k.visibility === 'parallel' && kc.school_key === v.school_key && kc.grade === v.grade);
  }

  checkCard(p) {
    if (p === null || typeof p !== 'object' || Array.isArray(p)) return 'bad_card';
    const sphere = str(p.sphere);
    if (!inDict('sphere', sphere)) return 'bad_sphere';
    if (!inDict('profession', str(p.profession), [sphere])) return 'bad_profession';
    const edu = str(p.edu);
    if (!inDict('edu', edu)) return 'bad_edu';
    const inst = nz(p.institution);
    if (inst !== null) {
      const parents = edu === 'college' ? ['college'] : edu === 'university' ? ['university'] : ['college', 'university'];
      if (edu === 'school' || edu === 'courses' || !inDict('institution', inst, parents)) return 'bad_institution';
    }
    if (!inDict('work_place', str(p.work_place))) return 'bad_work_place';
    if (nz(p.employer) !== null && !inDict('employer', nz(p.employer))) return 'bad_employer';
    if (nz(p.income) !== null && !inDict('income', nz(p.income))) return 'bad_income';
    if (!Array.isArray(p.offers)) return 'bad_offers';
    if (p.offers.length < 1 || p.offers.length > 3) return 'bad_offers';
    if (p.offers.some((o) => typeof o !== 'string' || !inDict('offer', o))) return 'bad_offers';
    if (!['class', 'parallel', 'school', 'city'].includes(p.visibility == null ? 'class' : str(p.visibility))) return 'bad_visibility';
    for (const b of ['studied_away', 'returned']) if (b in p && typeof p[b] !== 'boolean') return 'bad_bool';
    return null;
  }

  cardFields(p) {
    return {
      sphere: p.sphere, profession: p.profession, edu: p.edu, institution: nz(p.institution),
      studied_away: p.studied_away === true, returned: p.returned === true, work_place: p.work_place,
      employer: nz(p.employer), income: nz(p.income), offers: [...new Set(p.offers)].sort(),
      visibility: p.visibility == null ? 'class' : p.visibility,
    };
  }

  cardJson(k) {
    return {
      id: k.id, number: k.number, sphere: k.sphere, profession: k.profession, edu: k.edu, institution: k.institution,
      studied_away: k.studied_away, returned: k.returned, work_place: k.work_place, employer: k.employer, offers: k.offers,
    };
  }

  pending(cardId) { return count(this.s.requests, (r) => r.card_id === cardId && r.meeting_id === null); }

  activeMeeting(cardId, statuses = ['proposed', 'confirmed']) {
    const now = this.now();
    return this.s.meetings
      .filter((m) => m.card_id === cardId && statuses.includes(m.status) && m.starts_at > now - 2 * H)
      .sort((a, b) => a.starts_at - b.starts_at)[0] || null;
  }

  summaries(key) {
    const groups = new Map();
    for (const k of this.s.cards) {
      if (!k.approved || k.hidden || k.income === null) continue;
      const kc = this.classOf(k);
      if (key === null ? k.visibility !== 'city' : kc.school_key !== key) continue;
      if (!groups.has(k.sphere)) groups.set(k.sphere, []);
      groups.get(k.sphere).push(k.income);
    }
    return [...groups.entries()]
      .filter(([, v]) => v.length >= 5)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([sphere, v]) => {
        v.sort();
        return { sphere, n: v.length, min: v[0], median: v[Math.ceil(v.length / 2) - 1], max: v[v.length - 1] };
      });
  }

  metric(classId) {
    const c = this.s.classes.find((x) => x.id === classId);
    const from = c.created_at - D;
    const to = c.created_at + 14 * D;
    const requested = (meetingId, device) =>
      this.s.requests.some((q) => q.meeting_id === meetingId && q.device === device && q.class_id === classId);
    const mine = [];
    const byMeeting = new Map();
    for (const f of this.s.confirmations) {
      if (f.own_parent) continue;
      const m = this.meeting(f.meeting_id);
      if (!(m.starts_at >= from && m.starts_at < to)) continue;
      if (!byMeeting.has(m.id)) byMeeting.set(m.id, []);
      byMeeting.get(m.id).push(f);
    }
    for (const [mid, list] of byMeeting) {
      const m = this.meeting(mid);
      list.sort((a, b) => a.created_at - b.created_at || (a.device < b.device ? -1 : 1));
      list.forEach((f, i) => { if (requested(mid, f.device)) mine.push({ device: f.device, rn: i + 1, attended: m.attended }); });
    }
    const refl = this.s.reflections.filter((x) => requested(x.meeting_id, x.device));
    const tally = (key) => refl.reduce((o, x) => ({ ...o, [x[key]]: (o[x[key]] || 0) + 1 }), {});
    const avg = refl.length ? Math.round((refl.reduce((a, x) => a + x.interest, 0) / refl.length) * 10) / 10 : null;
    const myCards = this.s.cards.filter((k) => k.class_id === classId);
    return {
      students: c.students,
      confirmed: new Set(mine.filter((x) => x.attended !== null && x.rn <= x.attended).map((x) => x.device)).size,
      provisional: new Set(mine.map((x) => x.device)).size,
      requesters: new Set(this.s.requests.filter((r) => r.class_id === classId).map((r) => r.device)).size,
      cards: myCards.length,
      approved: count(myCards, (k) => k.approved && !k.hidden),
      meetings_done: count(this.s.meetings, (m) => m.status === 'done' && myCards.some((k) => k.id === m.card_id)),
      reflections: refl.length,
      interest_avg: avg,
      surprise: tally('surprise'),
      next: tally('next'),
      day: Math.floor((this.now() - c.created_at) / D),
      guess: this.guessStats(classId),
      final: false,
    };
  }

  // «Угадай свой класс»: средняя ошибка в п.п. (минус — недооценили) и средние доли; округление как round в Postgres
  guessStats(classId) {
    const rows = this.guesses().filter((g) => g.class_id === classId);
    const q = {};
    for (const name of [...new Set(rows.map((g) => g.question))].sort()) {
      const r = rows.filter((g) => g.question === name);
      const avg = (f) => rnd(r.reduce((a, g) => a + f(g), 0) / r.length);
      q[name] = {
        n: r.length,
        under: count(r, (g) => g.guess < g.truth),
        exact: count(r, (g) => g.guess === g.truth),
        over: count(r, (g) => g.guess > g.truth),
        gap: avg((g) => ((g.guess - g.truth) * 100) / g.n),
        guess: avg((g) => (g.guess * 100) / g.n),
        truth: avg((g) => (g.truth * 100) / g.n),
      };
    }
    return { devices: new Set(rows.map((g) => g.device)).size, q };
  }

  cleanup() {
    const now = this.now();
    for (const c of this.s.classes) {
      if (c.metric_final === null && c.created_at < now - 30 * D) c.metric_final = { ...this.metric(c.id), final: true };
    }
    for (const m of this.s.meetings.filter((x) => x.created_at < now - 60 * D)) this.dropMeeting(m.id);
    this.s.requests = this.s.requests.filter((r) => !(r.created_at < now - 60 * D));
    this.s.complaints = this.s.complaints.filter((x) => !(x.resolved && x.created_at < now - 60 * D));
    this.s.guesses = this.guesses().filter((g) => !(g.created_at < now - 60 * D));
  }

  dropMeeting(id) {
    this.s.meetings = this.s.meetings.filter((m) => m.id !== id);
    this.s.attempts = this.s.attempts.filter((a) => a.meeting_id !== id);
    this.s.confirmations = this.s.confirmations.filter((f) => f.meeting_id !== id);
    this.s.reflections = this.s.reflections.filter((x) => x.meeting_id !== id);
    for (const r of this.s.requests) if (r.meeting_id === id) r.meeting_id = null;
  }

  complaintsJson(classId) {
    return this.s.complaints
      .map((x) => ({ x, k: this.card(x.card_id) }))
      .filter(({ k }) => k.class_id === classId)
      .sort((a, b) => (a.x.resolved - b.x.resolved) || (b.x.created_at - a.x.created_at) || byId(a.x, b.x))
      .map(({ x, k }) => ({
        id: x.id, card_id: k.id, card_number: k.number, sphere: k.sphere, profession: k.profession,
        reason: x.reason, body: x.body, resolved: x.resolved, created_at: iso(x.created_at), card_hidden: k.hidden,
      }));
  }

  // ───── учитель ─────

  fn_create_class({ p_school, p_grade, p_letter = '', p_lang = 'ru', p_students = 0 }) {
    if (p_school == null || len(trim(p_school)) < 2 || len(p_school) > 80) return E('bad_school');
    if (p_grade == null || !(p_grade >= 5 && p_grade <= 12)) return E('bad_grade');
    if (!((p_students ?? 0) >= 0 && (p_students ?? 0) <= 60)) return E('bad_students');
    if (len(trim(p_letter ?? '')) > 3) return E('bad_letter');
    let code;
    do code = [...bytes(6)].map((b) => ALPHABET[b % 31]).join('');
    while (this.classBy('code', code));
    const c = {
      id: uuid(), code, school: trim(p_school), school_key: schoolKey(p_school), grade: Number(p_grade),
      letter: trim(p_letter ?? '').toUpperCase(), lang: p_lang === 'kz' ? 'kz' : 'ru', students: Number(p_students ?? 0),
      teacher_token: token(), parent_token: token(), psych_token: token(), metric_final: null, created_at: this.now(),
    };
    this.s.classes.push(c);
    return { class_id: c.id, code, teacher_token: c.teacher_token, parent_token: c.parent_token, psych_token: c.psych_token };
  }

  fn_teacher_dashboard({ p_token }) {
    this.cleanup();
    const c = this.classBy('teacher_token', p_token);
    if (!c) return E('bad_token');
    const cards = this.s.cards.filter((k) => k.class_id === c.id).sort((a, b) => a.number - b.number);
    const openComplaints = (cardId) => count(this.s.complaints, (x) => x.card_id === cardId && !x.resolved);
    const meetings = this.s.meetings
      .map((m) => ({ m, k: this.card(m.card_id) }))
      .filter(({ m, k }) => k.class_id === c.id || this.s.requests.some((r) => r.meeting_id === m.id && r.class_id === c.id))
      .sort((a, b) => (b.m.starts_at - a.m.starts_at) || byId(a.m, b.m))
      .map(({ m, k }) => ({
        id: m.id, card_id: m.card_id, card_number: k.number, sphere: k.sphere, profession: k.profession,
        starts_at: iso(m.starts_at), place: m.place, format: m.format, status: m.status,
        attended: m.attended, next_step: m.next_step, host: k.class_id === c.id,
        requests: count(this.s.requests, (r) => r.meeting_id === m.id),
        my_students: count(this.s.requests, (r) => r.meeting_id === m.id && r.class_id === c.id),
        confirmations: count(this.s.confirmations, (f) => f.meeting_id === m.id && !f.own_parent),
        complaints_open: openComplaints(k.id),
      }));
    return {
      class: { ...this.label(c), code: c.code, students: c.students, created_at: iso(c.created_at) },
      cards: cards.map((k) => ({
        ...this.cardJson(k), visibility: k.visibility, approved: k.approved, hidden: k.hidden, created_at: iso(k.created_at),
        pending: this.pending(k.id),
        pending_other: count(this.s.requests, (r) => r.card_id === k.id && r.meeting_id === null && r.class_id !== c.id),
        total: count(this.s.requests, (r) => r.card_id === k.id),
        complaints_open: openComplaints(k.id),
      })),
      meetings,
      complaints: this.complaintsJson(c.id),
      metric: c.metric_final || this.metric(c.id),
    };
  }

  fn_teacher_update({ p_token, p_students }) {
    if (p_students == null || !(p_students >= 0 && p_students <= 60)) return E('bad_students');
    const c = this.classBy('teacher_token', p_token);
    if (!c) return E('bad_token');
    c.students = Number(p_students);
    return { ok: true };
  }

  fn_teacher_new_link({ p_token, p_kind }) {
    if (!['parent', 'psych'].includes(p_kind)) return E('bad_kind');
    const c = this.classBy('teacher_token', p_token);
    if (!c) return E('bad_token');
    const t = token();
    c[`${p_kind}_token`] = t;
    return { token: t };
  }

  fn_teacher_card({ p_token, p_card_id, p_action }) {
    const c = this.classBy('teacher_token', p_token);
    if (!c) return E('bad_token');
    if (!['approve', 'hide', 'unhide'].includes(p_action)) return E('bad_action');
    const k = this.card(p_card_id);
    if (!k || k.class_id !== c.id) return E('bad_card');
    if (p_action === 'approve') k.approved = true;
    if (p_action === 'hide') k.hidden = true;
    if (p_action === 'unhide') k.hidden = false;
    return { ok: true };
  }

  fn_teacher_meeting({ p_token, p_meeting_id, p_action, p_value = null }) {
    const c = this.classBy('teacher_token', p_token);
    if (!c) return E('bad_token');
    const m = this.meeting(p_meeting_id);
    if (!m || this.card(m.card_id).class_id !== c.id) return E('bad_meeting');
    if (p_action === 'confirm') {
      if (m.status !== 'proposed') return E('bad_status');
      m.status = 'confirmed';
    } else if (p_action === 'cancel') {
      if (!['proposed', 'confirmed'].includes(m.status)) return E('bad_status');
      m.status = 'cancelled';
      for (const r of this.s.requests) if (r.meeting_id === m.id) r.meeting_id = null;
    } else if (p_action === 'attended') {
      if (!['confirmed', 'done'].includes(m.status)) return E('bad_status');
      if (p_value == null || !(p_value >= 0 && p_value <= 60)) return E('bad_value');
      m.attended = Number(p_value);
      m.status = 'done';
    } else {
      return E('bad_action');
    }
    return { ok: true };
  }

  // ───── школьный психолог ─────

  fn_psych_view({ p_token }) {
    const c = this.classBy('psych_token', p_token);
    if (!c) return E('bad_token');
    return { class: this.label(c), complaints: this.complaintsJson(c.id) };
  }

  fn_psych_card({ p_token, p_card_id, p_action }) {
    if (!['hide', 'unhide'].includes(p_action)) return E('bad_action');
    const k = this.card(p_card_id);
    const c = k && this.classOf(k);
    if (!c || (p_token !== c.psych_token && p_token !== c.teacher_token)) return E('bad_token');
    k.hidden = p_action === 'hide';
    return { ok: true };
  }

  fn_resolve_complaint({ p_token, p_complaint_id }) {
    const x = this.s.complaints.find((y) => y.id === p_complaint_id);
    const c = x && this.classOf(this.card(x.card_id));
    if (!c || (p_token !== c.teacher_token && p_token !== c.psych_token)) return E('bad_token');
    x.resolved = true;
    return { ok: true };
  }

  // ───── родитель ─────

  fn_parent_class_info({ p_parent_token }) {
    const c = this.classBy('parent_token', p_parent_token);
    if (!c) return E('bad_token');
    return { class: this.label(c) };
  }

  fn_create_card({ p_parent_token, p_card, p_consent }) {
    const c = this.classBy('parent_token', p_parent_token);
    if (!c) return E('bad_token');
    if (p_consent !== true) return E('no_consent');
    const e = this.checkCard(p_card);
    if (e) return E(e);
    const mine = this.s.cards.filter((k) => k.class_id === c.id);
    if (mine.length >= 80) return E('too_many');
    const t = token();
    const k = {
      id: uuid(), class_id: c.id, number: mine.reduce((n, x) => Math.max(n, x.number), 0) + 1, ...this.cardFields(p_card),
      approved: false, hidden: false, edit_token: t, created_at: this.now(), updated_at: this.now(),
    };
    this.s.cards.push(k);
    return { card_id: k.id, number: k.number, edit_token: t };
  }

  fn_update_card({ p_edit_token, p_card }) {
    const e = this.checkCard(p_card);
    if (e) return E(e);
    const k = this.s.cards.find((x) => x.edit_token === p_edit_token);
    if (!k) return E('bad_token');
    Object.assign(k, this.cardFields(p_card), { approved: false, updated_at: this.now() });
    return { ok: true };
  }

  fn_delete_card({ p_edit_token }) {
    const k = this.s.cards.find((x) => x.edit_token === p_edit_token);
    if (!k) return E('bad_token');
    for (const m of this.s.meetings.filter((x) => x.card_id === k.id)) this.dropMeeting(m.id);
    this.s.requests = this.s.requests.filter((r) => r.card_id !== k.id);
    this.s.complaints = this.s.complaints.filter((x) => x.card_id !== k.id);
    this.s.cards = this.s.cards.filter((x) => x.id !== k.id);
    return { ok: true };
  }

  fn_parent_view({ p_edit_token }) {
    const k = this.s.cards.find((x) => x.edit_token === p_edit_token);
    if (!k) return E('bad_token');
    const pend = this.s.requests.filter((r) => r.card_id === k.id && r.meeting_id === null);
    return {
      card: { ...this.cardJson(k), income: k.income, visibility: k.visibility, approved: k.approved, hidden: k.hidden, created_at: iso(k.created_at) },
      class: this.label(this.classOf(k)),
      requests: {
        total: count(this.s.requests, (r) => r.card_id === k.id),
        pending: pend.length,
        talk: count(pend, (r) => r.format === 'talk'),
        visit: count(pend, (r) => r.format === 'visit'),
        task: count(pend, (r) => r.format === 'task'),
        quorum: pend.length >= 3,
      },
      meetings: this.s.meetings
        .filter((m) => m.card_id === k.id)
        .sort((a, b) => (b.starts_at - a.starts_at) || byId(a, b))
        .map((m) => ({
          id: m.id, starts_at: iso(m.starts_at), place: m.place, format: m.format, status: m.status,
          attended: m.attended, next_step: m.next_step, code_shown: m.code_shown_at !== null,
          requests: count(this.s.requests, (r) => r.meeting_id === m.id),
          confirmations: count(this.s.confirmations, (f) => f.meeting_id === m.id && !f.own_parent),
        })),
    };
  }

  fn_propose_meeting({ p_edit_token, p_starts_at, p_place, p_format }) {
    const k = this.s.cards.find((x) => x.edit_token === p_edit_token);
    if (!k) return E('bad_token');
    const now = this.now();
    const t = p_starts_at == null ? NaN : new Date(p_starts_at).getTime();
    if (Number.isNaN(t) || t < now - H || t > now + 60 * D) return E('bad_time');
    if (!['school', 'work', 'video'].includes(p_place)) return E('bad_place');
    if (p_format == null || !k.offers.includes(p_format)) return E('bad_format');
    if (this.activeMeeting(k.id)) return E('has_meeting');
    const pend = this.pending(k.id);
    if (pend === 0) return E('no_requests');
    if (pend < 3 && (p_format !== 'talk' || p_place === 'work')) return E('no_quorum');
    const m = {
      id: uuid(), card_id: k.id, starts_at: t, place: p_place, format: p_format, status: 'proposed',
      code: String(new Uint16Array(bytes(2).buffer)[0] % 10000).padStart(4, '0'),
      code_shown_at: null, attended: null, next_step: null, created_at: now,
    };
    this.s.meetings.push(m);
    for (const r of this.s.requests) if (r.card_id === k.id && r.meeting_id === null) r.meeting_id = m.id;
    return { ok: true, meeting_id: m.id, requests: pend };
  }

  fn_parent_meeting({ p_edit_token, p_meeting_id, p_action, p_value = null }) {
    const m = this.meeting(p_meeting_id);
    if (!m || this.card(m.card_id).edit_token !== p_edit_token) return E('bad_token');
    const now = this.now();
    if (p_action === 'reveal') {
      if (!['confirmed', 'done'].includes(m.status)) return E('not_confirmed');
      if (now < m.starts_at - 30 * M) return E('too_early', { starts_at: iso(m.starts_at) });
      if (m.code_shown_at === null) m.code_shown_at = now;
      return { code: m.code, valid_until: iso(m.code_shown_at + 2 * H), expired: now > m.code_shown_at + 2 * H };
    }
    if (p_action === 'cancel') {
      if (!['proposed', 'confirmed'].includes(m.status)) return E('bad_status');
      m.status = 'cancelled';
      for (const r of this.s.requests) if (r.meeting_id === m.id) r.meeting_id = null;
      return { ok: true };
    }
    if (p_action === 'next') {
      if (!['confirmed', 'done'].includes(m.status)) return E('bad_status');
      if (!['visit', 'task', 'none'].includes(p_value)) return E('bad_value');
      m.next_step = p_value;
      return { ok: true };
    }
    return E('bad_action');
  }

  // ───── ученик ─────

  fn_class_map({ p_code = null, p_device = null }) {
    let c = null;
    if (trim(p_code) !== '') {
      c = this.classBy('code', trim(p_code).toUpperCase());
      if (!c) return E('bad_code');
    }
    const now = this.now();
    const cards = this.s.cards
      .map((k) => ({ k, kc: this.classOf(k) }))
      .filter(({ k, kc }) => k.approved && !k.hidden && this.visible(k, kc, c))
      .sort((a, b) => (c ? (b.k.class_id === c.id) - (a.k.class_id === c.id) : 0) || (a.k.number - b.k.number) || byId(a.k, b.k))
      .map(({ k, kc }) => {
        const own = this.s.requests.find((r) => r.card_id === k.id && r.device === p_device);
        const m = this.s.meetings
          .filter((x) => x.card_id === k.id && x.status === 'confirmed' && x.starts_at > now - 2 * H)
          .sort((a, b) => a.starts_at - b.starts_at)[0];
        return {
          ...this.cardJson(k),
          scope: !c ? 'city' : k.class_id === c.id ? 'class' : kc.school_key === c.school_key ? 'school' : 'city',
          interest: count(this.s.requests, (r) => r.card_id === k.id),
          requested: own ? own.format : null,
          meeting: m ? { starts_at: iso(m.starts_at), place: m.place, format: m.format } : null,
        };
      });
    const gs = c ? this.guessStats(c.id) : null;
    return {
      class: c ? this.label(c) : null, cards, summaries: this.summaries(c ? c.school_key : null),
      guess: gs && gs.devices >= 3 ? gs : null,
    };
  }

  fn_log_guess({ p_code, p_device, p_guesses }) {
    if (p_device == null) return E('bad_device');
    const c = this.classBy('code', trim(p_code).toUpperCase());
    if (!c) return E('bad_code');
    const cards = this.s.cards.filter((k) => k.class_id === c.id && k.approved && !k.hidden);
    const n = cards.length;
    const truth = {
      city: count(cards, (k) => k.work_place === 'city'),
      no_uni: count(cards, (k) => ['school', 'courses', 'college'].includes(k.edu)),
      returned: count(cards, (k) => k.returned),
    };
    if (n < 5) return E('few_cards', { n });
    if (p_guesses === null || typeof p_guesses !== 'object' || Array.isArray(p_guesses)) return E('bad_guess');
    for (const q of GUESS_Q) {
      const g = p_guesses[q];
      if (typeof g !== 'number' || !Number.isInteger(g) || g < 0 || g > 999 || g > n) return E('bad_guess');
    }
    const now = this.now();
    const all = this.guesses();
    const first = !all.some((g) => g.class_id === c.id && g.device === p_device);
    if (first) {
      if (count(all, (g) => g.class_id === c.id && g.created_at > now - D) >= 600) return E('too_many');
      for (const q of GUESS_Q) all.push({ class_id: c.id, device: p_device, question: q, guess: p_guesses[q], truth: truth[q], n, created_at: now });
    }
    return { ok: true, n, truth, first };
  }

  fn_request_meeting({ p_code, p_device, p_card_id, p_format }) {
    if (p_device == null) return E('bad_device');
    const c = this.classBy('code', trim(p_code).toUpperCase());
    if (!c) return E('need_code');
    const k = this.card(p_card_id);
    if (!k || !k.approved || k.hidden) return E('bad_card');
    if (!this.visible(k, this.classOf(k), c)) return E('bad_card');
    if (p_format == null || !k.offers.includes(p_format)) return E('bad_format');
    if (this.s.requests.some((r) => r.card_id === k.id && r.device === p_device)) return { ok: true, already: true };
    const now = this.now();
    if (count(this.s.requests, (r) => r.device === p_device && r.created_at > now - D) >= 20) return E('too_many');
    const m = this.activeMeeting(k.id);
    this.s.requests.push({ id: uuid(), card_id: k.id, class_id: c.id, device: p_device, format: p_format, meeting_id: m ? m.id : null, created_at: now });
    return { ok: true, meeting_id: m ? m.id : null, pending: this.pending(k.id) };
  }

  fn_my_status({ p_device }) {
    if (p_device == null) return E('bad_device');
    const now = this.now();
    return {
      requests: this.s.requests
        .filter((r) => r.device === p_device)
        .sort((a, b) => (b.created_at - a.created_at) || byId(a, b))
        .map((r) => {
          const k = this.card(r.card_id);
          const m = r.meeting_id ? this.meeting(r.meeting_id) : null;
          const f = m && this.s.confirmations.find((x) => x.meeting_id === m.id && x.device === p_device);
          const a = m && this.s.attempts.find((x) => x.meeting_id === m.id && x.device === p_device);
          return {
            card_id: k.id, card_number: k.number, sphere: k.sphere, profession: k.profession, format: r.format,
            created_at: iso(r.created_at), pending: this.pending(k.id),
            meeting: m ? {
              id: m.id, starts_at: iso(m.starts_at), place: m.place, format: m.format, status: m.status,
              code_open: m.code_shown_at !== null && now <= m.code_shown_at + 2 * H,
            } : null,
            confirmed: !!f,
            own_parent: f ? f.own_parent : false,
            reflected: !!m && this.s.reflections.some((x) => x.meeting_id === m.id && x.device === p_device),
            attempts_left: 5 - (a ? a.attempts : 0),
          };
        }),
    };
  }

  fn_confirm_code({ p_device, p_meeting_id, p_code, p_own_parent = false }) {
    if (p_device == null) return E('bad_device');
    const m = this.meeting(p_meeting_id);
    if (!m) return E('bad_meeting');
    if (!this.s.requests.some((r) => r.meeting_id === m.id && r.device === p_device)) return E('not_requested');
    if (this.s.confirmations.some((f) => f.meeting_id === m.id && f.device === p_device)) return { ok: true, already: true };
    if (!['confirmed', 'done'].includes(m.status) || m.code_shown_at === null) return E('not_started');
    const now = this.now();
    if (now > m.code_shown_at + 2 * H) return E('expired');
    let a = this.s.attempts.find((x) => x.meeting_id === m.id && x.device === p_device);
    if (a && a.attempts >= 5) return E('locked', { left: 0 });
    if (trim(p_code) !== m.code) {
      if (!a) this.s.attempts.push((a = { meeting_id: m.id, device: p_device, attempts: 0 }));
      a.attempts += 1;
      return E('wrong_code', { left: Math.max(0, 5 - a.attempts) });
    }
    this.s.confirmations.push({ meeting_id: m.id, device: p_device, own_parent: p_own_parent === true, created_at: now });
    return { ok: true };
  }

  fn_submit_reflection({ p_device, p_meeting_id, p_surprise, p_next, p_interest }) {
    if (!this.s.confirmations.some((f) => f.meeting_id === p_meeting_id && f.device === p_device)) return E('not_confirmed');
    if (!['salary', 'path', 'work', 'in_aktobe', 'nothing'].includes(p_surprise)
      || !['task', 'visit', 'other_prof', 'nothing'].includes(p_next)
      || !(Number.isInteger(p_interest) && p_interest >= 1 && p_interest <= 5)) return E('bad_answer');
    const old = this.s.reflections.find((x) => x.meeting_id === p_meeting_id && x.device === p_device);
    if (old) Object.assign(old, { surprise: p_surprise, next: p_next, interest: p_interest });
    else this.s.reflections.push({ meeting_id: p_meeting_id, device: p_device, surprise: p_surprise, next: p_next, interest: p_interest, created_at: this.now() });
    return { ok: true };
  }

  fn_complain({ p_card_id, p_reason, p_body = '' }) {
    if (!['behavior', 'wrong_info', 'contacts', 'other'].includes(p_reason)) return E('bad_reason');
    if (len(p_body ?? '') > 300) return E('bad_body');
    if (!this.card(p_card_id)) return E('bad_card');
    const now = this.now();
    if (count(this.s.complaints, (x) => x.card_id === p_card_id && x.created_at > now - H) >= 10) return E('too_many');
    this.s.complaints.push({ id: uuid(), card_id: p_card_id, reason: p_reason, body: trim(p_body ?? ''), resolved: false, created_at: now });
    return { ok: true };
  }
}
