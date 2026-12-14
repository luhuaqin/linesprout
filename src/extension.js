'use strict';

const vscode = require('vscode');
const { settingsPanel } = require('./settings');
const { CodexService } = require('./service');
const { resolveExecutable } = require('./executable');
const { isSensitiveFile, buildContext, buildPrompt, parseCompletion, delay, RecentEdits, advanceCachedCompletion } = require('./completion');

function activate(context) {
  const output = vscode.window.createOutputChannel('LineSprout');
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 40);
  status.command = 'codexInline.settings';
  const policy = 'privacy.v1';
  let withdrawn = false;
  const allowed = () => !disposed && !withdrawn && vscode.workspace.isTrusted && context.globalState.get(policy) === true;
  let session = 0;
  let quota = '';
  let loginController;
  let permissionPrompt;
  const config = () => vscode.workspace.getConfiguration('codexInline');
  let accountReady = false;
  let hasSession = false;
  let models = [];
  let active;
  let activeLocation;
  let previous = Promise.resolve();
  let nextAutomaticAt = 0;
  let manualPending = false;
  let cache;
  let loggingIn = false;
  let confirming = false;
  let refreshing;
  let checking;
  let disposed = false;
  const recentEdits = new RecentEdits();
  const service = new CodexService({
    storage: context.globalStorageUri.fsPath,
    executable: () => resolveExecutable(config().get('executablePath'), vscode.extensions.getExtension('openai.chatgpt')?.extensionPath),
    log: (text) => output.appendLine(`${new Date().toISOString()} ${text}`),
  });
  const panel = settingsPanel(vscode, context, () => ({
    consent: allowed(), ready: accountReady && allowed(), loggingIn, confirming, hasSession,
    quota: allowed() ? quota : '',
    models: allowed() ? models.map(entry => ({ id: entry.model, label: entry.displayName || entry.model, default: entry.isDefault })) : [],
  }));
  function setStatus(text, tooltip) {
    if (disposed) return;
    status.text = `$(sparkle) LineSprout ${text}`;
    status.tooltip = tooltip || 'LineSprout 行内补全 · 点击打开设置';
    status.show();
  }
  function idle() {
    setStatus(!allowed() ? '待授权' : !accountReady ? '待登录' : config().get('automatic') ? '自动' : '手动');
    panel.sync();
  }
  function cancel() { active?.abort(); cache = undefined; }
  function report(error) {
    if (error.name === 'AbortError') return;
    if (error.code === 'LOGIN_REQUIRED') { accountReady = false; hasSession = false; models = []; quota = ''; }
    panel.sync();
    output.appendLine(`${new Date().toISOString()} ${error.message}`);
    setStatus('需检查', error.message);
  }
  function invalidate() {
    session++;
    loginController?.abort();
    cancel();
    recentEdits.documents.clear();
    accountReady = false;
    quota = '';
    models = [];
    service.dispose();
    idle();
  }
  async function privacy() {
    const uri = vscode.Uri.joinPath(context.extensionUri, 'PRIVACY.md');
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri), { preview: false });
  }
  async function ask() {
    if (allowed()) return true;
    if (!vscode.workspace.isTrusted) return false;
    if (permissionPrompt) return permissionPrompt;
    permissionPrompt = vscode.window.showWarningMessage('允许 LineSprout 将代码片段发送至 OpenAI 吗？', {
      modal: true, detail: '本机 Codex 会发送文件名、语言、光标附近代码、文件头和近期编辑，可能包含敏感信息。授权覆盖当前 VS Code 配置下的受信任项目。默认自动请求，消耗个人 ChatGPT 账号额度。凭据存于本机文件。请确认有权分享代码，可在 LineSprout 设置中撤回。',
    }, '同意并启用', '查看隐私说明').then(async choice => {
      if (choice === '查看隐私说明') await privacy();
      if (choice !== '同意并启用' || disposed) return false;
      await context.globalState.update(policy, true);
      withdrawn = false;
      idle();
      return allowed();
    });
    try { return await permissionPrompt; } finally { permissionPrompt = undefined; }
  }
  async function withdraw() {
    if (!allowed()) return;
    withdrawn = true;
    invalidate();
    await context.globalState.update(policy, undefined);
    vscode.window.showInformationMessage('已撤回授权，停止补全并清空近期编辑。账号仍保留，可单独退出登录。');
  }
  function checkSession(id) {
    if (id !== session || !allowed()) throw Object.assign(new Error('操作已取消。'), { name: 'AbortError' });
  }
  async function loadAccount(id, verified) {
    try {
      const account = verified || await service.requireAccount();
      checkSession(id);
      const available = await service.models(account);
      checkSession(id);
      models = available;
      accountReady = true;
      hasSession = true;
      nextAutomaticAt = 0;
      idle();
    } catch (error) {
      // An earlier startup check may fail when sign-in replaces its process.
      checkSession(id);
      throw error;
    }
  }
  function refreshAccount(verified) {
    const id = session;
    checkSession(id);
    if (refreshing?.id === id) return refreshing.task;
    const task = loadAccount(id, verified).finally(() => {
      if (refreshing?.task === task) refreshing = undefined;
    });
    refreshing = { id, task };
    return task;
  }
  async function signIn() {
    if (loggingIn) return;
    loggingIn = true;
    // Discard reads started before this browser login and keep the isolated profile on disk.
    invalidate();
    const id = session;
    try {
      await previous.catch(() => {});
      checkSession(id);
      const result = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'LineSprout 登录', cancellable: true }, async (progress, token) => {
        checkSession(id);
        const controller = new AbortController();
        loginController = controller;
        const listener = token.onCancellationRequested(() => controller.abort());
        try {
          return await service.login(url => {
            checkSession(id);
            progress.report({ message: '请在浏览器登录 ChatGPT' });
            return vscode.env.openExternal(vscode.Uri.parse(url));
          }, controller.signal, () => {
            checkSession(id);
            confirming = true;
            progress.report({ message: '正在确认本机账号，请稍候…' });
            panel.sync();
          });
        } finally { listener.dispose(); }
      });
      checkSession(id);
      if (loginController.signal.aborted) return;
      if (result.warning) {
        hasSession = true;
        const choice = await vscode.window.showWarningMessage(`${result.warning}。检测到已有 ChatGPT 登录，可能是之前的账号。是否使用该账号进行补全？`,
          { modal: true }, '使用已有账号');
        checkSession(id);
        if (choice !== '使用已有账号') return;
      }
      await refreshAccount(result.account);
      checkSession(id);
      vscode.window.showInformationMessage(result.warning ? 'LineSprout 已连接本机已有的 ChatGPT 账号。' :
        'LineSprout 已登录。打开代码文件，停顿后查看建议，或按 Ctrl+Alt+Space（Mac: Control+Option+Space）手动触发。');
    } catch (error) {
      checkSession(id);
      throw error;
    } finally {
      loggingIn = false;
      confirming = false;
      loginController = undefined;
      panel.sync();
    }
  }
  function checkStatus() {
    const id = session;
    if (checking?.id === id) return checking.task;
    const task = readStatus(id).catch(error => {
      checkSession(id);
      throw error;
    }).finally(() => {
      if (checking?.task === task) checking = undefined;
    });
    checking = { id, task };
    return task;
  }
  async function readStatus(id) {
    await refreshAccount();
    checkSession(id);
    const rpc = await service.start();
    checkSession(id);
    const result = await rpc.request('account/rateLimits/read');
    checkSession(id);
    const limits = result.rateLimits;
    const used = [limits?.primary, limits?.secondary].filter(Boolean).map((entry) => `${entry.windowDurationMins ?? '?'} 分钟窗口已用 ${Math.round(entry.usedPercent)}%`).join('；');
    quota = used || '暂无额度窗口数据';
    panel.sync();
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
    session++;
    accountReady = false;
    quota = '';
    cancel();
    await previous.catch(() => {});
    await service.logout();
    hasSession = false;
    models = [];
    recentEdits.documents.clear();
    idle();
    vscode.window.showInformationMessage('LineSprout 已退出登录。');
  }
  const commands = {
    settings: panel.open, privacy, withdraw, consent: reconnect,
    signIn, signOut, status: checkStatus, trigger, toggle, selectModel,
    restart: async () => { invalidate(); await previous.catch(() => {}); await refreshAccount(); },
    showOutput: () => output.show(),
    menu: async () => {
      const choices = [
        { label: '$(settings-gear) 打开设置', command: 'settings' },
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
      try {
        if (['signIn', 'status', 'trigger', 'selectModel', 'restart', 'consent'].includes(name) && !await ask()) return;
        if (loggingIn && ['status', 'trigger', 'selectModel', 'consent', 'restart'].includes(name)) {
          vscode.window.showInformationMessage('正在登录，请等待完成或取消当前登录。');
          return;
        }
        await command();
      } catch (error) {
        report(error);
        if (error.name !== 'AbortError') vscode.window.showErrorMessage(error.message);
      }
    }));
  }

  const provider = {
    async provideInlineCompletionItems(document, position, inlineContext, token, explicit = false) {
      if (!allowed() || !accountReady || loggingIn || token.isCancellationRequested) return [];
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
          if (!allowed() || document.isClosed || document.version !== version || controller.signal.aborted) return [];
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
          if (!allowed() || controller.signal.aborted || document.isClosed || document.version !== version) return [];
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
    output, status, panel,
    vscode.languages.registerInlineCompletionItemProvider([{ scheme: 'file' }, { scheme: 'untitled' }], provider),
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (!allowed() || !accountReady || loggingIn) return;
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
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration('codexInline')) return;
      if (event.affectsConfiguration('codexInline.executablePath')) {
        invalidate();
        if (allowed()) reconnect();
      } else { cancel(); idle(); }
    }),
    { dispose: () => { disposed = true; session++; loginController?.abort(); cancel(); service.dispose(); } },
  );
  idle();
  async function reconnect() {
    try { await refreshAccount(); }
    catch (error) {
      if (error.name === 'AbortError') return;
      if (error.code !== 'LOGIN_REQUIRED') report(error);
      else idle();
    }
  }
  if (allowed()) reconnect();
  else if (!context.globalState.get('privacy.introduced')) {
    context.globalState.update('privacy.introduced', true);
    vscode.window.showInformationMessage('LineSprout 已暂停补全。首次使用或升级后，请先查看隐私说明并授权。已有登录可继续使用。', '打开设置')
      .then(choice => { if (choice === '打开设置' && !disposed) panel.open(); });
  }
  return { provider, service };
}

module.exports = { activate };
