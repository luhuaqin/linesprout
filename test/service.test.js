'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { CodexService } = require('../src/service');

async function createService(t, { accountType = 'chatgpt', stall = false, confirmInterrupt = true } = {}) {
  const storage = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-inline-test-'));
  const calls = [];
  let killed = false;
  const child = new EventEmitter();
  child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.stdin = new PassThrough();
  child.kill = () => { killed = true; child.emit('exit', 0); };
  const response = (data) => child.stdout.write(JSON.stringify(data) + '\n');
  child.stdin.on('data', (data) => {
    const request = JSON.parse(data.toString()); calls.push(request);
    const answers = {
      initialize: {}, 'account/read': { account: { type: accountType } },
      'thread/start': { thread: { id: 'thread-1' } }, 'thread/unsubscribe': {},
      'turn/start': { turn: { id: 'turn-1' } },
    };
    if (request.method === 'turn/start' && !stall) {
      // A completion can arrive before the RPC acknowledgement on a fast backend.
      response({ method: 'item/completed', params: { threadId: 'thread-1', item: { type: 'agentMessage', text: '{"completion":"return 1;"}' } } });
      response({ method: 'turn/completed', params: { threadId: 'thread-1', turn: { status: 'completed', items: [] } } });
    }
    if (request.method === 'turn/interrupt' && confirmInterrupt) {
      response({ method: 'turn/completed', params: { threadId: 'thread-1', turn: { status: 'interrupted', items: [] } } });
    }
    if (request.id) response({ id: request.id, result: answers[request.method] || {} });
  });
  const service = new CodexService({ executable: async () => '/fake/codex', storage, spawnProcess: (_file, _args, options) => {
    assert.equal(options.windowsHide, true);
    assert.equal(options.shell, false);
    assert.equal(options.env.OPENAI_API_KEY, undefined);
    assert.equal(options.env.CODEX_HOME, path.join(storage, 'codex-home'));
    return child;
  } });
  t.after(async () => { service.dispose(); await fs.rm(storage, { recursive: true, force: true }); });
  return { service, calls, get killed() { return killed; } };
}

const input = (signal, timeoutMs = 1000) => ({ prompt: 'Complete an example', model: 'test-model', effort: 'low', timeoutMs, signal });

test('logout asks the isolated backend to remove its login and closes the process', async (t) => {
  const mock = await createService(t);
  await mock.service.requireAccount();
  await mock.service.logout();
  assert.equal(mock.calls.filter((call) => call.method === 'account/logout').length, 1);
  assert.equal(mock.killed, true);
  assert.equal(mock.service.rpc, null);
});

test('ChatGPT generation uses ephemeral isolated threads and releases resources', async (t) => {
  const { service, calls } = await createService(t);
  const result = await service.complete(input(new AbortController().signal));
  assert.equal(result, '{"completion":"return 1;"}');
  const start = calls.find((call) => call.method === 'thread/start').params;
  assert.equal(start.ephemeral, true);
  assert.equal(start.modelProvider, 'openai');
  assert.equal(start.sandbox, 'read-only');
  assert.deepEqual(start.environments, []);
  assert.ok(calls.some((call) => call.method === 'thread/unsubscribe'));
});

test('API-key identity cannot start a billable turn', async (t) => {
  const { service, calls } = await createService(t, { accountType: 'apiKey' });
  await assert.rejects(service.complete(input(new AbortController().signal)), { code: 'LOGIN_REQUIRED' });
  assert.ok(!calls.some((call) => call.method === 'turn/start'));
});

test('cancellation interrupts the actual turn and preserves the authenticated process', async (t) => {
  const mock = await createService(t, { stall: true });
  const controller = new AbortController();
  const result = mock.service.complete(input(controller.signal));
  while (!mock.calls.some((call) => call.method === 'turn/start')) await new Promise((resolve) => setTimeout(resolve, 2));
  controller.abort();
  await assert.rejects(result, { name: 'AbortError' });
  assert.equal(mock.killed, false);
  assert.ok(mock.calls.some((call) => call.method === 'turn/interrupt' && call.params.turnId === 'turn-1'));
  await mock.service.requireAccount();
  assert.equal(mock.calls.filter((call) => call.method === 'initialize').length, 1);
});

test('timeout interrupts the turn without leaving an orphan or restarting the process', async (t) => {
  const mock = await createService(t, { stall: true });
  await assert.rejects(mock.service.complete(input(new AbortController().signal, 30)), /超时/);
  assert.equal(mock.killed, false);
  assert.ok(mock.calls.some((call) => call.method === 'turn/interrupt'));
});

test('unconfirmed interruption still terminates the backend within a bounded deadline', async (t) => {
  const mock = await createService(t, { stall: true, confirmInterrupt: false });
  await assert.rejects(mock.service.complete(input(new AbortController().signal, 20)), /超时/);
  assert.equal(mock.killed, true);
});

test('disposing during binary discovery prevents a late process launch', async t => {
  const storage = await fs.mkdtemp(path.join(os.tmpdir(), 'linesprout-boot-'));
  t.after(() => fs.rm(storage, { recursive: true, force: true }));
  let release;
  let launches = 0;
  const service = new CodexService({ storage, executable: () => new Promise(resolve => { release = resolve; }),
    spawnProcess: () => { launches++; throw new Error('unexpected launch'); } });
  const pending = service.start();
  while (!release) await new Promise(resolve => setTimeout(resolve, 2));
  service.dispose();
  release('mock');
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(launches, 0);
});
