'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const vscode = require('vscode');

async function run() {
  const results = [];
  const manifest = require('../../package.json');
  const extension = vscode.extensions.getExtension(`${manifest.publisher}.${manifest.name}`);
  const api = await extension.activate();
  api.service.requireAccount = async () => ({ type: 'chatgpt' });
  api.service.models = async () => [{ model: 'integration-fixture', isDefault: true, supportedReasoningEfforts: [{ reasoningEffort: 'low' }] }];
  api.service.start = async () => ({ request: async () => ({ rateLimits: {} }) });
  let requests = 0;
  api.service.complete = async ({ signal }) => {
    requests++;
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(signal.aborted, false);
    return '{"completion":"return a + b;"}';
  };
  await vscode.commands.executeCommand('codexInline.status');
  let verified = false;
  const account = { type: 'chatgpt' };
  const models = api.service.models;
  api.service.models = async current => {
    verified = current === account;
    return models();
  };
  api.service.login = async (_, signal, confirm) => {
    confirm();
    assert.equal(signal.aborted, false);
    return { account, warning: '' };
  };
  await vscode.commands.executeCommand('codexInline.signIn');
  assert.equal(verified, true, 'Login must reuse the confirmed account to load the model list');
  results.push('PASS: VS Code sign-in command and progress with a simulated ChatGPT account');
  await vscode.commands.executeCommand('codexInline.settings');
  const read = () => vscode.workspace.getConfiguration('codexInline').get('debounceMs');
  await vscode.workspace.getConfiguration('codexInline').update('debounceMs', 777, vscode.ConfigurationTarget.Global);
  const end = Date.now() + 12000;
  while (read() !== 888 && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(read(), 888, 'Webview must load and save a native setting');
  results.push('PASS: VS Code settings webview reads and writes native settings');
  await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
  await vscode.workspace.getConfiguration('codexInline').update('automatic', false, vscode.ConfigurationTarget.Global);
  await vscode.workspace.getConfiguration('editor').update('inlineSuggest.enabled', true, vscode.ConfigurationTarget.Global);
  const doc = await vscode.workspace.openTextDocument({ language: 'typescript', content: 'function sum(a: number, b: number) {\n  \n}\n' });
  const editor = await vscode.window.showTextDocument(doc);
  editor.selection = new vscode.Selection(1, 2, 1, 2);
  await new Promise((resolve) => setTimeout(resolve, 250));
  await vscode.commands.executeCommand('editor.action.triggerSuggest');
  await vscode.commands.executeCommand('codexInline.trigger');
  const deadline = Date.now() + 5000;
  while (!doc.getText().includes('return a + b;') && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    await vscode.commands.executeCommand('editor.action.inlineSuggest.commit');
  }
  assert.ok(doc.getText().includes('  return a + b;'), 'Native inline suggestion must be accept-able in the real editor');
  assert.equal(requests, 1, 'Manual display must use cache instead of a second model request');
  results.push('PASS: real VS Code host, IntelliSense open, manual generation, native inline commit, single request');
  await fs.writeFile(path.resolve(__dirname, '../../.local/host-results.json'), JSON.stringify(results, null, 2));
  console.log(results.join('\n'));
  await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
}

module.exports = { run };
