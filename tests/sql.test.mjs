// Сценарии контракта против настоящего Postgres (PGlite) + проверки правил доступа.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSqlApi } from './sql-adapter.mjs';
import { SCENARIOS, CARD } from './contract.mjs';

for (const [name, run] of Object.entries(SCENARIOS)) {
  test(`sql: ${name}`, async () => {
    const api = await makeSqlApi();
    try { await run(api); } finally { await api.close(); }
  });
}

test('sql: публичный ключ не читает и не пишет таблицы напрямую', async () => {
  const api = await makeSqlApi();
  const { db } = api;
  try {
    const c = await api.call('create_class', { p_school: 'Школа', p_grade: 11 });
    await api.call('create_card', { p_parent_token: c.parent_token, p_card: CARD, p_consent: true });
    const asAnon = (sql) => db.transaction(async (tx) => { await tx.exec('set local role anon'); return tx.query(sql); });
    for (const t of ['classes', 'cards', 'meetings', 'requests', 'code_attempts', 'confirmations', 'reflections', 'complaints', 'guesses']) {
      await assert.rejects(asAnon(`select * from public.${t}`), /permission denied/, `select ${t}`);
    }
    await assert.rejects(asAnon(`insert into public.cards (class_id, number, sphere, profession, edu, work_place, offers, edit_hash)
      values (gen_random_uuid(), 99, 'it', 'developer', 'school', 'city', '{talk}', 'x')`), /permission denied/);
    await assert.rejects(asAnon(`update public.cards set approved = true`), /permission denied/);
    await assert.rejects(asAnon(`select * from private.dict`), /permission denied/);
    await assert.rejects(asAnon(`select private.hash('x')`), /permission denied/);
    await assert.rejects(asAnon(`select private.metric(gen_random_uuid())`), /permission denied/);
  } finally { await api.close(); }
});

test('sql: все публичные функции — SECURITY DEFINER с пустым search_path, RLS включён везде', async () => {
  const api = await makeSqlApi();
  try {
    const fns = (await api.db.query(`
      select p.proname, p.prosecdef, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'`)).rows;
    assert.ok(fns.length >= 20, `functions: ${fns.length}`);
    for (const f of fns) {
      assert.equal(f.prosecdef, true, `${f.proname} must be security definer`);
      assert.ok((f.proconfig || []).some((x) => x.startsWith('search_path=')), `${f.proname} must pin search_path`);
    }
    const tabs = (await api.db.query(`
      select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'`)).rows;
    assert.equal(tabs.length, 9);
    for (const t of tabs) assert.equal(t.relrowsecurity, true, `RLS on ${t.relname}`);
  } finally { await api.close(); }
});

test('sql: код встречи не уходит наружу ни одной функцией, кроме показа родителю', async () => {
  const api = await makeSqlApi();
  try {
    const { db } = api;
    const c = await api.call('create_class', { p_school: 'Школа', p_grade: 11 });
    const k = await api.call('create_card', { p_parent_token: c.parent_token, p_card: CARD, p_consent: true });
    await api.call('teacher_card', { p_token: c.teacher_token, p_card_id: k.card_id, p_action: 'approve' });
    const d = '11111111-1111-4111-8111-111111111111';
    await api.call('request_meeting', { p_code: c.code, p_device: d, p_card_id: k.card_id, p_format: 'talk' });
    const p = await api.call('propose_meeting', { p_edit_token: k.edit_token, p_starts_at: new Date(Date.now() + 10 * 60e3), p_place: 'school', p_format: 'talk' });
    await api.call('teacher_meeting', { p_token: c.teacher_token, p_meeting_id: p.meeting_id, p_action: 'confirm' });
    const code = (await db.query(`select code from public.meetings where id = $1`, [p.meeting_id])).rows[0].code;
    const outs = [
      await api.call('teacher_dashboard', { p_token: c.teacher_token }),
      await api.call('parent_view', { p_edit_token: k.edit_token }),
      await api.call('class_map', { p_code: c.code, p_device: d }),
      await api.call('my_status', { p_device: d }),
    ];
    const hasCodeKey = (o) => o && typeof o === 'object' && (('code' in o && o.code === code) || Object.values(o).some(hasCodeKey));
    for (const o of outs) assert.equal(hasCodeKey(o), false, JSON.stringify(o).slice(0, 200));
    const r = await api.call('parent_meeting', { p_edit_token: k.edit_token, p_meeting_id: p.meeting_id, p_action: 'reveal' });
    assert.equal(r.code, code);
  } finally { await api.close(); }
});
