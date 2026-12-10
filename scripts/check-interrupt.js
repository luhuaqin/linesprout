'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { CodexService } = require('../src/service');
const { buildPrompt, parseCompletion } = require('../src/completion');

async function main() {
  const [binary, storage] = process.argv.slice(2);
  if (!binary || !storage) throw new Error('Usage: node scripts/check-interrupt.js <codex.exe> <extension-storage>');
  let connections = 0;
  const service = new CodexService({ executable: async () => binary, storage, log: () => connections++ });
  try {
    await service.requireAccount();
    const rpc = await service.start();
    const controller = new AbortController();
    const listener = (method) => { if (method === 'turn/started') controller.abort(); };
    rpc.on('notification', listener);
    const sample = { filename: 'example.ts', language: 'typescript', prefix: 'export function sum(a: number, b: number) {\n  ', suffix: '\n}', maxLines: 3 };
    await assert.rejects(service.complete({ prompt: buildPrompt(sample), model: 'gpt-6.2-sol', effort: 'low', signal: controller.signal, timeoutMs: 20000 }), { name: 'AbortError' });
    rpc.off('notification', listener);
    assert.equal(rpc.closed, false, 'The same App Server must survive an interrupted turn');
    assert.equal(service.rpc, rpc);
    console.log('PASS: real turn interrupted without restarting App Server');
    const started = Date.now();
    const intentSample = {
      filename: 'user.ts', language: 'typescript', maxLines: 3,
      fileHeader: 'interface User { name: string; email: string; }',
      prefix: '// Display email now; previously this displayed the name.\nexport function displayUser(user: User): string {\n  ',
      suffix: '\n}\n',
      recentEdits: [{ line: 1, inserted: 'Display email now', removedChars: 12 }],
    };
    const raw = await service.complete({ prompt: buildPrompt(intentSample), model: 'gpt-6.2-sol', effort: 'low', signal: new AbortController().signal, timeoutMs: 20000 });
    const text = parseCompletion(raw, intentSample.suffix, 3);
    const result = { ms: Date.now() - started, reusedConnection: service.rpc === rpc, connections, followedRecentEdit: /user\.email/.test(text), chars: text.length };
    console.log(JSON.stringify(result));
    assert.equal(result.followedRecentEdit, true);
    await fs.writeFile(path.resolve(__dirname, '../.local/check-interrupt.json'), JSON.stringify(result, null, 2));
  } finally { service.dispose(); }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
