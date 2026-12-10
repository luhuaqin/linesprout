'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { RpcClient } = require('../src/rpc');

function mock() {
  const child = new EventEmitter();
  child.stdin = new PassThrough(); child.stdout = new PassThrough(); child.stderr = new PassThrough();
  child.kill = () => child.emit('exit', 0);
  const sent = [];
  child.stdin.on('data', (data) => sent.push(JSON.parse(data.toString())));
  return { child, sent, rpc: new RpcClient(child, 100) };
}

test('out-of-order replies and UTF-8 fragmented notifications are routed correctly', async () => {
  const { child, sent, rpc } = mock();
  const a = rpc.request('a'); const b = rpc.request('b');
  child.stdout.write(JSON.stringify({ id: sent[1].id, result: 2 }) + '\n');
  child.stdout.write(JSON.stringify({ id: sent[0].id, result: 1 }) + '\n');
  assert.deepEqual(await Promise.all([a, b]), [1, 2]);
  const event = new Promise((resolve) => rpc.once('notification', (_, params) => resolve(params)));
  const data = Buffer.from(JSON.stringify({ method: 'test', params: { text: '中文' } }) + '\n');
  for (const byte of data) child.stdout.write(Buffer.from([byte]));
  assert.deepEqual(await event, { text: '中文' });
  rpc.dispose();
});

test('timeouts, process death, and raw errors do not leak credentials', async () => {
  const { child, rpc, sent } = mock();
  const error = rpc.request('error');
  child.stdout.write(JSON.stringify({ id: sent[0].id, error: { code: -32000, message: 'private-source-and-token' } }) + '\n');
  await assert.rejects(error, (e) => !e.message.includes('private-source-and-token'));
  await assert.rejects(rpc.request('timeout'), /超时/);
  const pending = rpc.request('pending');
  child.emit('exit', 1);
  await assert.rejects(pending, /退出/);
  assert.equal(rpc.pending.size, 0);
});

test('tool approvals are rejected and unknown server methods fail closed', () => {
  const { child, rpc, sent } = mock();
  child.stdout.write(JSON.stringify({ id: 'tool', method: 'item/commandExecution/requestApproval', params: {} }) + '\n');
  assert.deepEqual(sent[0], { id: 'tool', result: { decision: 'decline' } });
  child.stdout.write(JSON.stringify({ id: 'unknown', method: 'danger/new', params: {} }) + '\n');
  assert.equal(sent[1].error.code, -32601);
  rpc.dispose();
});
