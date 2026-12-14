'use strict';

(() => {
  const host = acquireVsCodeApi();
  const $ = id => document.getElementById(id);
  const post = (type, data = {}) => host.postMessage({ type, ...data });
  const mac = /Mac/.test(navigator.platform);
  $('shortcut').textContent = '手动触发 ' + (mac ? 'Control + Option + Space' : 'Ctrl + Alt + Space');
  $('pathNote').textContent = mac ? '选择有执行权限且与 VS Code 架构匹配的 codex。' : '只选择可信来源的 codex.exe，留空自动查找。';
  const actions = [...document.querySelectorAll('[data-action]')];
  let state;
  let saving = false;
  let draft = host.getState() || { changes: {}, base: {} };
  const dirty = () => Object.keys(draft.changes).length > 0;
  const notice = (text, error = false) => {
    $('notice').textContent = text;
    $('notice').classList.toggle('error', error);
  };
  function read(key) {
    const field = $(key);
    if (key === 'excludedLanguages') return field.value.split(/[,，]/).map(id => id.trim()).filter(Boolean);
    if (field.type === 'checkbox') return field.checked;
    if (field.type === 'number') return field.value === '' ? null : field.valueAsNumber;
    return field.value;
  }
  function paint(key, value) {
    const field = $(key);
    if (field.type === 'checkbox') field.checked = value;
    else field.value = Array.isArray(value) ? value.join(', ') : value ?? '';
  }
  function controls() {
    $('save').disabled = saving || !dirty();
    $('discard').hidden = !dirty();
    $('discard').disabled = saving;
    for (const key of Object.keys(state.values)) $(key).disabled = saving || state.locked.includes(key);
    for (const button of actions) {
      const type = button.dataset.action;
      const pathDirty = Object.hasOwn(draft.changes, 'executablePath');
      button.disabled = saving || (type === 'browse' && $('executablePath').disabled) ||
        (type === 'languages' && $('excludedLanguages').disabled) ||
        (['signIn', 'status', 'restart', 'consent'].includes(type) && (pathDirty || state.account.loggingIn)) ||
        (type === 'signOut' && state.account.loggingIn);
    }
  }
  function edit(key) {
    const value = read(key);
    if (JSON.stringify(value) === JSON.stringify(state.values[key])) {
      delete draft.changes[key];
      delete draft.base[key];
    } else {
      if (!Object.hasOwn(draft.changes, key)) draft.base[key] = state.values[key];
      draft.changes[key] = value;
    }
    host.setState(draft);
    controls();
    notice(Object.hasOwn(draft.changes, 'executablePath') ? '请先保存路径，再连接账号' : dirty() ? '有未保存的修改' : '');
  }
  function render() {
    const { account, values, locked, schema } = state;
    $('version').textContent = 'v' + state.version;
    $('status').textContent = account.confirming ? '正在确认本机账号…' : account.loggingIn ? '等待浏览器登录' : account.ready ? '已连接 ChatGPT' : account.consent ? '未连接' : '待授权';
    $('status').classList.toggle('on', account.ready);
    $('quota').textContent = account.quota || (account.ready ? '点击下方按钮查看账号额度。' : '使用自己的 ChatGPT 账号，无需 API Key。');
    $('signin').hidden = account.ready;
    $('signout').hidden = !account.hasSession && !account.ready;
    $('permission').textContent = account.consent ? '已授权 · 可随时撤回' : '未授权 · 补全已暂停';
    $('permission').classList.toggle('on', account.consent);
    $('consent').textContent = account.consent ? '撤回授权' : '授权使用';
    $('consent').dataset.action = account.consent ? 'withdraw' : 'consent';
    $('consent').classList.toggle('primary', !account.consent);
    const model = draft.changes.model ?? values.model;
    const choices = $('model');
    choices.replaceChildren(new Option('账号默认模型', ''));
    for (const entry of account.models) choices.add(new Option(entry.label + (entry.default ? ' · 默认' : ''), entry.id));
    if (model && !account.models.some(entry => entry.id === model)) choices.add(new Option(model + ' · 当前设置', model));
    $('modelNote').textContent = account.ready ? '模型列表来自当前账号。' : '连接账号后可选择可用模型。';
    for (const key of Object.keys(values)) {
      const field = $(key);
      document.querySelector('label[for="' + key + '"]').toggleAttribute('data-locked', locked.includes(key));
      if (field.type === 'number') {
        field.min = schema[key].minimum;
        field.max = schema[key].maximum;
        field.title = field.min + ' – ' + field.max;
      }
      paint(key, Object.hasOwn(draft.changes, key) ? draft.changes[key] : values[key]);
    }
    controls();
    if (Object.keys(draft.changes).some(key => locked.includes(key) || JSON.stringify(values[key]) !== JSON.stringify(draft.base[key]))) {
      notice('原生设置已变更，请放弃修改后重新编辑。', true);
    }
  }
  function clear() {
    draft = { changes: {}, base: {} };
    host.setState(draft);
    notice('');
  }
  function commit(type) {
    saving = true;
    controls();
    notice('正在处理…');
    post(type, { changes: draft.changes, base: { ...state.values, ...draft.base } });
  }
  window.addEventListener('message', ({ data }) => {
    if (data.type === 'state') {
      state = data;
      if (data.saved) clear();
      render();
    } else if (data.type === 'edit') {
      paint(data.key, data.value);
      edit(data.key);
    } else if (data.type === 'notice') notice(data.text, data.error);
    else if (data.type === 'done' && saving && ['save', 'reset'].includes(data.action)) {
      saving = false;
      controls();
      if ($('notice').textContent === '正在处理…') notice(dirty() ? '有未保存的修改' : '');
    }
  });
  $('form').addEventListener('input', event => { if (state && event.target.id) edit(event.target.id); });
  $('form').addEventListener('submit', event => {
    event.preventDefault();
    if (state && dirty() && !saving) commit('save');
  });
  $('discard').onclick = () => { clear(); render(); };
  for (const button of actions) {
    button.disabled = true;
    button.onclick = () => {
      const type = button.dataset.action;
      if (type === 'reset') commit(type);
      else if (type === 'languages') post(type, { selected: read('excludedLanguages') });
      else post(type);
    };
  }
  post('ready');
})();
