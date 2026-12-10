'use strict';

const vscode = require('vscode');
const { CodexService } = require('./service');
const { resolveExecutable } = require('./executable');
const { isSensitiveFile, buildContext, buildPrompt, parseCompletion, delay, RecentEdits, advanceCachedCompletion } = require('./completion');

function activate(context) {
  const output = vscode.window.createOutputChannel('LineSprout');
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 40);
  status.command = 'codexInline.menu';
  const config = () => vscode.workspace.getConfiguration('codexInline');
  let accountReady = false;
  let models = [];
  let active;
  let activeLocation;
  let previous = Promise.resolve();
  let nextAutomaticAt = 0;
  let manualPending = false;
  let cache;
  let loggingIn = false;
  let disposed = false;
  const recentEdits = new RecentEdits();
  const service = new CodexService({
    storage: context.globalStorageUri.fsPath,
    executable: () => resolveExecutable(config().get('executablePath'), vscode.extensions.getExtension('openai.chatgpt')?.extensionPath),
    log: (text) => output.appendLine(`${new Date().toISOString()} ${text}`),
  });
  function setStatus(text, tooltip) {
    if (disposed) return;
    status.text = `$(sparkle) LineSprout ${text}`;
    status.tooltip = tooltip || 'LineSprout 行内补全 · 点击查看操作';
    status.show();
  }
  function idle() { setStatus(!accountReady ? '待登录' : config().get('automatic') ? '自动' : '手动'); }
  function cancel() { active?.abort(); cache = undefined; }
  function report(error) {
    if (error.name === 'AbortError') return;
    output.appendLine(`${new Date().toISOString()} ${error.message}`);
    setStatus('需检查', error.message);
  }
  async function refreshAccount() {
    await service.requireAccount();
    models = await service.models();
    accountReady = true;
    nextAutomaticAt = 0;
    idle();
  }
  async function signIn() {
    if (loggingIn) return;
    loggingIn = true;
    cancel();
    try {
      await previous.catch(() => {});
      await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'LineSprout：请在浏览器登录 ChatGPT（使用账号额度）', cancellable: true }, async (_, token) => {
        const controller = new AbortController();
        const listener = token.onCancellationRequested(() => controller.abort());
        try { await service.login((url) => vscode.env.openExternal(vscode.Uri.parse(url)), controller.signal); }
        finally { listener.dispose(); }
      });
      await refreshAccount();
      vscode.window.showInformationMessage('LineSprout 已登录。打开代码文件，停顿后查看建议，或按 Ctrl+Alt+Space（Mac: Control+Option+Space）手动触发。');
    } finally { loggingIn = false; }
  }
  async function checkStatus() {
    await refreshAccount();
    const rpc = await service.start();
    const result = await rpc.request('account/rateLimits/read');
    const limits = result.rateLimits;
    const used = [limits?.primary, limits?.secondary].filter(Boolean).map((entry) => `${entry.windowDurationMins ?? '?'} 分钟窗口已用 ${Math.round(entry.usedPercent)}%`).join('；');
    const inlineEnabled = vscode.workspace.getConfiguration('editor', vscode.window.activeTextEditor?.document.uri).get('inlineSuggest.enabled');
    vscode.window.showInformationMessage(`Codex 账号连接正常。${used || '暂无额度窗口数据。'}${inlineEnabled === false ? ' 编辑器行内提示已关闭，请开启 editor.inlineSuggest.enabled。' : ''}`);
  }
  async function selectModel() {
    await refreshAccount();
    const selected = await vscode.window.showQuickPick(models.map((model) => ({ label: model.displayName, description: model.model, detail: model.isDefault ? '账号默认模型' : undefined, model: model.model })), { title: '选择 Codex 补全模型' });
    if (selected) await config().update('model', selected.model, vscode.ConfigurationTarget.Global);
  }
  async function toggle() {
    await config().update('automatic', !config().get('automatic'), vscode.ConfigurationTarget.Global);
    cancel();
    idle();
  }
  async function trigger() {
    const editor = vscode.window.activeTextEditor;
    output.appendLine(`${new Date().toISOString()} 收到手动补全命令。`);
    if (!editor) { vscode.window.showInformationMessage('请先打开一个代码文件，并将光标放在需要补全的位置。'); return; }
    if (!vscode.workspace.isTrusted) { vscode.window.showWarningMessage('当前工作区未受信任，未发送补全请求。'); return; }
    if (manualPending) { setStatus('$(sync~spin) 补全中', '正在等待本次手动补全，请稍候。'); return; }
    if (!accountReady) await refreshAccount();
    if (!vscode.workspace.getConfiguration('editor', editor.document.uri).get('inlineSuggest.enabled')) {
      vscode.window.showWarningMessage('请在设置中开启 Editor: Inline Suggest Enabled。');
      return;
    }
    if (isSensitiveFile(editor.document.fileName) || config().get('excludedLanguages').includes(editor.document.languageId)) {
      vscode.window.showInformationMessage('当前文件已排除补全（敏感文件或排除的语言）。');
      return;
    }
    // Generate first, then let the native provider synchronously serve the cached result.
    // IntelliSense or another provider can cancel native requests before a slow model responds.
    await vscode.commands.executeCommand('hideSuggestWidget');
    await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
    const position = editor.selection.active;
    const version = editor.document.version;
    cache = undefined;
    manualPending = true;
    const cancellation = new vscode.CancellationTokenSource();
    try {
      const items = await provider.provideInlineCompletionItems(editor.document, position, {}, cancellation.token, true);
      manualPending = false;
      if (items.length && editor.document.version === version && editor.selection.active.isEqual(position)) {
        await vscode.commands.executeCommand('editor.action.inlineSuggest.trigger');
        output.appendLine(`${new Date().toISOString()} 已请求编辑器展示建议：${items[0].insertText.length} 字符。`);
      }
    } finally { manualPending = false; cancellation.dispose(); }
  }
  async function signOut() {
    if (loggingIn) { vscode.window.showInformationMessage('请先完成或取消当前登录。'); return; }
    accountReady = false;
    cancel();
    await previous.catch(() => {});
    await service.logout();
    models = [];
    recentEdits.documents.clear();
    idle();
    vscode.window.showInformationMessage('LineSprout 已退出登录。');
  }
  const commands = {
    signIn, signOut, status: checkStatus, trigger, toggle, selectModel,
    restart: async () => { cancel(); await previous.catch(() => {}); service.dispose(); await refreshAccount(); },
    showOutput: () => output.show(),
    menu: async () => {
      const choices = [
        { label: '$(account) 登录 ChatGPT 账号', command: 'signIn' },
        { label: '$(pulse) 检查连接和账号额度', command: 'status' },
        { label: '$(sparkle) 立即补全', command: 'trigger' },
        { label: config().get('automatic') ? '$(debug-pause) 关闭自动补全' : '$(play) 开启自动补全', command: 'toggle' },
        { label: '$(list-selection) 选择补全模型', command: 'selectModel' },
        { label: '$(refresh) 重启补全服务', command: 'restart' },
        { label: '$(sign-out) 退出登录', command: 'signOut' },
        { label: '$(output) 查看日志', command: 'showOutput' },
      ];
      const selected = await vscode.window.showQuickPick(choices, { title: 'LineSprout' });
      if (selected) await vscode.commands.executeCommand(`codexInline.${selected.command}`);
    },
  };
  for (const [name, command] of Object.entries(commands)) {
    context.subscriptions.push(vscode.commands.registerCommand(`codexInline.${name}`, async () => {
      try { await command(); } catch (error) { report(error); if (error.name !== 'AbortError') vscode.window.showErrorMessage(error.message); }
    }));
  }

  const provider = {
    async provideInlineCompletionItems(document, position, inlineContext, token, explicit = false) {
      if (!vscode.workspace.isTrusted || !accountReady || loggingIn || token.isCancellationRequested) return [];
      const settings = config();
      if (isSensitiveFile(document.fileName) || settings.get('excludedLanguages').includes(document.languageId)) return [];
      const uri = document.uri.toString();
      const version = document.version;
      const offset = document.offsetAt(position);
      const key = `${uri}:${version}:${offset}`;
      const item = (text) => text ? [new vscode.InlineCompletionItem(text, new vscode.Range(position, position))] : [];
      if (cache?.key === key) return item(cache.text);
      if (!explicit && (manualPending || inlineContext.selectedCompletionInfo)) return [];
      if (!explicit && !settings.get('automatic')) return [];
      const controller = new AbortController();
      active?.abort();
      active = controller;
      activeLocation = { uri, position };
      const listener = token.onCancellationRequested(() => controller.abort());
      const prior = previous;
      const run = async () => {
        try {
          await prior.catch(() => {});
          if (controller.signal.aborted) return [];
          if (!explicit) {
            await delay(Math.max(settings.get('debounceMs'), nextAutomaticAt - Date.now()), controller.signal);
          }
          if (document.isClosed || document.version !== version || controller.signal.aborted) return [];
          const source = buildContext(document.getText(), offset, settings.get('maxContextChars'), recentEdits.get(uri));
          if (!source.prefix.trim()) {
            if (explicit) vscode.window.showInformationMessage('光标前还没有代码或说明。请先写函数名或描述性注释，再请求补全。');
            return [];
          }
          const selectedModel = settings.get('model');
          const model = models.find((entry) => entry.model === selectedModel) || (!selectedModel && (models.find((entry) => entry.isDefault) || models[0]));
          if (!model) throw new Error('所选模型不可用，请运行“LineSprout: 选择补全模型”。');
          const supported = model.supportedReasoningEfforts.map((entry) => entry.reasoningEffort);
          const effort = ['minimal', 'low', 'none', 'medium'].find((entry) => supported.includes(entry)) || model.defaultReasoningEffort;
          nextAutomaticAt = Date.now() + settings.get('minIntervalMs');
          setStatus('$(sync~spin) 补全中');
          const started = Date.now();
          const maxLines = explicit ? settings.get('maxCompletionLines') : Math.min(3, settings.get('maxCompletionLines'));
          const raw = await service.complete({
            prompt: buildPrompt({ ...source, language: document.languageId, filename: document.fileName, maxLines }),
            model: model.model, effort, timeoutMs: settings.get('timeoutMs'), signal: controller.signal,
          });
          if (controller.signal.aborted || document.isClosed || document.version !== version) return [];
          const editor = vscode.window.activeTextEditor;
          if (editor?.document.uri.toString() !== uri || !editor.selection.active.isEqual(position)) return [];
          const text = parseCompletion(raw, source.suffix, maxLines).replace(/\n/g, document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n');
          cache = { key, text, uri, offset };
          output.appendLine(`补全 ${Date.now() - started}ms；${text.length} 字符；模型 ${model.model}`);
          setStatus(text ? '建议就绪' : '暂无建议', text ? 'Tab 接受 · Esc 关闭' : '可添加函数名或注释后重试');
          if (explicit && !text) vscode.window.showInformationMessage('模型没有返回可插入的建议，请补充函数名或说明后重试。');
          return item(text);
        } catch (error) {
          if (controller.signal.aborted) {
            if (explicit) output.appendLine(`${new Date().toISOString()} 手动补全已取消（文档、光标或服务状态发生变化）。`);
            return [];
          }
          nextAutomaticAt = Date.now() + 30000;
          if (error.code === 'LOGIN_REQUIRED') accountReady = false;
          report(error);
          if (explicit && error.name !== 'AbortError') vscode.window.showWarningMessage(error.message);
          return [];
        } finally {
          listener.dispose();
          if (active === controller) { active = undefined; activeLocation = undefined; if (controller.signal.aborted) idle(); }
        }
      };
      previous = run();
      return previous;
    },
  };
  context.subscriptions.push(
    output, status,
    vscode.languages.registerInlineCompletionItemProvider([{ scheme: 'file' }, { scheme: 'untitled' }], provider),
    vscode.workspace.onDidChangeTextDocument((event) => {
      const uri = event.document.uri.toString();
      if (activeLocation?.uri === uri) active?.abort();
      if (cache?.uri === uri) cache = advanceCachedCompletion(cache, uri, event.document.version, event.contentChanges || []);
      if (!isSensitiveFile(event.document.fileName) && event.contentChanges?.length) recentEdits.record(uri, event.contentChanges);
    }),
    vscode.window.onDidChangeActiveTextEditor(() => cancel()),
    vscode.window.onDidChangeTextEditorSelection((event) => {
      if (activeLocation && event.textEditor.document.uri.toString() === activeLocation.uri
        && !event.selections[0]?.active.isEqual(activeLocation.position)) active?.abort();
    }),
    vscode.workspace.onDidChangeConfiguration((event) => { if (event.affectsConfiguration('codexInline')) { cancel(); idle(); } }),
    { dispose: () => { disposed = true; cancel(); service.dispose(); } },
  );
  idle();
  // Read auth state on activation, but never prompt for login or send source code before sign-in.
  refreshAccount().catch((error) => {
    if (error.code !== 'LOGIN_REQUIRED') report(error);
    else idle();
  });
  return { provider, service };
}

module.exports = { activate };
