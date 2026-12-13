// Адаптер: функции из db/api.sql в Postgres (PGlite, WASM), вызов от роли anon — как через публичный ключ.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { dictSql } from '../tools/gen-dict.mjs';

const read = (f) => readFileSync(f === 'api.sql' && process.env.API_SQL ? process.env.API_SQL : new URL(`../db/${f}`, import.meta.url), 'utf8');

export async function makeSqlApi() {
  const db = new PGlite();
  // роли, которые в Supabase уже есть
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    grant usage on schema public to anon, authenticated;`);
  await db.exec(read('schema.sql'));
  await db.exec(dictSql());
  await db.exec(read('api.sql'));

  async function call(fn, args = {}) {
    const keys = Object.keys(args);
    const vals = keys.map((k) => {
      const v = args[k];
      if (v instanceof Date) return v.toISOString();
      if (v !== null && typeof v === 'object') return JSON.stringify(v);
      return v;
    });
    const list = keys.map((k, i) => `${k} => $${i + 1}`).join(', ');
    return db.transaction(async (tx) => {
      await tx.exec('set local role anon');
      const r = await tx.query(`select public.${fn}(${list}) as r`, vals);
      return r.rows[0].r;
    });
  }

  // «перемотка времени»: сдвигаем все сохранённые моменты в прошлое
  async function travel(ms) {
    const iv = `${Math.round(ms / 1000)} seconds`;
    const shift = (t, cols) =>
      `update public.${t} set ${cols.map((c) => `${c} = ${c} - '${iv}'::interval`).join(', ')};`;
    await db.exec([
      shift('classes', ['created_at']),
      shift('cards', ['created_at', 'updated_at']),
      shift('meetings', ['starts_at', 'created_at', 'code_shown_at']),
      shift('requests', ['created_at']),
      shift('confirmations', ['created_at']),
      shift('reflections', ['created_at']),
      shift('complaints', ['created_at']),
      shift('guesses', ['created_at']),
    ].join('\n'));
  }

  return { kind: 'sql', db, call, travel, now: () => Date.now(), close: () => db.close() };
}
