// Два языка интерфейса: одинаковые ключи и подстановки, подписи справочников, казахские даты.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DICTS, lang, formatWhen, KZ_MONTHS, schoolName, DEMO_SCHOOL } from '../app/i18n.js';
import * as L from '../app/lists.js';

const sorted = (o) => Object.keys(o).sort();
const vars = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const texts = (d) => [
  ...Object.entries(d).filter(([k]) => k !== 'errors'),
  ...Object.entries(d.errors).map(([k, v]) => [`errors.${k}`, v]),
];

test('словари KZ и RU: одни и те же ключи', () => {
  assert.deepEqual(sorted(DICTS.kz), sorted(DICTS.ru));
  assert.deepEqual(sorted(DICTS.kz.errors), sorted(DICTS.ru.errors));
});

test('тексты не пустые, подстановки {…} совпадают', () => {
  const kz = Object.fromEntries(texts(DICTS.kz));
  for (const [k, ru] of texts(DICTS.ru)) {
    assert.ok(String(ru).trim(), `пустой RU: ${k}`);
    assert.ok(String(kz[k] ?? '').trim(), `пустой KZ: ${k}`);
    assert.deepEqual(vars(kz[k]), vars(ru), `подстановки в ${k}`);
  }
});

test("каждый ключ t('…') из app.js есть в обоих словарях", () => {
  const src = readFileSync(new URL('../app/app.js', import.meta.url), 'utf8');
  const used = [...new Set([...src.matchAll(/\bt\('(\w+)'/g)].map((m) => m[1]))];
  assert.ok(used.length > 50, `нашли только ${used.length} ключей`);
  assert.deepEqual(used.filter((k) => !(k in DICTS.kz) || !(k in DICTS.ru)), []);
});

test('справочники подписаны на обоих языках', () => {
  for (const [list, items] of Object.entries(L)) {
    if (!Array.isArray(items)) continue;
    for (const it of items) assert.ok(String(it.kz ?? '').trim() && String(it.ru ?? '').trim(), `${list}: ${it.id}`);
  }
});

test('казахская дата — как в CLDR, а не «M12» из урезанной ICU в Chrome', () => {
  const cldr = new Intl.DateTimeFormat('kk-KZ', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  assert.equal(KZ_MONTHS.length, 12);
  for (let m = 0; m < 12; m++) {
    for (const [h, min] of [[0, 0], [9, 5], [23, 59]]) {
      const d = new Date(2026, m, 13, h, min);
      assert.equal(formatWhen(d, 'kz'), cldr.format(d));
    }
  }
  assert.equal(formatWhen(new Date(2026, 11, 13, 9, 52), 'ru'), '13 декабря в 09:52');
});

test('демо-школа подписана на текущем языке, настоящая школа — как есть', () => {
  assert.equal(schoolName(DEMO_SCHOOL.kz), DEMO_SCHOOL[lang()]);
  assert.equal(schoolName(DEMO_SCHOOL.ru), DEMO_SCHOOL[lang()]);
  assert.equal(schoolName('Школа-лицей № 1'), 'Школа-лицей № 1');
});

// В Node полная ICU, поэтому Intl с 'kk-KZ' здесь работает, а в Chrome — нет (печатает «M12»).
// Правило: каждый вызов Intl.* и toLocale…() в коде приложения получает ровно 'ru-RU', казахский формат — только через formatWhen.
const localeArgs = (code) => [...code.matchAll(/(Intl\.\w+|toLocale\w*)\(\s*([^,)]*)/g)].map((m) => m[2].trim());
test("Intl и toLocale…() в приложении вызываются только с 'ru-RU'", () => {
  // само правило ловит прежний when(): new Intl.DateTimeFormat(lang() === 'kz' ? 'kk-KZ' : 'ru-RU', …)
  assert.ok(localeArgs("new Intl.DateTimeFormat(lang() === 'kz' ? 'kk-KZ' : 'ru-RU', {").some((a) => a !== "'ru-RU'"));
  const dir = new URL('../app/', import.meta.url);
  for (const f of ['app.js', 'i18n.js', 'local.js', 'demo.js', 'api.js', 'lists.js', 'data.js']) {
    const code = readFileSync(new URL(f, dir), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    for (const arg of localeArgs(code)) assert.equal(arg, "'ru-RU'", `${f}: ${arg}`);
  }
});
