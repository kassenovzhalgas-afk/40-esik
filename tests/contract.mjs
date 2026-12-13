// Общий контракт API: одни и те же сценарии гоняются против базы (db/api.sql в PGlite)
// и против встроенного демо-движка (app/local.js). Расхождение поведения = упавший тест.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const M = 60e3;
const H = 60 * M;
const D = 24 * H;
const dev = () => randomUUID();

export const CARD = {
  sphere: 'industry', profession: 'process_engineer', edu: 'university', institution: 'aru_zhubanov',
  studied_away: false, returned: false, work_place: 'city', employer: 'large', income: 'i3',
  offers: ['talk', 'visit', 'task'], visibility: 'class',
};

async function ok(p, what = '') {
  const r = await p;
  assert.ok(r && !r.error, `${what}: unexpected error ${r && r.error}`);
  return r;
}
async function err(p, code, what = '') {
  const r = await p;
  assert.equal(r && r.error, code, `${what}: expected ${code}, got ${JSON.stringify(r)}`);
  return r;
}

let schoolN = 0;
async function newClass(api, { school, grade = 11, letter = 'A', students = 25 } = {}) {
  return ok(api.call('create_class', {
    p_school: school || `Школа ${++schoolN} ${randomUUID().slice(0, 6)}`, p_grade: grade, p_letter: letter,
    p_lang: 'ru', p_students: students,
  }), 'create_class');
}
async function newCard(api, cls, over = {}, approve = true) {
  const r = await ok(api.call('create_card', {
    p_parent_token: cls.parent_token, p_card: { ...CARD, ...over }, p_consent: true,
  }), 'create_card');
  if (approve) {
    await ok(api.call('teacher_card', { p_token: cls.teacher_token, p_card_id: r.card_id, p_action: 'approve' }), 'approve');
  }
  return r;
}
const req = (api, cls, card, device, format = 'talk') =>
  api.call('request_meeting', { p_code: cls.code, p_device: device, p_card_id: card.card_id, p_format: format });
const propose = (api, card, startsInMs, place = 'school', format = 'talk') =>
  api.call('propose_meeting', {
    p_edit_token: card.edit_token, p_starts_at: new Date(api.now() + startsInMs), p_place: place, p_format: format,
  });
const dash = (api, cls) => api.call('teacher_dashboard', { p_token: cls.teacher_token });
const map = (api, code, device = null) => api.call('class_map', { p_code: code, p_device: device });

// группа запросила, родитель предложил, учитель подтвердил, за 20 минут до начала родитель открыл код
async function readyMeeting(api, cls, card, devices, { place = 'school', format = 'talk' } = {}) {
  for (const d of devices) await ok(req(api, cls, card, d, format), 'request');
  const p = await ok(propose(api, card, 2 * H, place, format), 'propose');
  await ok(api.call('teacher_meeting', { p_token: cls.teacher_token, p_meeting_id: p.meeting_id, p_action: 'confirm' }), 'confirm');
  await api.travel(100 * M);
  const code = await ok(api.call('parent_meeting', { p_edit_token: card.edit_token, p_meeting_id: p.meeting_id, p_action: 'reveal' }), 'reveal');
  return { id: p.meeting_id, code: code.code };
}

