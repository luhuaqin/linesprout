'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const manifest = require('../package.json');
const root = path.resolve(__dirname, '..');
function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', shell: false, windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
run(process.execPath, ['scripts/check-release.js']);
const tests = fs.readdirSync(path.join(root, 'test')).filter((file) => file.endsWith('.test.js')).map((file) => `test/${file}`);
run(process.execPath, ['--test', ...tests]);
fs.mkdirSync(path.join(root, 'artifacts'), { recursive: true });
for (const target of ['win32-x64', 'darwin-arm64', 'darwin-x64']) {
  const filename = `${manifest.name}-${manifest.version}-${target}.vsix`;
  const output = path.join('artifacts', filename);
  run(process.execPath, ['node_modules/@vscode/vsce/vsce', 'package', '--pre-release', '--target', target, '--no-dependencies', '--allow-missing-repository', '--out', output]);
  run('python', ['scripts/verify-vsix.py', output, target]);
  console.log(`Ready for publisher review: ${output}`);
}
