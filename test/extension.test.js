'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { EventEmitter } = require('node:events');

function harness() {
  const commands = new Map();
  const executed = [];
  const events = new EventEmitter();
  const settings = {
    automatic: true, debounceMs: 1, minIntervalMs: 1, maxContextChars: 6000,
    excludedLanguages: ['plaintext'], maxCompletionLines: 8, timeoutMs: 1000, model: '',
  };
  const disposable = { dispose() {} };
  const listen = (event) => (fn) => { events.on(event, fn); return disposable; };
  const position = { line: 0, character: 21, isEqual(other) { return other === this; } };
  const document = {
    fileName: '/example/test.ts', uri: { toString: () => 'file:///example/test.ts' }, languageId: 'typescript',
    version: 1, isClosed: false, eol: 1, offsetAt: () => 21, getText: () => 'function sum(a, b) {\n  ',
  };
  const editor = { document, selection: { active: position } };
  let calls = 0;
  let logouts = 0;
  let nativeProvider;
  let generate = async () => '{"completion":"return a + b;"}';
  class Service {
    async requireAccount() { return { type: 'chatgpt' }; }
    async models() { return [{ model: 'test', isDefault: true, supportedReasoningEfforts: [{ reasoningEffort: 'low' }] }]; }
    async complete(options) { calls++; return generate(options); }
    async logout() { logouts++; }
    dispose() {}
  }
  const vscode = {
    StatusBarAlignment: { Right: 1 }, EndOfLine: { CRLF: 2 }, ConfigurationTarget: { Global: 1 },
    workspace: {
      isTrusted: true,
      getConfiguration: (section) => ({ get: (key) => section === 'editor' && key === 'inlineSuggest.enabled' ? true : settings[key], update: async (key, value) => { settings[key] = value; } }),
      onDidChangeTextDocument: listen('edit'), onDidChangeConfiguration: listen('config'),
    },
    window: {
      activeTextEditor: editor,
      createOutputChannel: () => ({ ...disposable, appendLine() {}, show() {} }),
      createStatusBarItem: () => ({ ...disposable, show() {} }),
      onDidChangeActiveTextEditor: listen('editor'), onDidChangeTextEditorSelection: listen('selection'),
      showWarningMessage() {}, showErrorMessage() {}, showInformationMessage() {},
    },
    extensions: { getExtension: () => undefined },
    commands: {
      registerCommand: (name, fn) => { commands.set(name, fn); return disposable; },
      executeCommand: async (name) => {
        executed.push(name);
        if (name === 'editor.action.inlineSuggest.trigger') return nativeProvider(document, position, {}, token);
      },
    },
    languages: { registerInlineCompletionItemProvider: () => disposable },
    InlineCompletionItem: class { constructor(text, range) { this.insertText = text; this.range = range; } },
    Range: class { constructor(start, end) { this.start = start; this.end = end; } },
    CancellationTokenSource: class { token = { isCancellationRequested: false, onCancellationRequested: () => disposable }; dispose() {} },
  };
  const module = { exports: {} };
  const filename = path.join(__dirname, '../src/extension.js');
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    module, AbortController, Date,
    require(name) {
      if (name === 'vscode') return vscode;
      if (name === './service') return { CodexService: Service };
      return require(path.join(__dirname, '../src', name));
    },
  }, { filename });
  const context = { globalStorageUri: { fsPath: '/isolated' }, subscriptions: [] };
  const { provider } = module.exports.activate(context);
  nativeProvider = (...args) => provider.provideInlineCompletionItems(...args);
  const token = { isCancellationRequested: false, onCancellationRequested: () => disposable };
  return {
    settings, events, document, vscode, context, commands, executed, position,
    ready: () => new Promise((resolve) => setImmediate(resolve)),
    request: () => provider.provideInlineCompletionItems(document, position, {}, token),
    generate: (fn) => { generate = fn; }, calls: () => calls, logouts: () => logouts,
  };
}

test('logout clears cached suggestions and prevents further automatic generation', async () => {
  const h = harness(); await h.ready();
  assert.equal((await h.request())[0].insertText, 'return a + b;');
  await h.commands.get('codexInline.signOut')();
  assert.equal(h.logouts(), 1);
  assert.equal((await h.request()).length, 0);
  assert.equal(h.calls(), 1);
});

test('provider returns native inline items, caches repeated requests and honors manual mode', async () => {
  const h = harness(); await h.ready();
  assert.equal((await h.request())[0].insertText, 'return a + b;');
  await h.request(); assert.equal(h.calls(), 1);
  h.events.emit('edit', { document: h.document }); h.settings.automatic = false;
  assert.equal((await h.request()).length, 0);
  assert.equal(h.calls(), 1);
});

test('editing while a request runs cancels it and discards stale results', async () => {
  const h = harness(); await h.ready();
  let release; let signal;
  h.generate((options) => { signal = options.signal; return new Promise((resolve) => { release = resolve; }); });
  const pending = h.request();
  while (!release) await new Promise((resolve) => setTimeout(resolve, 2));
  h.document.version++;
  h.events.emit('edit', { document: h.document });
  assert.equal(signal.aborted, true);
  release('{"completion":"stale code"}');
  assert.equal((await pending).length, 0);
});

test('newer request supersedes a pending debounce; only one request reaches backend', async () => {
  const h = harness(); await h.ready(); h.settings.debounceMs = 20;
  const first = h.request(); const second = h.request();
  assert.equal((await first).length, 0);
  assert.equal((await second).length, 1);
  assert.equal(h.calls(), 1);
});

test('untrusted workspaces and secret files never reach the backend', async () => {
  const h = harness(); await h.ready();
  h.document.fileName = '/project/.env.local';
  assert.equal((await h.request()).length, 0);
  h.document.fileName = '/project/index.ts'; h.vscode.workspace.isTrusted = false;
  assert.equal((await h.request()).length, 0);
  assert.equal(h.calls(), 0);
});

test('manual command hides IntelliSense and generates before requesting native display', async () => {
  const h = harness(); await h.ready(); h.settings.automatic = false;
  let release;
  h.generate(() => new Promise((resolve) => { release = resolve; }));
  const manual = h.commands.get('codexInline.trigger')();
  while (!release) await new Promise((resolve) => setTimeout(resolve, 2));
  assert.ok(h.executed.includes('hideSuggestWidget'));
  assert.ok(!h.executed.includes('editor.action.inlineSuggest.trigger'));
  assert.equal((await h.request()).length, 0);
  release('{"completion":"return a + b;"}');
  await manual;
  assert.ok(h.executed.includes('editor.action.inlineSuggest.trigger'));
  assert.equal((await h.request())[0].insertText, 'return a + b;');
  assert.equal(h.calls(), 1);
});

test('unrelated document edits and unchanged selections do not cancel generation', async () => {
  const h = harness(); await h.ready();
  let release; let signal;
  h.generate((options) => { signal = options.signal; return new Promise((resolve) => { release = resolve; }); });
  const pending = h.request();
  while (!release) await new Promise((resolve) => setTimeout(resolve, 2));
  h.events.emit('edit', { document: { fileName: '/other.ts', uri: { toString: () => 'file:///other.ts' } } });
  h.events.emit('selection', { textEditor: h.vscode.window.activeTextEditor, selections: [{ active: h.position }] });
  assert.equal(signal.aborted, false);
  release('{"completion":"return a + b;"}');
  assert.equal((await pending).length, 1);
});
