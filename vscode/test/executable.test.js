'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveExecutable, matchesMachO } = require('../src/executable');

function thin(arch) {
  const data = Buffer.alloc(32);
  data.writeUInt32LE(0xfeedfacf, 0);
  data.writeUInt32LE(arch === 'arm64' ? 0x0100000c : 0x01000007, 4);
  return data;
}
function fixture(t, arch = 'arm64') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'linesprout-executable-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const options = { platform: 'darwin', arch, home: root, env: { PATH: '' } };
  const write = (relative, data = thin(arch)) => {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data, { mode: 0o755 });
    return file;
  };
  return { root, options, write };
}

for (const arch of ['arm64', 'x64']) {
  test(`macOS ${arch} chooses the matching binary from a multi-architecture extension`, (t) => {
    const f = fixture(t, arch);
    f.write('official/bin/other/codex', thin(arch === 'arm64' ? 'x64' : 'arm64'));
    f.write('official/bin/windows/codex.exe', 'MZ');
    const expected = f.write(`official/bin/${arch}/codex`);
    assert.equal(resolveExecutable('', path.join(f.root, 'official'), f.options), expected);
  });
}

test('configured Mac binary rejects wrong architecture, scripts, and missing paths', (t) => {
  const f = fixture(t);
  assert.throws(() => resolveExecutable(f.write('wrong/codex', thin('x64')), '', f.options), /架构/);
  assert.throws(() => resolveExecutable(f.write('script/codex', '#!/usr/bin/env node\n'), '', f.options), /原生程序/);
  assert.throws(() => resolveExecutable(path.join(f.root, 'missing'), '', f.options), /不存在/);
  assert.throws(() => resolveExecutable('relative/codex', '', f.options), /绝对路径/);
});

test('Mac executable permission errors are actionable and do not trigger chmod', (t) => {
  const f = fixture(t);
  const file = f.write('denied/codex');
  const io = { ...fs, accessSync() { throw Object.assign(new Error('denied'), { code: 'EACCES' }); } };
  assert.throws(() => resolveExecutable(file, '', { ...f.options, io }), /执行权限/);
});

test('Dock-launched VS Code finds a native user installation with an empty PATH', (t) => {
  const f = fixture(t);
  const expected = f.write('.local/bin/codex');
  assert.equal(resolveExecutable('', '', f.options), expected);
});

test('an unusable PATH binary does not hide a later compatible installation', (t) => {
  const f = fixture(t);
  const wrong = f.write('wrong/codex', thin('x64'));
  const expected = f.write('correct/codex');
  f.options.env.PATH = [path.dirname(wrong), path.dirname(expected)].join(path.delimiter);
  assert.equal(resolveExecutable('', '', f.options), expected);
});

test('npm script symlink resolves to its optional native package instead of being spawned', (t) => {
  const f = fixture(t);
  const shim = f.write('node-bin/codex', '#!/usr/bin/env node\n');
  const script = f.write('npm/@openai/codex/bin/codex.js', '#!/usr/bin/env node\n');
  const expected = f.write('npm/@openai/codex/node_modules/@openai/codex-darwin-arm64/vendor/aarch64-apple-darwin/codex/codex');
  const io = { ...fs, realpathSync: (file) => file === shim ? script : fs.realpathSync(file) };
  f.options.env.PATH = path.dirname(shim);
  assert.equal(resolveExecutable('', '', { ...f.options, io }), expected);
});

test('Windows continues finding its official binary and rejects command wrappers', (t) => {
  const f = fixture(t);
  f.options.platform = 'win32'; f.options.arch = 'x64';
  const expected = f.write('official/bin/windows-x86_64/codex.exe', 'MZ');
  assert.equal(resolveExecutable('', path.join(f.root, 'official'), f.options), expected);
  assert.throws(() => resolveExecutable(f.write('codex.cmd', '@echo off'), '', f.options), /原生可执行/);
});

test('universal Mach-O supports both CPUs while malformed and foreign files are rejected', () => {
  for (const wide of [false, true]) {
    const stride = wide ? 32 : 20;
    const data = Buffer.alloc(8 + 2 * stride);
    data.writeUInt32BE(wide ? 0xcafebabf : 0xcafebabe, 0);
    data.writeUInt32BE(2, 4);
    data.writeUInt32BE(0x01000007, 8);
    data.writeUInt32BE(0x0100000c, 8 + stride);
    assert.equal(matchesMachO(data, 'arm64'), true);
    assert.equal(matchesMachO(data, 'x64'), true);
    assert.equal(matchesMachO(data.subarray(0, 16), 'arm64'), false);
  }
  assert.equal(matchesMachO(Buffer.from('MZ executable'), 'arm64'), false);
  assert.equal(matchesMachO(Buffer.from([0x7f, 0x45, 0x4c, 0x46]), 'x64'), false);
  assert.equal(matchesMachO(thin('arm64'), 'x64'), false);
});
