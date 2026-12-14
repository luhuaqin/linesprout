'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { CodexService } = require('../src/service');
const { buildPrompt, parseCompletion } = require('../src/completion');

async function main() {
  const [binary, storage, phase = 'sample'] = process.argv.slice(2);
  if (!binary || !storage) throw new Error('Usage: node scripts/benchmark.js <codex.exe> <extension-storage> [phase]');
  const service = new CodexService({ executable: async () => binary, storage });
  const samples = [
    { filename: 'math.ts', language: 'typescript', prefix: 'export function sum(a: number, b: number): number {\n  ', suffix: '\n}\n', check: (text) => /return\s+a\s*\+\s*b/.test(text) },
    { filename: 'user.ts', language: 'typescript', prefix: 'interface User { id: string; name: string; }\n// Return the user name, or "Unknown" when no user exists.\nexport function displayName(user: User | undefined): string {\n  ', suffix: '\n}\n', check: (text) => text.includes('Unknown') && /user/.test(text) },
  ];
  const results = [];
  try {
    const available = await service.models();
    for (const model of ['gpt-6.2-sol', 'gpt-6-luna']) {
      if (!available.some((item) => item.model === model)) continue;
      for (const sample of samples) {
        const started = Date.now();
        const raw = await service.complete({ prompt: buildPrompt({ ...sample, maxLines: 3 }), model, effort: 'low', timeoutMs: 30000, signal: new AbortController().signal });
        const text = parseCompletion(raw, sample.suffix, 3);
        const result = { model, sample: sample.filename, ms: Date.now() - started, valid: sample.check(text), chars: text.length };
        results.push(result);
        console.log(JSON.stringify(result));
      }
    }
    await fs.mkdir(path.resolve(__dirname, '../.local'), { recursive: true });
    await fs.writeFile(path.resolve(__dirname, `../.local/benchmark-${phase.replace(/[^a-z0-9-]/gi, '')}.json`), JSON.stringify(results, null, 2));
  } finally { service.dispose(); }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
