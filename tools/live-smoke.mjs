// Проверка ЖИВОЙ базы одним сценарием пилота, по шагам, как их пройдёт настоящий класс:
// учитель создаёт класс → родитель заполняет карточку → учитель одобряет → трое учеников просят разговор →
// родитель предлагает время → учитель подтверждает → родитель открывает код → ученики вводят код и отвечают
// на 3 вопроса → учитель отмечает, сколько пришло → метрика класса.
//
//   node tools/live-smoke.mjs
//
// Пишет в настоящую базу: создаёт один класс «ТЕСТ smoke <дата>» и одну карточку с видимостью «только класс» —
// на карте города и в сводках других школ их нет. Запросы и встречи база сама удаляет через 60 дней.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { remoteApi } from '../app/api.js';
import { CARD } from '../tests/contract.mjs';

const api = remoteApi();
assert.ok(api, 'в app/config.js нет адреса базы');
const log = [];
async function step(name, fn, args) {
  const t0 = Date.now();
  const r = await api.call(fn, args);
  const ms = Date.now() - t0;
  log.push([name, fn, ms, r && r.error ? `ОШИБКА ${r.error}` : 'ok']);
  console.log(`${String(log.length).padStart(2)}. ${name.padEnd(44)} ${String(ms).padStart(5)} мс  ${r && r.error ? `ОШИБКА ${r.error}` : 'ok'}`);
  assert.ok(r && !r.error, `${name}: ${JSON.stringify(r)}`);
  return r;
}

const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
const cls = await step('учитель создаёт класс', 'create_class', { p_school: `ТЕСТ smoke ${stamp}`, p_grade: 11, p_letter: 'Т', p_lang: 'ru', p_students: 3 });
assert.match(cls.code, /^[A-Z2-9]{6}$/);
const info = await step('родитель открывает ссылку из чата', 'parent_class_info', { p_parent_token: cls.parent_token });
assert.equal(info.class.grade, 11);
const card = await step('родитель отправляет карточку', 'create_card', { p_parent_token: cls.parent_token, p_card: { ...CARD, offers: ['talk'] }, p_consent: true });
let d = await step('учитель видит новую карточку', 'teacher_dashboard', { p_token: cls.teacher_token });
assert.equal(d.cards.length, 1); assert.equal(d.cards[0].approved, false);
let m0 = await step('ученик до одобрения карточку не видит', 'class_map', { p_code: cls.code, p_device: randomUUID() });
assert.equal(m0.cards.length, 0);
await step('учитель одобряет карточку', 'teacher_card', { p_token: cls.teacher_token, p_card_id: card.card_id, p_action: 'approve' });
const kids = [randomUUID(), randomUUID(), randomUUID()];
const m1 = await step('ученик открывает карту класса по коду', 'class_map', { p_code: cls.code, p_device: kids[0] });
assert.equal(m1.cards.length, 1);
for (const [i, k] of kids.entries()) await step(`ученик ${i + 1} нажимает «Хочу: разговор»`, 'request_meeting', { p_code: cls.code, p_device: k, p_card_id: card.card_id, p_format: 'talk' });
const again = await api.call('request_meeting', { p_code: cls.code, p_device: kids[0], p_card_id: card.card_id, p_format: 'talk' });
assert.ok(!again.error || again.error === 'already', 'повторное нажатие с того же телефона');
d = await step('учитель видит 3 запроса — кворум', 'teacher_dashboard', { p_token: cls.teacher_token });
assert.equal(d.cards[0].pending, 3, 'ожидали 3 запроса');
const pv = await step('родитель открывает свою карточку', 'parent_view', { p_edit_token: card.edit_token });
assert.equal(pv.requests.pending, 3); assert.equal(pv.requests.quorum, true);
const meet = await step('родитель предлагает время (через 20 минут)', 'propose_meeting', { p_edit_token: card.edit_token, p_starts_at: new Date(Date.now() + 20 * 60e3), p_place: 'school', p_format: 'talk' });
await step('учитель подтверждает встречу', 'teacher_meeting', { p_token: cls.teacher_token, p_meeting_id: meet.meeting_id, p_action: 'confirm' });
const st = await step('ученик видит время и место в «Мои встречи»', 'my_status', { p_device: kids[1] });
assert.ok(st.requests.some((q) => q.meeting && q.meeting.id === meet.meeting_id), 'встреча не появилась у ученика');
const code = await step('родитель открывает код на встрече', 'parent_meeting', { p_edit_token: card.edit_token, p_meeting_id: meet.meeting_id, p_action: 'reveal' });
assert.match(code.code, /^\d{4}$/);
const wrong = await api.call('confirm_code', { p_device: kids[2], p_meeting_id: meet.meeting_id, p_code: code.code === '0000' ? '1111' : '0000' });
assert.equal(wrong.error, 'wrong_code', 'неверный код должен отклоняться');
for (const [i, k] of kids.entries()) await step(`ученик ${i + 1} вводит код`, 'confirm_code', { p_device: k, p_meeting_id: meet.meeting_id, p_code: code.code });
await step('ученик 1 отвечает на 3 вопроса', 'submit_reflection', { p_device: kids[0], p_meeting_id: meet.meeting_id, p_surprise: 'path', p_next: 'visit', p_interest: 4 });
await step('учитель отмечает: пришло 3', 'teacher_meeting', { p_token: cls.teacher_token, p_meeting_id: meet.meeting_id, p_action: 'attended', p_value: 3 });
d = await step('метрика в панели учителя', 'teacher_dashboard', { p_token: cls.teacher_token });
assert.equal(d.metric.confirmed, 3, `подтверждённых ${d.metric.confirmed}, ожидали 3`);
assert.equal(d.metric.reflections, 1);
const ms = log.map((x) => x[2]).sort((a, b) => a - b);
console.log(`\nВсё прошло: вызовов — ${log.length}, медиана ${ms[Math.floor(ms.length / 2)]} мс, максимум ${ms[ms.length - 1]} мс.`);
console.log(`Метрика тестового класса ${cls.code}: ${d.metric.confirmed} из ${d.metric.students} учеников с подтверждённым действием.`);
