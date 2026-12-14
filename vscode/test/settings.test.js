'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { snapshot, updateSettings, settingsPanel } = require('../src/settings');
const schema = require('../package.json').contributes.configuration.properties;

function fakeConfig() {
  const user = { debounceMs: 600 };
  const workspace = { maxCompletionLines: 4 };
  const config = {
    inspect: key => ({ globalValue: user[key], workspaceValue: workspace[key] }),
    get: key => workspace[key] ?? user[key] ?? schema['codexInline.' + key].default,
    async update(key, value, scope) {
      assert.equal(scope, 'user');
      if (key === 'timeoutMs') throw new Error('Test failure');
      user[key] = value;
    },
  };
  return { user, workspace, config, base: snapshot(config).values };
}

test('user changes preserve workspace overrides and reset removes only eligible user values', async () => {
  const { config, base, user } = fakeConfig();
  assert.equal(Object.keys(base).length, 9);
  assert.deepEqual(snapshot(config).locked, ['maxCompletionLines']);
  await updateSettings(config, 'user', { base, changes: { automatic: false, model: 'fixture', excludedLanguages: ['log','log'] } });
  assert.deepEqual(user, { debounceMs: 600, automatic: false, model: 'fixture', excludedLanguages: ['log'] });
  await updateSettings(config, 'user', { base: snapshot(config).values }, true);
  assert.equal(config.get('automatic'), true);
  assert.equal(config.get('maxCompletionLines'), 4);
  assert.equal(config.get('debounceMs'), 400);
});

test('invalid, locked, stale and unknown settings cannot overwrite the native configuration', async () => {
  const { config, user, base } = fakeConfig();
  for (const changes of [{ debounceMs: 1 }, { minIntervalMs: 999 }, { maxCompletionLines: 9 }, { executablePath: 'codex.cmd' },
    { maxContextChars: 20001 }, { automatic: 1 }, { model: [] }, { excludedLanguages: [null] }, { constructor: 'x' }, { privacy: true }]) {
    await assert.rejects(updateSettings(config, 'user', { base, changes }));
  }
  assert.deepEqual(user, { debounceMs: 600 });
  user.debounceMs = 800;
  await assert.rejects(updateSettings(config, 'user', { base, changes: { debounceMs: 1000 } }));
  assert.equal(user.debounceMs, 800);
});

test('failed batch restores previous user settings', async () => {
  const { config, base, user } = fakeConfig();
  await assert.rejects(updateSettings(config, 'user', { base, changes: { debounceMs: 800, timeoutMs: 4000 } }));
  assert.equal(user.debounceMs, 600);
});

test('webview is a singleton with a restricted CSP, explicit commands and state sync', async () => {
  const { config, base, user } = fakeConfig();
  let receive, close, panels = 0;
  const posted = [], executed = [];
  const webview = { cspSource: 'vscode-webview:', asWebviewUri: s => s,
    onDidReceiveMessage(fn) { receive = fn; }, postMessage(msg) { posted.push(msg); } };
  const vscode = {
    Uri: { joinPath: (...parts) => parts.join('/') }, ViewColumn: { Active: 1 }, ConfigurationTarget: { Global: 'user' },
    workspace: { getConfiguration: () => config },
    commands: { executeCommand: name => executed.push(name) },
    window: { createWebviewPanel(type, title, col, options) {
      panels++;
      assert.deepEqual(options.localResourceRoots, ['root/media']);
      return { webview, reveal() {}, onDidDispose(fn) { close = fn; }, dispose() { close(); } };
    } },
  };
  const panel = settingsPanel(vscode, { extensionUri: 'root', extensionPath: require('node:path').resolve(__dirname,'..') }, () => ({ ready: true }));
  panel.open(); panel.open();
  assert.equal(panels, 1);
  assert.match(webview.html, /default-src 'none'/);
  assert.doesNotMatch(webview.html, /unsafe-inline|{{/);
  await receive({ type: 'ready' });
  assert.equal(posted[0].values.debounceMs, 600);
  await receive({ type: 'workbench.action.closeWindow' });
  await receive({ type: 'status' });
  assert.deepEqual(executed, ['codexInline.status']);
  await receive({ type: 'save', base, changes: { debounceMs: 950 } });
  assert.equal(user.debounceMs, 950);
  assert.equal(posted.find(m => m.saved).values.debounceMs, 950);
  user.debounceMs = 1200;
  panel.sync();
  assert.equal(posted.at(-1).values.debounceMs, 1200);
  panel.dispose();
});
