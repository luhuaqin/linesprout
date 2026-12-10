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
  await fs.mkdir(path.join(extension.extensionPath, '.local'), { recursive: true });
  await fs.writeFile(path.join(extension.extensionPath, '.local/host-results.json'), JSON.stringify(results, null, 2));
  console.log(results.join('\n'));
  await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
}

module.exports = { run };
