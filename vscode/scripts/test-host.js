'use strict';
const path = require('node:path');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const fs = require('node:fs');
fs.mkdirSync(path.join(root, '.local'), { recursive: true });
const sandbox = fs.mkdtempSync(path.join(root, '.local/host-'));
const extension = path.join(sandbox, 'extension');
fs.mkdirSync(extension);
for (const item of ['src', 'media', 'package.json', 'PRIVACY.md']) {
  fs.cpSync(path.join(root, item), path.join(extension, item), { recursive: true });
}
// Seed only the disposable profile. Never open a real Codex process in an editor test.
fs.appendFileSync(path.join(extension, 'src/extension.js'), `
module.exports.activate = async context => {
  await context.globalState.update('privacy.v1', true);
  CodexService.prototype.start = async () => { throw new Error('Unexpected native process in host test'); };
  CodexService.prototype.requireAccount = async () => ({ type: 'chatgpt' });
  CodexService.prototype.models = async () => [];
  return activate(context);
};`);
// Test the actual webview resource policy, rendering and both directions of settings sync.
fs.appendFileSync(path.join(extension, 'media/settings.js'), `
window.addEventListener('message', ({ data }) => {
  if (data.type !== 'state') return;
  const field = document.getElementById('debounceMs');
  if (field.value !== '777') return;
  field.value = '888';
  field.dispatchEvent(new Event('input', { bubbles: true }));
  document.getElementById('save').click();
});`);
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const executable = process.argv[2];
if (!executable) throw new Error('Usage: node scripts/test-host.js <Code.exe>');
const child = spawn(executable, [
  `--extensionDevelopmentPath=${extension}`, `--extensionTestsPath=${path.join(root, 'test/host')}`,
  `--user-data-dir=${path.join(sandbox, 'profile')}`,
  `--extensions-dir=${path.join(sandbox, 'extensions')}`,
  '--disable-extensions', '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', '--new-window',
], { env, windowsHide: true, stdio: 'inherit' });
const timer = setTimeout(() => { console.error('VS Code host test timed out'); child.kill(); process.exitCode = 1; }, 60000);
child.on('error', (error) => { clearTimeout(timer); console.error(error.message); process.exitCode = 1; });
child.on('exit', (code) => { clearTimeout(timer); process.exitCode = code || process.exitCode || 0; });
