// Генерирует db/dict.sql из app/lists.js: база принимает только коды из справочников.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DICT_KINDS, SPHERES, PROFESSIONS, INSTITUTIONS } from '../app/lists.js';

const q = (s) => (s == null ? 'null' : `'${String(s).replace(/'/g, "''")}'`);

export function checkLists() {
  const problems = [];
  for (const [kind, items] of Object.entries(DICT_KINDS)) {
    const seen = new Set();
    for (const it of items) {
      if (!/^[a-z0-9_]{1,40}$/.test(it.id)) problems.push(`${kind}: bad id ${it.id}`);
      if (seen.has(it.id)) problems.push(`${kind}: duplicate ${it.id}`);
      seen.add(it.id);
    }
  }
  const spheres = new Set(SPHERES.map((s) => s.id));
  for (const p of PROFESSIONS) {
    if (!spheres.has(p.s)) problems.push(`profession ${p.id}: unknown sphere ${p.s}`);
    if (!p.kz || !p.ru) problems.push(`profession ${p.id}: missing translation`);
  }
  for (const i of INSTITUTIONS) {
    if (!['college', 'university'].includes(i.parent)) problems.push(`institution ${i.id}: bad type ${i.parent}`);
  }
  for (const s of SPHERES) {
    if (!PROFESSIONS.some((p) => p.s === s.id)) problems.push(`sphere ${s.id}: no professions`);
  }
  return problems;
}

export function dictSql() {
  const rows = [];
  for (const [kind, items] of Object.entries(DICT_KINDS)) {
    for (const it of items) rows.push(`(${q(kind)}, ${q(it.id)}, ${q(it.parent ?? null)})`);
  }
  return [
    '-- Сгенерировано tools/gen-dict.mjs из app/lists.js. Не править вручную: npm run dict.',
    'delete from private.dict;',
    'insert into private.dict (kind, code, parent) values',
    '  ' + rows.join(',\n  ') + ';',
    '',
  ].join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = checkLists();
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  const out = new URL('../db/dict.sql', import.meta.url);
  writeFileSync(out, dictSql());
  const n = Object.values(DICT_KINDS).reduce((a, b) => a + b.length, 0);
  console.log(`db/dict.sql: ${n} values`);
}
