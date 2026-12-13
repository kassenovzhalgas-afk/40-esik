// Те же сценарии контракта против встроенного демо-движка (app/local.js).
import test from 'node:test';
import { LocalApi } from '../app/local.js';
import { SCENARIOS } from './contract.mjs';

for (const [name, run] of Object.entries(SCENARIOS)) {
  test(`local: ${name}`, async () => {
    const api = new LocalApi();
    await run(api);
  });
}
