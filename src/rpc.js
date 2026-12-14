'use strict';

const { EventEmitter } = require('node:events');
const readline = require('node:readline');

class RpcClient extends EventEmitter {
  constructor(child, timeoutMs = 15000) {
    super();
    this.child = child;
    this.timeoutMs = timeoutMs;
    this.pending = new Map();
    this.sequence = 0;
    this.closed = false;
    this.lines = readline.createInterface({ input: child.stdout });
    this.lines.on('line', (line) => this.receive(line));
    child.once('error', () => this.close(new Error('无法启动 Codex，请检查可执行文件路径。')));
    child.once('exit', () => this.close(new Error('Codex 服务已退出，请重启补全服务。')));
    child.stdin.on('error', () => this.close(new Error('Codex 通信管道已关闭。')));
    // Drain stderr, but never log it: upstream diagnostics can contain code or auth details.
    child.stderr.on('data', () => {});
  }

  send(message) {
    if (this.closed) throw new Error('Codex 服务未连接。');
    this.child.stdin.write(JSON.stringify(message) + '\n');
  }

  request(method, params = {}, timeoutMs = this.timeoutMs) {
    if (this.closed) return Promise.reject(new Error('Codex 服务未连接。'));
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(Object.assign(new Error(`Codex 请求超时：${method}`), { code: 'RPC_TIMEOUT' }));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try { this.send({ id, method, params }); }
      catch (error) { clearTimeout(timer); this.pending.delete(id); reject(error); }
    });
  }

  receive(line) {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (message.method && message.id !== undefined) {
      // An autocomplete provider never authorizes tools, commands, edits or user input.
      const responses = {
        'item/commandExecution/requestApproval': { decision: 'decline' },
        'item/fileChange/requestApproval': { decision: 'decline' },
        'item/tool/call': { contentItems: [{ type: 'inputText', text: 'Tools are disabled.' }], success: false },
        'item/tool/requestUserInput': { answers: {} },
        'item/permissions/requestApproval': { permissions: {}, scope: 'turn' },
      };
      const result = responses[message.method];
      this.send(result ? { id: message.id, result } : { id: message.id, error: { code: -32601, message: 'Unsupported by completion client' } });
      return;
    }
    if (message.id !== undefined) {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) {
        const code = Number.isSafeInteger(message.error.code) ? message.error.code : 'unknown';
        const error = new Error(`Codex 协议请求失败（${code}）。请检查版本、账号或模型设置。`);
        error.code = code;
        pending.reject(error);
      } else pending.resolve(message.result);
    } else if (message.method) this.emit('notification', message.method, message.params);
  }

  close(error = new Error('Codex 服务已关闭。')) {
    if (this.closed) return;
    this.closed = true;
    for (const { reject, timer } of this.pending.values()) { clearTimeout(timer); reject(error); }
    this.pending.clear();
    this.lines.close();
    this.emit('closed', error);
  }

  dispose() { this.close(); this.child.kill(); }
}

module.exports = { RpcClient };
