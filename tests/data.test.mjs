// Блок «Остаться или уехать — в цифрах»: срез БНС полон и подписан на двух языках.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WAGES, RENT, RENT_PER_M2, FLAT_M2 } from '../app/data.js';
import { SPHERES } from '../app/lists.js';

const CITIES = ['aktobe', 'astana', 'almaty'];
const isTenge = (v) => Number.isInteger(v) && v >= 1000 && v < 5_000_000;

test('зарплаты БНС: строка для каждой сферы с кодом ОКЭД, суммы в тенге, подписи KZ и RU', () => {
  const used = SPHERES.filter((s) => s.bns).map((s) => s.bns);
  for (const code of used) assert.ok(WAGES.sectors[code], `нет отрасли ${code}`);
  for (const code of Object.keys(WAGES.sectors)) assert.ok(used.includes(code), `отрасль ${code} не нужна ни одной сфере`);
  for (const w of [WAGES.all, ...Object.values(WAGES.sectors)]) {
    assert.ok(w.kz?.trim() && w.ru?.trim(), `подпись отрасли ${w.ru}`);
    for (const c of CITIES) assert.ok(isTenge(w[c]), `${w.ru}, ${c}: ${w[c]}`);
  }
  assert.ok(WAGES.src.kz && WAGES.src.ru);
});

test('аренда: квартира 40 м² = цена БНС за 1 м² × 40, источник KZ и RU', () => {
  assert.equal(FLAT_M2, 40);
  for (const c of CITIES) {
    assert.ok(isTenge(RENT_PER_M2[c]), c);
    assert.equal(RENT[c], RENT_PER_M2[c] * FLAT_M2, c);
  }
  assert.ok(RENT.src.kz.includes(`${FLAT_M2} м²`) && RENT.src.ru.includes(`${FLAT_M2} м²`));
});
