'use strict';
const path = require('node:path');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const executable = process.argv[2];
if (!executable) throw new Error('Usage: node scripts/test-host.js <Code.exe>');
const child = spawn(executable, [
  `--extensionDevelopmentPath=${root}`, `--extensionTestsPath=${path.join(root, 'test/host')}`,
  `--user-data-dir=${path.join(root, '.local/vscode-test-profile')}`,
  `--extensions-dir=${path.join(root, '.local/vscode-test-extensions')}`,
  '--disable-extensions', '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', '--new-window',
], { env, windowsHide: true, stdio: 'inherit' });
const timer = setTimeout(() => { console.error('VS Code host test timed out'); child.kill(); process.exitCode = 1; }, 60000);
child.on('error', (error) => { clearTimeout(timer); console.error(error.message); process.exitCode = 1; });
child.on('exit', (code) => { clearTimeout(timer); process.exitCode = code || process.exitCode || 0; });
