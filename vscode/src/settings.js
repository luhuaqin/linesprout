'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { resolveExecutable } = require('./executable');
const manifest = require('../package.json');
const properties = manifest.contributes.configuration.properties;
const schema = Object.fromEntries(Object.entries(properties).map(([key, value]) => [key.slice('codexInline.'.length), value]));
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function snapshot(config) {
  const values = {};
  const locked = [];
  for (const key of Object.keys(schema)) {
    values[key] = config.get(key);
    const entry = config.inspect(key);
    if (entry?.workspaceValue !== undefined || entry?.workspaceFolderValue !== undefined) locked.push(key);
  }
  return { values, locked };
}

function validate(key, value) {
  const rule = schema[key];
  if (rule.type === 'boolean' && typeof value === 'boolean') return value;
  if (rule.type === 'number' && Number.isInteger(value) && value >= rule.minimum && value <= rule.maximum) return value;
  if (rule.type === 'string' && typeof value === 'string' && !/[\r\n\0]/.test(value)) {
    const text = value.trim();
    if (key === 'executablePath' && text) resolveExecutable(text);
    return text;
  }
  if (key === 'excludedLanguages' && Array.isArray(value) && value.every(id => typeof id === 'string' && id.trim() && !/[\r\n\0,]/.test(id))) {
    return [...new Set(value.map(id => id.trim()))];
  }
  throw new Error('设置值无效，请检查 ' + key + ' 的格式和范围。');
}

// Validate the entire draft before writing. A stale panel must not overwrite a native edit.
async function updateSettings(config, target, { changes, base }, reset = false) {
  const { values, locked } = snapshot(config);
  if (!reset && (!changes || typeof changes !== 'object' || Array.isArray(changes))) throw new Error('设置格式错误。');
  const entries = [];
  for (const key of Object.keys(reset ? schema : changes)) {
    if (!Object.hasOwn(schema, key)) throw new Error('未知设置项。');
    if (reset && locked.includes(key)) continue;
    if (locked.includes(key) || !equal(base?.[key], values[key])) throw new Error('设置已在其他位置更改。请点击“放弃修改”后重试。');
    const next = reset ? undefined : validate(key, changes[key]);
    const before = config.inspect(key)?.globalValue;
    if (reset ? before !== undefined : !equal(next, values[key])) entries.push({ key, before, next });
  }
  const applied = [];
  try {
    for (const item of entries) {
      await config.update(item.key, item.next, target);
      applied.push(item);
    }
  } catch (error) {
    let partial = false;
    for (const item of applied.reverse()) {
      try { await config.update(item.key, item.before, target); } catch { partial = true; }
    }
    throw new Error(partial ? '部分写入失败，请打开原生设置核对。' : '未能保存，请检查 VS Code 用户设置文件。', { cause: error });
  }
}

function settingsPanel(vscode, context, account) {
  let panel;
  let saving = false;
  const config = () => vscode.workspace.getConfiguration('codexInline');
  const send = (message) => panel?.webview.postMessage(message);
  const sync = (saved = false) => {
    if (panel && !saving) send({ type: 'state', ...snapshot(config()), account: account(), schema, saved, version: manifest.version });
  };
  const actions = new Set(['signIn', 'signOut', 'status', 'restart', 'showOutput', 'privacy', 'consent', 'withdraw']);
  async function receive(message) {
    if (!message || typeof message.type !== 'string') return;
    if (message.type === 'ready') return sync();
    if (saving) return;
    const source = panel;
    try {
      if (actions.has(message.type)) {
        await vscode.commands.executeCommand('codexInline.' + message.type);
        sync();
      } else if (message.type === 'native') {
        await vscode.commands.executeCommand('workbench.action.openSettings', '@ext:huaqinlu.linesprout');
      } else if (message.type === 'browse') {
        const selection = await vscode.window.showOpenDialog({
          title: '选择可信的 Codex 原生程序', canSelectMany: false, canSelectFiles: true, canSelectFolders: false,
          ...(process.platform === 'win32' ? { filters: { 'Codex 程序': ['exe'] } } : {}),
        });
        if (selection?.length && panel === source) {
          if (selection[0].scheme !== 'file') throw new Error('请选择本机文件。');
          send({ type: 'edit', key: 'executablePath', value: validate('executablePath', selection[0].fsPath) });
        }
      } else if (message.type === 'languages') {
        const picked = validate('excludedLanguages', message.selected);
        const ids = [...new Set([...picked, ...await vscode.languages.getLanguages()])].sort();
        const chosen = await vscode.window.showQuickPick(ids.map(label => ({ label, picked: picked.includes(label) })),
          { title: '不显示 LineSprout 补全的语言', canPickMany: true, ignoreFocusOut: true });
        if (chosen && panel === source) send({ type: 'edit', key: 'excludedLanguages', value: chosen.map(item => item.label) });
      } else if (message.type === 'save' || message.type === 'reset') {
        saving = true;
        const reset = message.type === 'reset';
        try {
          if (reset && await vscode.window.showWarningMessage('恢复 LineSprout 用户设置？工作区覆盖项、账号和授权保持不变。',
            { modal: true }, '恢复默认') !== '恢复默认') return;
          if (panel !== source) return;
          await updateSettings(config(), vscode.ConfigurationTarget.Global, message, reset);
        } finally { saving = false; }
        sync(true);
        send({ type: 'notice', text: reset ? '已恢复默认设置' : '设置已保存' });
      }
    } catch (error) {
      sync();
      if (source === panel) send({ type: 'notice', error: true, text: error.message });
    } finally {
      if (source === panel) send({ type: 'done', action: message.type });
    }
  }
  function open() {
    if (panel) { panel.reveal(); return; }
    const root = vscode.Uri.joinPath(context.extensionUri, 'media');
    panel = vscode.window.createWebviewPanel('linesprout.settings', 'LineSprout 设置', vscode.ViewColumn.Active,
      { enableScripts: true, localResourceRoots: [root] });
    const view = panel.webview;
    const uri = file => view.asWebviewUri(vscode.Uri.joinPath(root, file)).toString();
    const nonce = randomBytes(18).toString('hex');
    panel.iconPath = vscode.Uri.joinPath(root, 'icon.png');
    panel.onDidDispose(() => { panel = undefined; });
    view.onDidReceiveMessage(receive);
    view.html = fs.readFileSync(path.join(context.extensionPath, 'media/settings.html'), 'utf8')
      .replaceAll('{{source}}', view.cspSource).replaceAll('{{nonce}}', nonce)
      .replace('{{style}}', uri('settings.css')).replace('{{script}}', uri('settings.js')).replace('{{icon}}', uri('icon.png'));
  }
  return { open, sync, dispose() { panel?.dispose(); } };
}

module.exports = { settingsPanel, updateSettings, snapshot };