export const SCENARIOS = {
  async classAndLinks(api) {
    await err(api.call('create_class', { p_school: ' ', p_grade: 11 }), 'bad_school');
    await err(api.call('create_class', { p_school: 'Школа', p_grade: 4 }), 'bad_grade');
    await err(api.call('create_class', { p_school: 'Школа', p_grade: 11, p_students: 61 }), 'bad_students');
    await err(api.call('create_class', { p_school: 'Школа', p_grade: 11, p_letter: 'ABCD' }), 'bad_letter');
    const c = await newClass(api, { school: 'Гимназия №1', students: 25 });
    assert.match(c.code, /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/);
    for (const t of [c.teacher_token, c.parent_token, c.psych_token]) assert.match(t, /^[0-9a-f]{40}$/);
    await err(dash(api, { teacher_token: 'nope' }), 'bad_token');
    const d = await ok(dash(api, c));
    assert.equal(d.class.code, c.code);
    assert.equal(d.class.students, 25);
    assert.equal(d.class.letter, 'A');
    assert.deepEqual(d.cards, []);
    const info = await ok(api.call('parent_class_info', { p_parent_token: c.parent_token }));
    assert.equal(info.class.grade, 11);
    assert.equal(info.class.school, 'Гимназия №1');
    await err(api.call('parent_class_info', { p_parent_token: c.teacher_token }), 'bad_token');
    // новая родительская ссылка: старая перестаёт работать
    const nl = await ok(api.call('teacher_new_link', { p_token: c.teacher_token, p_kind: 'parent' }));
    await err(api.call('parent_class_info', { p_parent_token: c.parent_token }), 'bad_token');
    await ok(api.call('parent_class_info', { p_parent_token: nl.token }));
    await err(api.call('teacher_new_link', { p_token: c.teacher_token, p_kind: 'teacher' }), 'bad_kind');
    await ok(api.call('teacher_update', { p_token: c.teacher_token, p_students: 30 }));
    assert.equal((await dash(api, c)).class.students, 30);
    await err(api.call('teacher_update', { p_token: c.teacher_token, p_students: 61 }), 'bad_students');
  },

  async cardValidation(api) {
    const c = await newClass(api);
    const mk = (over, consent = true) =>
      api.call('create_card', { p_parent_token: c.parent_token, p_card: { ...CARD, ...over }, p_consent: consent });
    await err(mk({}, false), 'no_consent');
    await err(mk({ sphere: 'space' }), 'bad_sphere');
    await err(mk({ profession: 'surgeon' }), 'bad_profession', 'profession from another sphere');
    await err(mk({ profession: 'call_87011234567' }), 'bad_profession', 'phone hidden in a code');
    await err(mk({ edu: 'school' }), 'bad_institution', 'school only + institution');
    await err(mk({ edu: 'college', institution: 'aru_zhubanov' }), 'bad_institution', 'college + university');
    await err(mk({ edu: 'phd' }), 'bad_edu');
    await err(mk({ offers: [] }), 'bad_offers');
    await err(mk({ offers: ['call'] }), 'bad_offers');
    await err(mk({ offers: 'talk' }), 'bad_offers');
    await err(mk({ income: 'i9' }), 'bad_income');
    await err(mk({ employer: 'kaspi' }), 'bad_employer');
    await err(mk({ work_place: 'moon' }), 'bad_work_place');
    await err(mk({ visibility: 'world' }), 'bad_visibility');
    await err(api.call('create_card', { p_parent_token: 'nope', p_card: CARD, p_consent: true }), 'bad_token');

    const a = await ok(mk({ edu: 'college_university', institution: 'col_polytech', offers: ['talk', 'talk'], income: '' }));
    assert.equal(a.number, 1);
    assert.match(a.edit_token, /^[0-9a-f]{40}$/);
    const b = await ok(mk({ edu: 'school', institution: '', employer: '' }));
    assert.equal(b.number, 2);
    const pv = await ok(api.call('parent_view', { p_edit_token: a.edit_token }));
    assert.deepEqual(pv.card.offers, ['talk']);
    assert.equal(pv.card.income, null);
    assert.equal(pv.card.approved, false);
    assert.equal(pv.card.number, 1);

    // ученики не видят карточку до одобрения учителем
    assert.equal((await ok(map(api, c.code))).cards.length, 0);
    await err(api.call('teacher_card', { p_token: c.teacher_token, p_card_id: a.card_id, p_action: 'publish' }), 'bad_action');
    await ok(api.call('teacher_card', { p_token: c.teacher_token, p_card_id: a.card_id, p_action: 'approve' }));
    const m1 = await ok(map(api, c.code.toLowerCase()));
    assert.equal(m1.cards.length, 1);
    assert.equal(m1.cards[0].number, 1);
    assert.equal(m1.cards[0].scope, 'class');
    assert.ok(!('income' in m1.cards[0]), 'income of a single parent must never reach students');
    assert.ok(!('edit_hash' in m1.cards[0]));

    // правка снимает одобрение
    await ok(api.call('update_card', { p_edit_token: a.edit_token, p_card: { ...CARD, visibility: 'city' } }));
    assert.equal((await ok(map(api, c.code))).cards.length, 0);
    await err(api.call('update_card', { p_edit_token: a.edit_token, p_card: { ...CARD, sphere: 'x' } }), 'bad_sphere');
    await ok(api.call('teacher_card', { p_token: c.teacher_token, p_card_id: a.card_id, p_action: 'approve' }));
    assert.equal((await ok(map(api, c.code))).cards.length, 1);

    // учитель другого класса не может одобрить чужую карточку
    const other = await newClass(api);
    await err(api.call('teacher_card', { p_token: other.teacher_token, p_card_id: b.card_id, p_action: 'approve' }), 'bad_card');

    // удаление в одно нажатие
    await ok(api.call('delete_card', { p_edit_token: a.edit_token }));
    await err(api.call('parent_view', { p_edit_token: a.edit_token }), 'bad_token');
    await err(api.call('delete_card', { p_edit_token: a.edit_token }), 'bad_token');
    assert.equal((await ok(map(api, c.code))).cards.length, 0);
    const d = await ok(dash(api, c));
    assert.deepEqual(d.cards.map((k) => k.number), [2]);
  },

  async visibilityAndKAnonymity(api) {
    const school = `Школа-лицей ${randomUUID().slice(0, 6)}`;
    const A = await newClass(api, { school, grade: 11, letter: 'А' });
    const B = await newClass(api, { school: school.toUpperCase() + ' ', grade: 11, letter: 'Б' });
    const C = await newClass(api, { school, grade: 10 });
    const Dc = await newClass(api, { school: `Другая школа ${randomUUID().slice(0, 6)}`, grade: 11 });
    const cls = await newCard(api, A, { visibility: 'class' });
    const par = await newCard(api, A, { visibility: 'parallel' });
    const sch = await newCard(api, A, { visibility: 'school' });
    const city = await newCard(api, A, { visibility: 'city' });
    const ids = async (code) => (await ok(map(api, code))).cards.map((k) => k.id).sort();
    assert.deepEqual(await ids(A.code), [cls, par, sch, city].map((k) => k.card_id).sort());
    assert.deepEqual(await ids(B.code), [par, sch, city].map((k) => k.card_id).sort());
    assert.deepEqual(await ids(C.code), [sch, city].map((k) => k.card_id).sort());
    assert.deepEqual(await ids(Dc.code), [city.card_id]);
    assert.deepEqual(await ids(null), [city.card_id]);
    assert.deepEqual(await ids(''), [city.card_id]);
    await err(map(api, 'ZZZZZZ'), 'bad_code');
    const mb = await ok(map(api, B.code));
    assert.equal(mb.cards.find((k) => k.id === par.card_id).scope, 'school');
    assert.equal(mb.class.letter, 'Б');
    assert.equal((await ok(map(api, null))).class, null);

    // запросить можно только с кодом класса и только видимую карточку
    await err(api.call('request_meeting', { p_code: null, p_device: dev(), p_card_id: city.card_id, p_format: 'talk' }), 'need_code');
    await err(req(api, Dc, sch, dev()), 'bad_card');
    await ok(req(api, Dc, city, dev()));
    await ok(req(api, B, par, dev()));

    // скрытая карточка пропадает с карт
    await ok(api.call('teacher_card', { p_token: A.teacher_token, p_card_id: city.card_id, p_action: 'hide' }));
    assert.deepEqual(await ids(null), []);
    await err(req(api, A, city, dev()), 'bad_card');
    await ok(api.call('teacher_card', { p_token: A.teacher_token, p_card_id: city.card_id, p_action: 'unhide' }));
    assert.deepEqual(await ids(null), [city.card_id]);

    // k-анонимность: сводка дохода по сфере только при 5+ карточках по школе
    assert.deepEqual((await ok(map(api, A.code))).summaries, [], '4 cards with income: no summary');
    await newCard(api, B, { visibility: 'class', income: 'i5' });
    let s = (await ok(map(api, A.code))).summaries;
    assert.equal(s.length, 1, '5 cards in the school: summary appears');
    assert.equal(s[0].sphere, 'industry');
    assert.equal(s[0].n, 5);
    assert.equal(s[0].min, 'i3');
    assert.equal(s[0].max, 'i5');
    assert.equal(s[0].median, 'i3');
    assert.deepEqual((await ok(map(api, Dc.code))).summaries, [], 'other school does not see it');
    // карточки без вилки и неодобренные в сводку не идут
    await newCard(api, A, { income: '' });
    await newCard(api, A, { income: 'i6' }, false);
    assert.equal((await ok(map(api, A.code))).summaries[0].n, 5);
  },

  async quorum(api) {
    const A = await newClass(api);
    const card = await newCard(api, A);
    const pv = () => ok(api.call('parent_view', { p_edit_token: card.edit_token }));
    await err(propose(api, card, D), 'no_requests');
    const d1 = dev();
    let r = await ok(req(api, A, card, d1, 'visit'));
    assert.equal(r.pending, 1);
    const again = await ok(req(api, A, card, d1, 'talk'));
    assert.equal(again.already, true, 'one request per phone per card');
    r = await ok(req(api, A, card, dev(), 'visit'));
    assert.equal(r.pending, 2);
    let v = await pv();
    assert.equal(v.requests.pending, 2);
    assert.equal(v.requests.visit, 2);
    assert.equal(v.requests.quorum, false);
    // 2 запроса: группы нет — только разговор в школе или по видео
    await err(propose(api, card, D, 'work', 'visit'), 'no_quorum');
    await err(propose(api, card, D, 'work', 'talk'), 'no_quorum');
    await err(propose(api, card, D, 'school', 'visit'), 'no_quorum');
    await err(propose(api, card, -2 * H), 'bad_time');
    await err(propose(api, card, 61 * D), 'bad_time');
    await err(propose(api, card, D, 'park'), 'bad_place');
    const small = await ok(propose(api, card, D, 'video', 'talk'));
    assert.equal(small.requests, 2);
    await err(propose(api, card, 2 * D), 'has_meeting');
    await ok(api.call('parent_meeting', { p_edit_token: card.edit_token, p_meeting_id: small.meeting_id, p_action: 'cancel' }));
    v = await pv();
    assert.equal(v.requests.pending, 2, 'cancel returns requests to the queue');
    assert.equal(v.meetings[0].status, 'cancelled');
    // третий запрос — кворум
    r = await ok(req(api, A, card, dev(), 'task'));
    assert.equal(r.pending, 3);
    assert.equal((await pv()).requests.quorum, true);
    const dd = await ok(dash(api, A));
    assert.equal(dd.cards[0].pending, 3);
    const big = await ok(propose(api, card, D, 'work', 'visit'));
    assert.equal(big.requests, 3);
    // поздний запрос присоединяется к назначенной встрече
    r = await ok(req(api, A, card, dev(), 'talk'));
    assert.equal(r.meeting_id, big.meeting_id);
    assert.equal(r.pending, 0);
    assert.equal((await pv()).meetings.find((m) => m.id === big.meeting_id).requests, 4);

    // 7 запросов — одна встреча на всех
    const card7 = await newCard(api, A, { offers: ['talk'] });
    await err(req(api, A, card7, dev(), 'visit'), 'bad_format');
    for (let i = 0; i < 7; i++) await ok(req(api, A, card7, dev(), 'talk'));
    const m7 = await ok(propose(api, card7, D, 'school', 'talk'));
    assert.equal(m7.requests, 7);
    await err(propose(api, card7, D, 'school', 'visit'), 'bad_format');

    // запросы из другого класса: их видит учитель карточки, встреча — у учителя ученика
    const B = await newClass(api);
    const cardB = await newCard(api, B, { visibility: 'city' });
    const ext = dev();
    await ok(req(api, A, cardB, ext, 'talk'));
    await ok(req(api, B, cardB, dev(), 'talk'));
    await ok(req(api, B, cardB, dev(), 'talk'));
    const hostDash = await ok(dash(api, B));
    assert.equal(hostDash.cards[0].pending, 3);
    assert.equal(hostDash.cards[0].pending_other, 1);
    const mb = await ok(propose(api, cardB, D, 'video', 'talk'));
    const aDash = await ok(dash(api, A));
    const seen = aDash.meetings.find((m) => m.id === mb.meeting_id);
    assert.ok(seen, 'the student teacher sees the meeting of another class');
    assert.equal(seen.host, false);
    assert.equal(seen.my_students, 1);
    await err(api.call('teacher_meeting', { p_token: A.teacher_token, p_meeting_id: mb.meeting_id, p_action: 'confirm' }), 'bad_meeting');
    await ok(api.call('teacher_meeting', { p_token: B.teacher_token, p_meeting_id: mb.meeting_id, p_action: 'confirm' }));
    const st = await ok(api.call('my_status', { p_device: ext }));
    assert.equal(st.requests[0].meeting.status, 'confirmed');
    assert.equal(st.requests[0].meeting.code_open, false);
    // подтверждённая встреча видна на карте класса
    const mm = await ok(map(api, A.code));
    assert.ok(mm.cards.find((k) => k.id === cardB.card_id).meeting, 'confirmed meeting shown on the map');
  },

  async meetingCode(api) {
    const A = await newClass(api);
    const card = await newCard(api, A);
    const [d1, d2, d3, outsider] = [dev(), dev(), dev(), dev()];
    for (const d of [d1, d2, d3]) await ok(req(api, A, card, d));
    const p = await ok(propose(api, card, 2 * H));
    const confirm = (d, code, own = false) =>
      api.call('confirm_code', { p_device: d, p_meeting_id: p.meeting_id, p_code: code, p_own_parent: own });
    const reveal = () => api.call('parent_meeting', { p_edit_token: card.edit_token, p_meeting_id: p.meeting_id, p_action: 'reveal' });
    await err(confirm(d1, '0000'), 'not_started');
    await err(reveal(), 'not_confirmed');
    await ok(api.call('teacher_meeting', { p_token: A.teacher_token, p_meeting_id: p.meeting_id, p_action: 'confirm' }));
    await err(api.call('teacher_meeting', { p_token: A.teacher_token, p_meeting_id: p.meeting_id, p_action: 'confirm' }), 'bad_status');
    await err(reveal(), 'too_early');
    await err(confirm(d1, '0000'), 'not_started', 'code not revealed yet');
    await api.travel(100 * M); // до начала 20 минут
    const shown = await ok(reveal());
    assert.match(shown.code, /^\d{4}$/);
    assert.equal(shown.expired, false);
    const wrong = String((Number(shown.code) + 1) % 10000).padStart(4, '0');

    await err(confirm(outsider, shown.code), 'not_requested', 'only those who requested count');
    let r = await err(confirm(d1, wrong), 'wrong_code');
    assert.equal(r.left, 4);
    // код чужой встречи не подходит
    const card2 = await newCard(api, A);
    const other = await readyMeeting(api, A, card2, [dev(), dev(), dev()]);
    if (other.code !== shown.code) {
      r = await err(confirm(d1, other.code), 'wrong_code');
      assert.equal(r.left, 3);
    }
    await ok(confirm(d1, shown.code));
    const rep = await ok(confirm(d1, shown.code));
    assert.equal(rep.already, true, 'repeat entry is harmless');
    // шестая попытка заблокирована даже с верным кодом
    for (let i = 1; i <= 5; i++) {
      r = await err(confirm(d2, wrong), 'wrong_code');
      assert.equal(r.left, 5 - i);
    }
    await err(confirm(d2, shown.code), 'locked');

    let st = await ok(api.call('my_status', { p_device: d1 }));
    assert.equal(st.requests[0].confirmed, true);
    assert.equal(st.requests[0].meeting.code_open, true);
    assert.equal(st.requests[0].reflected, false);
    st = await ok(api.call('my_status', { p_device: d2 }));
    assert.equal(st.requests[0].attempts_left, 0);

    // рефлексия только после подтверждения
    const refl = (d, s, n, i) => api.call('submit_reflection', { p_device: d, p_meeting_id: p.meeting_id, p_surprise: s, p_next: n, p_interest: i });
    await err(refl(d2, 'salary', 'task', 4), 'not_confirmed');
    await err(refl(d1, 'salary', 'task', 6), 'bad_answer');
    await err(refl(d1, 'money', 'task', 4), 'bad_answer');
    await ok(refl(d1, 'salary', 'task', 4));
    st = await ok(api.call('my_status', { p_device: d1 }));
    assert.equal(st.requests[0].reflected, true);

    // через 2 часа код больше не действует
    await api.travel(2 * H + M);
    await err(confirm(d3, shown.code), 'expired');
    const late = await ok(reveal());
    assert.equal(late.expired, true);

    // учитель отмечает пришедших, родитель предлагает следующий шаг
    await err(api.call('teacher_meeting', { p_token: A.teacher_token, p_meeting_id: p.meeting_id, p_action: 'attended', p_value: 99 }), 'bad_value');
    await ok(api.call('teacher_meeting', { p_token: A.teacher_token, p_meeting_id: p.meeting_id, p_action: 'attended', p_value: 3 }));
    await err(api.call('parent_meeting', { p_edit_token: card.edit_token, p_meeting_id: p.meeting_id, p_action: 'next', p_value: 'party' }), 'bad_value');
    await ok(api.call('parent_meeting', { p_edit_token: card.edit_token, p_meeting_id: p.meeting_id, p_action: 'next', p_value: 'visit' }));
    const v = await ok(api.call('parent_view', { p_edit_token: card.edit_token }));
    const mv = v.meetings.find((m) => m.id === p.meeting_id);
    assert.equal(mv.status, 'done');
    assert.equal(mv.next_step, 'visit');
    assert.equal(mv.confirmations, 1);
    assert.ok(!('code' in mv), 'parent_view never carries the code itself');
    await err(api.call('parent_meeting', { p_edit_token: card2.edit_token, p_meeting_id: p.meeting_id, p_action: 'reveal' }), 'bad_token');
  },

  async metricCap(api) {
    const A = await newClass(api, { students: 20 });
    const card = await newCard(api, A);
    const ds = [dev(), dev(), dev(), dev()];
    const m = await readyMeeting(api, A, card, ds);
    for (const d of ds.slice(0, 3)) await ok(api.call('confirm_code', { p_device: d, p_meeting_id: m.id, p_code: m.code }));
    await ok(api.call('confirm_code', { p_device: ds[3], p_meeting_id: m.id, p_code: m.code, p_own_parent: true }));
    let mt = (await ok(dash(api, A))).metric;
    assert.equal(mt.students, 20);
    assert.equal(mt.requesters, 4);
    assert.equal(mt.provisional, 3, '«мой родитель» не идёт в метрику');
    assert.equal(mt.confirmed, 0, 'до отметки учителя ничего не засчитано');
    const attended = (n) => api.call('teacher_meeting', { p_token: A.teacher_token, p_meeting_id: m.id, p_action: 'attended', p_value: n });
    await ok(attended(2));
    mt = (await ok(dash(api, A))).metric;
    assert.equal(mt.confirmed, 2, 'подтверждений не больше, чем пришло');
    await ok(attended(5));
    mt = (await ok(dash(api, A))).metric;
    assert.equal(mt.confirmed, 3);
    assert.equal(mt.meetings_done, 1);
    assert.equal(mt.final, false);
    await ok(api.call('submit_reflection', { p_device: ds[0], p_meeting_id: m.id, p_surprise: 'in_aktobe', p_next: 'visit', p_interest: 5 }));
    await ok(api.call('submit_reflection', { p_device: ds[1], p_meeting_id: m.id, p_surprise: 'path', p_next: 'visit', p_interest: 4 }));
    mt = (await ok(dash(api, A))).metric;
    assert.equal(mt.reflections, 2);
    assert.equal(Number(mt.interest_avg), 4.5);
    assert.equal(mt.next.visit, 2);
    assert.equal(mt.surprise.in_aktobe, 1);
    const dm = (await ok(dash(api, A))).meetings.find((x) => x.id === m.id);
    assert.equal(dm.confirmations, 3);
    assert.equal(dm.attended, 5);
  },

  async complaints(api) {
    const A = await newClass(api);
    const card = await newCard(api, A);
    const B = await newClass(api);
    await err(api.call('complain', { p_card_id: card.card_id, p_reason: 'spam' }), 'bad_reason');
    await err(api.call('complain', { p_card_id: card.card_id, p_reason: 'other', p_body: 'x'.repeat(301) }), 'bad_body');
    await err(api.call('complain', { p_card_id: randomUUID(), p_reason: 'other' }), 'bad_card');
    await ok(api.call('complain', { p_card_id: card.card_id, p_reason: 'behavior', p_body: 'Грубо разговаривал' }));
    let d = await ok(dash(api, A));
    assert.equal(d.complaints.length, 1);
    assert.equal(d.complaints[0].reason, 'behavior');
    assert.equal(d.cards[0].complaints_open, 1);
    const ps = await ok(api.call('psych_view', { p_token: A.psych_token }));
    assert.equal(ps.complaints.length, 1);
    await err(api.call('psych_view', { p_token: A.teacher_token }), 'bad_token');
    await err(api.call('psych_card', { p_token: B.psych_token, p_card_id: card.card_id, p_action: 'hide' }), 'bad_token');
    await ok(api.call('psych_card', { p_token: A.psych_token, p_card_id: card.card_id, p_action: 'hide' }));
    assert.equal((await ok(map(api, A.code))).cards.length, 0);
    await ok(api.call('psych_card', { p_token: A.psych_token, p_card_id: card.card_id, p_action: 'unhide' }));
    assert.equal((await ok(map(api, A.code))).cards.length, 1);
    await err(api.call('resolve_complaint', { p_token: B.teacher_token, p_complaint_id: ps.complaints[0].id }), 'bad_token');
    await ok(api.call('resolve_complaint', { p_token: A.psych_token, p_complaint_id: ps.complaints[0].id }));
    d = await ok(dash(api, A));
    assert.equal(d.cards[0].complaints_open, 0);
    assert.equal(d.complaints[0].resolved, true);
    // защита от засыпания жалобами: не больше 10 в час на карточку
    for (let i = 0; i < 9; i++) await ok(api.call('complain', { p_card_id: card.card_id, p_reason: 'other' }));
    await err(api.call('complain', { p_card_id: card.card_id, p_reason: 'other' }), 'too_many');
  },

  async guessGap(api) {
    const A = await newClass(api);
    const B = await newClass(api, { school: 'Другая школа' });
    const d1 = dev();
    const d2 = dev();
    const guess = (code, device, g) => api.call('log_guess', { p_code: code, p_device: device, p_guesses: g });
    const G = { city: 1, no_uni: 1, returned: 0 };
    // 4 одобренные карточки — мало; неодобренная, скрытая и чужая не считаются
    for (let i = 0; i < 4; i++) await newCard(api, A, { work_place: i < 3 ? 'city' : 'region', edu: i < 2 ? 'college' : 'university', institution: i < 2 ? null : 'aru_zhubanov', returned: i === 0 });
    await newCard(api, A, {}, false);
    const hidden = await newCard(api, A);
    await ok(api.call('psych_card', { p_token: A.psych_token, p_card_id: hidden.card_id, p_action: 'hide' }), 'hide');
    await newCard(api, B, { visibility: 'city' });
    const few = await err(guess(A.code, d1, G), 'few_cards');
    assert.equal(few.n, 4);
    await err(guess('NOPE22', d1, G), 'bad_code');
    await err(guess(A.code, null, G), 'bad_device');
    // пятая карточка: колледж, Актобе, вернулся
    await newCard(api, A, { work_place: 'city', edu: 'college', institution: null, returned: true });
    await err(guess(A.code, d1, { city: 1, no_uni: 1 }), 'bad_guess');
    await err(guess(A.code, d1, { city: 6, no_uni: 1, returned: 0 }), 'bad_guess');
    await err(guess(A.code, d1, { city: -1, no_uni: 1, returned: 0 }), 'bad_guess');
    await err(guess(A.code, d1, { city: 1.5, no_uni: 1, returned: 0 }), 'bad_guess');
    await err(guess(A.code, d1, { city: '1', no_uni: 1, returned: 0 }), 'bad_guess');
    await err(guess(A.code, d1, [1, 2, 3]), 'bad_guess');
    const r1 = await ok(guess(A.code, d1, G), 'guess 1');
    assert.equal(r1.n, 5);
    assert.deepEqual(r1.truth, { city: 4, no_uni: 3, returned: 2 });
    assert.equal(r1.first, true);
    const again = await ok(guess(A.code, d1, { city: 4, no_uni: 3, returned: 2 }), 'repeat');
    assert.equal(again.first, false, 'повтор не записывается');
    await ok(guess(A.code, d2, { city: 4, no_uni: 2, returned: 3 }), 'guess 2');
    const g = (await ok(dash(api, A))).metric.guess;
    assert.equal(g.devices, 2);
    assert.deepEqual(g.q.city, { n: 2, under: 1, exact: 1, over: 0, gap: -30, guess: 50, truth: 80 });
    assert.deepEqual(g.q.no_uni, { n: 2, under: 2, exact: 0, over: 0, gap: -30, guess: 30, truth: 60 });
    assert.deepEqual(g.q.returned, { n: 2, under: 1, exact: 0, over: 1, gap: -10, guess: 30, truth: 40 });
    assert.equal((await ok(map(api, A.code))).guess, null, 'зал не видит итог, пока ответили меньше 3');
    await ok(guess(A.code, dev(), { city: 5, no_uni: 5, returned: 5 }), 'guess 3');
    const hall = (await ok(map(api, A.code))).guess;
    assert.equal(hall.devices, 3);
    assert.equal(hall.q.city.n, 3);
    assert.equal((await ok(map(api, null))).guess, null, 'у карты города итога нет');
    const gb = (await ok(dash(api, B))).metric.guess;
    assert.deepEqual(gb, { devices: 0, q: {} }, 'чужой класс не видит догадок');
    await api.travel(61 * D);
    assert.equal((await ok(dash(api, A))).metric.guess.devices, 3, 'снимок метрики хранит итог');
    assert.equal((await ok(map(api, A.code))).guess, null, 'сами догадки удалены через 60 дней');
  },

  async retention(api) {
    const A = await newClass(api, { students: 10 });
    const card = await newCard(api, A);
    const ds = [dev(), dev(), dev()];
    const m = await readyMeeting(api, A, card, ds);
    for (const d of ds) await ok(api.call('confirm_code', { p_device: d, p_meeting_id: m.id, p_code: m.code }));
    await ok(api.call('teacher_meeting', { p_token: A.teacher_token, p_meeting_id: m.id, p_action: 'attended', p_value: 3 }));
    assert.equal((await ok(dash(api, A))).metric.confirmed, 3);
    await api.travel(61 * D);
    const d = await ok(dash(api, A));
    assert.deepEqual(d.meetings, [], 'meetings are deleted after 60 days');
    assert.equal(d.cards[0].total, 0, 'requests are deleted after 60 days');
    assert.equal(d.metric.final, true);
    assert.equal(d.metric.confirmed, 3, 'the anonymous metric survives');
    assert.deepEqual((await ok(api.call('my_status', { p_device: ds[0] }))).requests, []);
  },
};
