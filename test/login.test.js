'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { CodexService } = require('../src/service');
const { RpcClient } = require('../src/rpc');

const flush = () => new Promise(resolve => setImmediate(resolve));
const chatgpt = { account: { type: 'chatgpt' } };
const unsigned = { account: null };

function fixture(t, reads = [chatgpt], early = false) {
  const log = [], calls = [], servers = [];
  const service = new CodexService({ log: text => log.push(text) });
  const controller = new AbortController();
  let opened = 0;
  service.boot = async () => {
    const child = new EventEmitter();
    for (const pipe of ['stdin', 'stdout', 'stderr']) child[pipe] = new PassThrough();
    child.kill = () => child.emit('exit', 0);
    const rpc = new RpcClient(child);
    const send = msg => child.stdout.write(JSON.stringify(msg) + '\n');
    child.stdin.on('data', data => {
      const { method, id, params } = JSON.parse(data);
      calls.push(method);
      if (method === 'account/read') {
        assert.deepEqual(params, { refreshToken: false });
        const result = reads.shift();
        if (result) send({ id, result });
      } else if (method === 'account/login/start') {
        send({ id, result: { loginId: 'this-login', authUrl: 'https://auth.openai.com/example' } });
        if (early) notify(true);
      } else if (method === 'model/list') send({ id, result: { data: [] } });
      else send({ id, result: {} });
    });
    service.rpc = rpc;
    servers.push(rpc);
    return rpc;
  };
  function notify(success, error, loginId = 'this-login') {
    service.rpc.emit('notification', 'account/login/completed', { loginId, success, error });
  }
  function login(success = true, error) {
    return service.login(async () => {
      opened++;
      notify(false, 'foreign', 'other-login');
      notify(success, error);
      return true;
    }, controller.signal);
  }
  t.after(() => service.dispose());
  return { login, service, log, calls, servers, controller, opened: () => opened };
}

test('one browser login and one verified read supply the model list, ignoring foreign callbacks', async t => {
  const f = fixture(t);
  const { account, warning } = await f.login();
  assert.equal(warning, '');
  await f.service.models(account);
  assert.deepEqual(f.calls, ['account/login/start', 'account/read', 'model/list']);
  assert.equal(f.service.rpc.listenerCount('notification'), 0);
});

test('the 15s completion limit does not abort a shared 45s account check', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const f = fixture(t, [null]);
  const checking = f.service.requireAccount();
  const completion = f.service.complete({ signal: f.controller.signal });
  await flush();
  t.mock.timers.tick(15000);
  await assert.rejects(completion, /account\/read/);
  assert.deepEqual(f.calls, ['account/read']);
  assert.equal(f.service.rpc.pending.size, 1);
  t.mock.timers.tick(12000);
  f.service.rpc.receive(JSON.stringify({ id: 1, result: chatgpt }));
  assert.deepEqual(await checking, chatgpt.account);
});

test('timed out login verification reopens the same profile without relaunching the browser', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const f = fixture(t, [null, chatgpt]);
  const result = f.login();
  await flush();
  t.mock.timers.tick(44999);
  await flush();
  assert.equal(f.servers[0].closed, false);
  t.mock.timers.tick(1);
  await flush();
  assert.equal(f.servers[0].closed, true);
  t.mock.timers.tick(350);
  assert.deepEqual((await result).account, chatgpt.account);
  assert.equal(f.opened(), 1);
  assert.equal(f.servers.length, 2);
  assert.deepEqual(f.calls, ['account/login/start', 'account/read', 'account/read']);
});

test('incomplete login can detect a saved account without exposing the raw callback error', async t => {
  const f = fixture(t, [unsigned, chatgpt]);
  const result = await f.login(false, 'network error https://example.test/?id_token=private user@example.test');
  assert.equal(result.warning, '认证网络连接失败');
  assert.deepEqual(result.account, chatgpt.account);
  assert.doesNotMatch(JSON.stringify([result, f.log]), /private|example\.test|id_token/);
  assert.equal(f.opened(), 1);
});

test('confirmation retries empty accounts only a bounded number of times, never accepts API keys', async t => {
  const f = fixture(t, [unsigned, unsigned, { account: { type: 'apiKey' } }]);
  await assert.rejects(f.login(), { code: 'LOGIN_REQUIRED' });
  assert.equal(f.calls.filter(x => x === 'account/read').length, 3);
  assert.equal(f.opened(), 1);
  assert.ok(!f.calls.includes('turn/start'));
});

test('user cancellation during an account read is immediate and never retries', async t => {
  const f = fixture(t, [null, chatgpt]);
  const result = f.login();
  await flush();
  f.controller.abort();
  await assert.rejects(result, { name: 'AbortError' });
  assert.deepEqual(f.calls, ['account/login/start', 'account/read']);
  assert.equal(f.service.rpc.listenerCount('notification'), 0);
});

test('withdrawal during retry delay prevents a new process or account check', async t => {
  const f = fixture(t, [unsigned, chatgpt]);
  const result = f.login();
  await flush();
  f.service.dispose();
  await assert.rejects(result, { name: 'AbortError' });
  assert.equal(f.servers.length, 1);
  assert.deepEqual(f.calls, ['account/login/start', 'account/read']);
});

test('cancelled browser login does not fall back to an existing user', async t => {
  const f = fixture(t);
  await assert.rejects(f.login(false, 'Login cancelled'), { name: 'AbortError' });
  assert.deepEqual(f.calls, ['account/login/start']);
});

test('a login callback in the start response chunk cannot be lost', async t => {
  const f = fixture(t, [chatgpt], true);
  const result = await f.login();
  assert.equal(result.account.type, 'chatgpt');
  assert.equal(f.opened(), 0);
});

test('a missing login notification results in a guarded local check and cancellation', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const f = fixture(t);
  const result = f.service.login(async () => true, f.controller.signal);
  await flush();
  t.mock.timers.tick(180000);
  assert.match((await result).warning, /超时/);
  assert.deepEqual(f.calls, ['account/login/start', 'account/login/cancel', 'account/read']);
});
