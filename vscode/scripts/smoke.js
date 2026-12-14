'use strict';
const path = require('node:path');
const { CodexService } = require('../src/service');

async function main() {
  const binary = process.argv[2];
  if (!binary) throw new Error('Usage: node scripts/smoke.js <absolute-codex-path>');
  const service = new CodexService({ executable: async () => binary, storage: path.resolve(__dirname, '../.local/smoke'), log: console.log });
  try {
    await service.start();
    const { account } = await service.account();
    console.log(JSON.stringify({ protocol: 'ok', authType: account?.type || 'not-signed-in' }));
    if (account?.type === 'chatgpt') {
      const models = await service.models();
      console.log(JSON.stringify({ modelCount: models.length }));
    } else {
      try { await service.requireAccount(); }
      catch (error) { if (error.code !== 'LOGIN_REQUIRED') throw error; console.log('PASS: unsigned account cannot generate completions'); }
    }
  } finally { service.dispose(); }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
