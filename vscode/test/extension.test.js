'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { EventEmitter } = require('node:events');

function harness(granted = true) {
  const state = new Map([['privacy.v1', granted]]);
  let accountReads = 0;
  const bar = { dispose() {}, show() {} };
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
    async requireAccount() { accountReads++; return { type: 'chatgpt' }; }
    async models() { return [{ model: 'test', isDefault: true, supportedReasoningEfforts: [{ reasoningEffort: 'low' }] }]; }
    async complete(options) { calls++; return generate(options); }
    async start() { return { request: async () => ({ rateLimits: { primary: { windowDurationMins: 300, usedPercent: 12.3 } } }) }; }
    async logout() { logouts++; }
    dispose() {}
  }
  const vscode = {
    ProgressLocation: { Notification: 1 },
    StatusBarAlignment: { Right: 1 }, EndOfLine: { CRLF: 2 }, ConfigurationTarget: { Global: 1 },
    workspace: {
      isTrusted: true,
      getConfiguration: (section) => ({ get: (key) => section === 'editor' && key === 'inlineSuggest.enabled' ? true : settings[key], update: async (key, value) => { settings[key] = value; } }),
      onDidChangeTextDocument: listen('edit'), onDidChangeConfiguration: listen('config'),
    },
    window: {
      activeTextEditor: editor,
      withProgress: (_, fn) => fn({ report() {} }, { onCancellationRequested: () => disposable }),
      createOutputChannel: () => ({ ...disposable, appendLine() {}, show() {} }),
      createStatusBarItem: () => bar,
      onDidChangeActiveTextEditor: listen('editor'), onDidChangeTextEditorSelection: listen('selection'),
      async showWarningMessage() {}, showErrorMessage() {}, async showInformationMessage() {},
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
  const context = { globalState: { get: key => state.get(key), update: async (key, value) => state.set(key, value) }, globalStorageUri: { fsPath: '/isolated' }, subscriptions: [] };
  const { provider, service } = module.exports.activate(context);
  nativeProvider = (...args) => provider.provideInlineCompletionItems(...args);
  const token = { isCancellationRequested: false, onCancellationRequested: () => disposable };
  return {
    service, settings, events, document, vscode, context, commands, executed, position, state, bar, accountReads: () => accountReads,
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

test('new and upgraded profiles stay idle until explicit consent, including manual triggers', async () => {
  const h = harness(false); await h.ready();
  assert.equal(h.bar.command, 'codexInline.settings');
  assert.equal((await h.request()).length, 0);
  await h.commands.get('codexInline.trigger')();
  assert.equal(h.accountReads(), 0);
  assert.equal(h.calls(), 0);
  h.vscode.window.showWarningMessage = async () => '同意并启用';
  await h.commands.get('codexInline.consent')();
  assert.equal(h.state.get('privacy.v1'), true);
  assert.equal((await h.request())[0].insertText, 'return a + b;');
  await h.commands.get('codexInline.withdraw')();
  assert.equal((await h.request()).length, 0);
  assert.equal(h.logouts(), 0);
  assert.equal(h.state.get('privacy.v1'), undefined);
  await h.commands.get('codexInline.signOut')();
  assert.equal(h.logouts(), 1);
});

test('withdrawal cancels in-flight generation and prevents stale suggestions after reauthorization', async () => {
  const h = harness(); await h.ready();
  let signal, finish;
  h.generate(options => { signal = options.signal; return new Promise(resolve => { finish = resolve; }); });
  const pending = h.request();
  while (!finish) await new Promise(resolve => setTimeout(resolve, 2));
  await h.commands.get('codexInline.withdraw')();
  assert.equal(signal.aborted, true);
  finish('{"completion":"old"}');
  assert.equal((await pending).length, 0);
  h.vscode.window.showWarningMessage = async () => '同意并启用';
  await h.commands.get('codexInline.consent')();
  h.generate(async () => '{"completion":"new"}');
  assert.equal((await h.request())[0].insertText, 'new');
  assert.equal(h.calls(), 2);
});

test('a configured model, line budget, timeout and language exclusions apply to the next completion', async () => {
  const h = harness(); await h.ready();
  let request;
  h.generate(async opts => { request = opts; return '{"completion":"x\\ny\\nz"}'; });
  Object.assign(h.settings, { model: 'test', timeoutMs: 12345, maxCompletionLines: 2 });
  h.events.emit('config', { affectsConfiguration: key => key === 'codexInline' });
  assert.equal((await h.request())[0].insertText, 'x\ny');
  assert.equal(request.model, 'test');
  assert.equal(request.timeoutMs, 12345);
  h.settings.excludedLanguages.push('typescript');
  h.events.emit('config', { affectsConfiguration: key => key === 'codexInline' });
  assert.equal((await h.request()).length, 0);
  assert.equal(h.calls(), 1);
});

test('repeated status clicks share one account, model and quota request', async () => {
  const h = harness();
  await h.ready();
  const before = h.accountReads();
  let quotas = 0, lists = 0;
  h.service.models = async account => { assert.equal(account.type, 'chatgpt'); lists++; return []; };
  h.service.start = async () => ({ request: async () => { quotas++; return { rateLimits: {} }; } });
  const status = h.commands.get('codexInline.status');
  await Promise.all([status(), status(), status()]);
  assert.equal(h.accountReads() - before, 1);
  assert.equal(quotas, 1);
  assert.equal(lists, 1);
});

test('new login discards an earlier stalled check and keeps native completion working', async () => {
  const h = harness();
  await h.ready();
  let fail;
  h.service.requireAccount = () => new Promise((_, reject) => { fail = reject; });
  const stale = h.commands.get('codexInline.status')();
  await h.ready();
  let attempts = 0;
  const errors = [];
  h.vscode.window.showErrorMessage = message => errors.push(message);
  h.service.login = async (_, signal, confirm) => {
    attempts++;
    assert.equal(signal.aborted, false);
    confirm();
    return { account: { type: 'chatgpt' } };
  };
  const signIn = h.commands.get('codexInline.signIn');
  await Promise.all([signIn(), signIn()]);
  fail(Object.assign(new Error('stale read'), { code: 'LOGIN_REQUIRED' }));
  await stale;
  assert.deepEqual(errors, []);
  assert.equal(attempts, 1);
  assert.equal((await h.request())[0].insertText, 'return a + b;');
});

test('ambiguous login recovery needs confirmation before enabling suggestions', async () => {
  const h = harness();
  await h.ready();
  h.service.login = async () => ({ account: { type: 'chatgpt' }, warning: '认证超时' });
  const signIn = h.commands.get('codexInline.signIn');
  await signIn();
  assert.equal((await h.request()).length, 0);
  h.vscode.window.showWarningMessage = async () => '使用已有账号';
  await signIn();
  assert.equal((await h.request()).length, 1);
});

test('withdrawing consent while verifying login cannot restore the account on late success', async () => {
  const h = harness();
  await h.ready();
  let finish, signal;
  h.service.login = async (_, current, confirm) => {
    signal = current;
    confirm();
    return new Promise(resolve => { finish = resolve; });
  };
  const login = h.commands.get('codexInline.signIn')();
  await h.ready();
  await h.commands.get('codexInline.withdraw')();
  assert.equal(signal.aborted, true);
  finish({ account: { type: 'chatgpt' } });
  await login;
  assert.equal((await h.request()).length, 0);
  assert.match(h.bar.text, /待授权/);
});
