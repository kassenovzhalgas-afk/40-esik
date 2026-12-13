// Вызов функций базы через REST (PostgREST): POST /rest/v1/rpc/<функция>.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export class OfflineError extends Error {}

export function remoteApi(url = SUPABASE_URL, key = SUPABASE_KEY) {
  if (!url || !key) return null;
  const headers = { 'Content-Type': 'application/json', apikey: key };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`; // старый формат anon-ключа
  return {
    kind: 'remote',
    now: () => Date.now(),
    async call(fn, args = {}) {
      let res;
      try {
        res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args) });
      } catch (e) {
        throw new OfflineError(e.message);
      }
      if (!res.ok) {
        let msg = String(res.status);
        try { const j = await res.json(); msg = j.message || j.code || msg; } catch {}
        throw new Error(`server ${msg}`);
      }
      return res.json();
    },
  };
}
