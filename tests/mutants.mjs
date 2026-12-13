// Мутационная проверка: портим по одному правилу в db/api.sql и убеждаемся, что тесты SQL это замечают.
// Запуск: npm run mutants. Каждый мутант должен уронить tests/sql.test.mjs, а исходный файл — пройти.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = readFileSync(join(ROOT, 'db/api.sql'), 'utf8');

const MUTANTS = [
  ['ученикам видны неодобренные карточки',
    'where k.approved and not k.hidden and private.visible(k, kc, c)',
    'where not k.hidden and private.visible(k, kc, c)'],
  ['групповая встреча уже при 2 запросах, а не при 3',
    'if v_pending < 3 and', 'if v_pending < 2 and'],
  ['подтверждений больше, чем учеников пришло по отметке учителя',
    'where attended is not null and rn <= attended)', 'where attended is not null)'],
  ['сводка дохода уже при 4 карточках, а не при 5',
    'having count(*) >= 5', 'having count(*) >= 4'],
  ['6 попыток ввода кода вместо 5',
    'if coalesce(v_attempts, 0) >= 5 then', 'if coalesce(v_attempts, 0) >= 6 then'],
  ['«Угадай свой класс» считает и неодобренные карточки',
    'from public.cards k where k.class_id = c.id and k.approved and not k.hidden;',
    'from public.cards k where k.class_id = c.id and not k.hidden;'],
  ['повторная догадка с того же телефона тоже идёт в метрику',
    'v_first := not exists (select 1 from public.guesses where class_id = c.id and device = p_device);',
    'v_first := true;'],
  ['экран зала показывает итог догадок уже при 2 ответивших',
    "when (gs ->> 'devices')::int >= 3 then gs end", "when (gs ->> 'devices')::int >= 2 then gs end"],
];

const dir = mkdtempSync(join(tmpdir(), '40esik-mutants-'));
const runSqlTests = (file) => spawnSync(process.execPath, ['--test', 'tests/sql.test.mjs'],
  { cwd: ROOT, env: { ...process.env, API_SQL: file }, encoding: 'utf8' }).status === 0;

let bad = 0;
try {
  const control = join(dir, 'control.sql');
  writeFileSync(control, SRC);
  const ok = runSqlTests(control);
  console.log(`${ok ? '✓' : '✗'} исходный db/api.sql проходит тесты`);
  if (!ok) bad++;
  MUTANTS.forEach(([name, from, to], i) => {
    const n = SRC.split(from).length - 1;
    if (n !== 1) { console.log(`✗ ${name}: образец найден ${n} раз, нужен ровно 1`); bad++; return; }
    const file = join(dir, `mutant${i + 1}.sql`);
    writeFileSync(file, SRC.replace(from, to));
    const caught = !runSqlTests(file);
    console.log(`${caught ? '✓ пойман' : '✗ НЕ ПОЙМАН'}: ${name}`);
    if (!caught) bad++;
  });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(bad ? `ИТОГ: ${bad} проблем` : `ИТОГ: все ${MUTANTS.length} мутантов пойманы`);
process.exit(bad ? 1 : 0);
