'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

function matchesMachO(header, arch) {
  const cpu = { x64: 0x01000007, arm64: 0x0100000c }[arch];
  if (!cpu || header.length < 8) return false;
  const magic = header.readUInt32BE(0);
  if (magic === 0xcffaedfe) return header.readUInt32LE(4) === cpu;
  if (magic === 0xfeedfacf) return header.readUInt32BE(4) === cpu;
  // Universal Mach-O binaries carry one architecture entry per slice.
  const little = magic === 0xbebafeca || magic === 0xbfbafeca;
  if (![0xcafebabe, 0xcafebabf, 0xbebafeca, 0xbfbafeca].includes(magic)) return false;
  const read = (offset) => little ? header.readUInt32LE(offset) : header.readUInt32BE(offset);
  const stride = [0xcafebabf, 0xbfbafeca].includes(magic) ? 32 : 20;
  const count = read(4);
  if (count < 1 || count > 64 || 8 + count * stride > header.length) return false;
  for (let index = 0; index < count; index++) if (read(8 + index * stride) === cpu) return true;
  return false;
}

function resolveExecutable(configured, extensionPath, options = {}) {
  const { platform = process.platform, arch = process.arch, env = process.env,
    home = os.homedir(), io = fs, paths = path } = options;
  const name = platform === 'win32' ? 'codex.exe' : 'codex';
  function validate(file) {
    if (!paths.isAbsolute(file) || !io.statSync(file).isFile() || /\.(cmd|bat|ps1|js)$/i.test(file)) {
      throw new Error('请选择 Codex 原生可执行文件的绝对路径，Windows 为 codex.exe，macOS 为 codex。');
    }
    if (platform !== 'win32') {
      try { io.accessSync(file, fs.constants.X_OK); }
      catch { throw new Error('Codex 文件没有执行权限，请重新安装可信来源的 Codex 或修复该文件权限。'); }
    }
    if (platform === 'darwin') {
      const header = Buffer.alloc(4096);
      const fd = io.openSync(file, 'r');
      let size;
      try { size = io.readSync(fd, header, 0, header.length, 0); }
      finally { io.closeSync(fd); }
      if (!matchesMachO(header.subarray(0, size), arch)) {
        throw new Error(`Codex 不是匹配当前 VS Code 架构（${arch}）的 macOS 原生程序；请勿选择 npm 的脚本入口。`);
      }
    }
    return file;
  }
  function usable(file) { try { return validate(file); } catch { return undefined; } }
  const visited = new Set();
  function findBinary(root, depth = 0) {
    if (depth > 7) return undefined;
    try {
      const real = io.realpathSync(root);
      if (visited.has(real)) return undefined;
      visited.add(real);
      const entries = io.readdirSync(root, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name === name) {
          const found = usable(paths.join(root, entry.name));
          if (found) return found;
        }
      }
      for (const entry of entries) {
        if (entry.isDirectory()) {
          const found = findBinary(paths.join(root, entry.name), depth + 1);
          if (found) return found;
        }
      }
    } catch { /* Inaccessible optional installation locations must not block other candidates. */ }
    return undefined;
  }
  if (configured) {
    try { return validate(configured); }
    catch (error) {
      if (error.code === 'ENOENT') throw new Error('配置的 Codex 文件不存在，请检查 codexInline.executablePath。');
      throw error;
    }
  }
  if (extensionPath) {
    const binary = findBinary(paths.join(extensionPath, 'bin'));
    if (binary) return binary;
  }
  const directories = (env.PATH || '').split(paths.delimiter).filter(Boolean);
  // Dock-launched VS Code may not inherit the user's interactive shell PATH.
  if (platform === 'darwin') directories.push(paths.join(home, '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin');
  for (const dir of new Set(directories)) {
    if (!paths.isAbsolute(dir)) continue;
    const direct = paths.join(dir, name);
    const binary = usable(direct);
    if (binary) return binary;
    const roots = [paths.join(dir, 'node_modules', '@openai'), paths.resolve(dir, '..', 'lib', 'node_modules', '@openai')];
    try {
      // npm installs expose a JavaScript symlink; locate its optional native package instead.
      const packageRoot = paths.dirname(paths.dirname(io.realpathSync(direct)));
      if (paths.basename(packageRoot) === 'codex' && paths.basename(paths.dirname(packageRoot)) === '@openai') {
        roots.unshift(packageRoot, paths.dirname(packageRoot));
      }
    } catch { /* The PATH entry may have no Codex installation. */ }
    for (const root of roots) {
      const found = findBinary(root);
      if (found) return found;
    }
  }
  throw new Error('未找到可用的本机 Codex。请安装官方 Codex 扩展，或将 codexInline.executablePath 设为匹配当前平台和架构的原生程序。');
}

module.exports = { resolveExecutable, matchesMachO };
