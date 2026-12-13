// Демо-движок и база отдают ответы одной формы: одинаковые ключи и типы значений во всех функциях.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LocalApi } from '../app/local.js';
import { makeSqlApi } from './sql-adapter.mjs';
import { CARD } from './contract.mjs';

const shape = (x) => {
  if (x === null) return 'null';
  if (Array.isArray(x)) return x.length ? [shape(x[0]), x.length] : [];
  if (typeof x === 'object') return Object.fromEntries(Object.keys(x).sort().map((k) => [k, shape(x[k])]));
  return typeof x;
};

async function script(api) {
  const out = [];
  const call = async (fn, args) => { const r = await api.call(fn, args); out.push([fn, r]); return r; };
  const A = await call('create_class', { p_school: 'Школа №5', p_grade: 11, p_letter: 'а', p_lang: 'kz', p_students: 24 });
  const B = await call('create_class', { p_school: 'школа № 5', p_grade: 11, p_letter: 'б', p_students: 20 });
  await call('parent_class_info', { p_parent_token: A.parent_token });
  const cards = [];
  for (let i = 0; i < 5; i++) {
    const k = await call('create_card', { p_parent_token: i < 4 ? A.parent_token : B.parent_token, p_card: { ...CARD, visibility: i % 2 ? 'school' : 'class', income: `i${i + 1}` }, p_consent: true });
    await call('teacher_card', { p_token: i < 4 ? A.teacher_token : B.teacher_token, p_card_id: k.card_id, p_action: 'approve' });
    cards.push(k);
  }
  const devs = ['a', 'b', 'c', 'd'].map((x) => `${x}${x}${x}${x}${x}${x}${x}${x}-0000-4000-8000-000000000000`);
  // «Угадай свой класс»: у класса А 4 карточки — мало; пятая открывает вопрос
  await call('log_guess', { p_code: A.code, p_device: devs[0], p_guesses: { city: 1, no_uni: 0, returned: 0 } });
  const k5 = await call('create_card', { p_parent_token: A.parent_token, p_card: { ...CARD, edu: 'college', institution: null, returned: true, income: 'i2' }, p_consent: true });
  await call('teacher_card', { p_token: A.teacher_token, p_card_id: k5.card_id, p_action: 'approve' });
  await call('log_guess', { p_code: A.code, p_device: devs[0], p_guesses: { city: 2, no_uni: 1, returned: 0 } });
  await call('log_guess', { p_code: A.code, p_device: devs[1], p_guesses: { city: 5, no_uni: 1, returned: 1 } });
  await call('log_guess', { p_code: A.code, p_device: devs[0], p_guesses: { city: 4, no_uni: 4, returned: 4 } });
  for (const d of devs.slice(0, 3)) await call('request_meeting', { p_code: A.code, p_device: d, p_card_id: cards[0].card_id, p_format: 'talk' });
  await call('request_meeting', { p_code: B.code, p_device: devs[3], p_card_id: cards[1].card_id, p_format: 'visit' });
  await call('parent_view', { p_edit_token: cards[0].edit_token });
  const p = await call('propose_meeting', { p_edit_token: cards[0].edit_token, p_starts_at: new Date(api.now() + 10 * 60e3), p_place: 'school', p_format: 'talk' });
  await call('teacher_meeting', { p_token: A.teacher_token, p_meeting_id: p.meeting_id, p_action: 'confirm' });
  const code = await call('parent_meeting', { p_edit_token: cards[0].edit_token, p_meeting_id: p.meeting_id, p_action: 'reveal' });
  await call('confirm_code', { p_device: devs[0], p_meeting_id: p.meeting_id, p_code: code.code });
  await call('confirm_code', { p_device: devs[1], p_meeting_id: p.meeting_id, p_code: 'xxxx' });
  await call('submit_reflection', { p_device: devs[0], p_meeting_id: p.meeting_id, p_surprise: 'path', p_next: 'task', p_interest: 5 });
  await call('teacher_meeting', { p_token: A.teacher_token, p_meeting_id: p.meeting_id, p_action: 'attended', p_value: 3 });
  await call('parent_meeting', { p_edit_token: cards[0].edit_token, p_meeting_id: p.meeting_id, p_action: 'next', p_value: 'task' });
  await call('complain', { p_card_id: cards[1].card_id, p_reason: 'wrong_info', p_body: 'не та профессия' });
  await call('class_map', { p_code: A.code, p_device: devs[0] });
  await call('class_map', { p_code: B.code, p_device: devs[3] });
  await call('class_map', { p_code: null, p_device: null });
  await call('my_status', { p_device: devs[0] });
  await call('my_status', { p_device: devs[3] });
  await call('parent_view', { p_edit_token: cards[0].edit_token });
  await call('teacher_dashboard', { p_token: A.teacher_token });
  await call('teacher_dashboard', { p_token: B.teacher_token });
  await call('psych_view', { p_token: A.psych_token });
  await call('teacher_new_link', { p_token: A.teacher_token, p_kind: 'psych' });
  return out;
}

test('parity: демо-движок и база отвечают одинаковыми по форме JSON', async () => {
  const sql = await makeSqlApi();
  try {
    const a = await script(sql);
    const b = await script(new LocalApi());
    assert.equal(a.length, b.length);
    for (let i = 0; i < a.length; i++) {
      assert.deepEqual(shape(b[i][1]), shape(a[i][1]), `shape differs in ${a[i][0]} (#${i})`);
    }
    // и по смыслу: метрика и сводки совпадают
    const last = (arr, fn) => arr.filter(([f]) => f === fn).map(([, r]) => r);
    assert.deepEqual(last(b, 'teacher_dashboard')[0].metric.confirmed, last(a, 'teacher_dashboard')[0].metric.confirmed);
    assert.deepEqual(last(b, 'class_map')[0].summaries, last(a, 'class_map')[0].summaries);
    assert.deepEqual(last(b, 'teacher_dashboard')[0].metric.guess, last(a, 'teacher_dashboard')[0].metric.guess);
    assert.deepEqual(last(b, 'log_guess'), last(a, 'log_guess'));
  } finally { await sql.close(); }
});
