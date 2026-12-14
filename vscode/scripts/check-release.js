'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const manifest = require('../package.json');
for (const field of ['name', 'displayName', 'description', 'version', 'publisher', 'license', 'icon']) {
  assert.ok(manifest[field], `Missing ${field}`);
}
assert.equal(manifest.license, 'MIT');
assert.equal(manifest.preview, false);
assert.match(manifest.publisher, /^[a-zA-Z0-9][a-zA-Z0-9-]*$/);
assert.ok(!['local-dev', 'your-publisher', 'publisher'].includes(manifest.publisher));
assert.equal(Object.keys(manifest.dependencies || {}).length, 0, 'Review packaging if runtime dependencies are introduced');
for (const file of ['README.md', 'LICENSE', 'CHANGELOG.md', 'PRIVACY.md', 'SUPPORT.md', manifest.main, manifest.icon]) {
  assert.ok(fs.statSync(path.join(root, file)).size > 0, `Missing or empty ${file}`);
}
const icon = fs.readFileSync(path.join(root, manifest.icon));
assert.equal(icon.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
assert.equal(icon.readUInt32BE(16), 256);
assert.equal(icon.readUInt32BE(20), 256);
console.log(`Release metadata OK: ${manifest.publisher}.${manifest.name} ${manifest.version}`);
console.log('Publisher ownership is NOT verified locally. Register/confirm this exact ID before uploading.');
