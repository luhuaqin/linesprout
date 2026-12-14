# LineSprout Privacy Policy / 隐私政策

Version 1 · 2026-12-14 · LineSprout - AI Completion · dev.linesprout.inline

Developer and privacy contact — huaqinlu (huaqinlu69@gmail.com). This policy covers the JetBrains plugin only.

## Your choice

New installations and upgrades without a consent record start disabled. Consent applies to trusted projects in this IDE profile. The plugin stores the accepted policy version locally in options/linesprout-privacy.xml. Review or withdraw it immediately in Settings → Tools → LineSprout. Declining keeps completion off. Withdrawal cancels pending operations and clears recent edits. It cannot undo prior transfers or charges and does not sign you out. You can explicitly sign out through Tools → LineSprout even after withdrawal.

## What goes where

LineSprout starts the local Codex App Server for account access, model selection, quota checks and suggestions. You sign in to OpenAI with your own ChatGPT account. When enabled, suggestions are automatic by default. You can disable automatic requests and use manual suggestions instead. Requests consume your available Codex quota.

Codex sends OpenAI the file name without folders, language, nearby text, a file header when needed, and up to three recent edits from that file. The default code budget is 6,000 characters, adjustable from 1,000 to 20,000, excluding prompts and formatting. Excerpts may contain personal or confidential information. Name-based exclusions cannot catch every secret. Only enable this feature if authorized to share that content.

The developer runs no proxy or additional analytics service. Account data and model requests are handled by OpenAI under your account settings and applicable terms. Check https://openai.com/policies/privacy-policy/ for OpenAI’s practices. For support, send only non-sensitive diagnostics to the contact above. Do not submit credentials or private code.

## Storage and removal

Recent edits stay in memory for up to five files. Only edits from the last 45 seconds are used. The plugin keeps up to 80 in-memory diagnostic messages, excluding source text, login URLs and tokens. Codex may write its own local logs. Settings and file-based login credentials persist separately in the IDE configuration directory. Do not share linesprout/codex-home. To remove local data, sign out, close the IDE and remove only the linesprout directory and its two options files listed below. Uninstalling may leave them in place.

## 中文说明

开发者与隐私联系邮箱为 huaqinlu（huaqinlu69@gmail.com）。本政策只适用于 JetBrains 插件。新安装及没有授权记录的旧版升级用户默认停用补全。授权适用于此 IDE 配置下的受信任项目，默认停顿后自动请求，可切换为手动。登录、检查连接、列出模型和查询额度会通过本机 Codex 使用 OpenAI 的账号服务。

在 Settings → Tools → LineSprout 可立即撤回授权，取消在途操作并清空近期编辑。撤回无法追回已发送的数据或已消耗的额度，也不会退出登录。仍可主动使用 Tools → LineSprout 的退出登录命令。OpenAI 的数据处理方式参见 https://openai.com/policies/privacy-policy/ 和账号设置。联系开发者时请勿附带私密代码或凭据。

LineSprout 使用本机 Codex App Server 和你自己的 ChatGPT 账号。代码请求通过 Codex 发往 OpenAI，适用你账号对应的服务设置与条款。插件没有自建中转服务器，不要求 API Key，不将账号借给其他使用者。

## 发送内容

触发补全时发送当前文件的文件名（不含目录）、语言、光标前后有限文本、必要的文件头，以及该文件最近的最多 3 次编辑摘要。编辑摘要只在内存中保存，最多记录 5 个文件，读取时只采用最近 45 秒内容。

默认上下文预算 6000 字符，可调整为 1000–20000；预算包含源代码片段及编辑文本，JSON 结构和模型指令额外占用少量字符。不会主动扫描整个项目。文件名筛选无法识别普通源文件中所有潜在秘密，勿在不允许发送到模型服务的代码上启用补全。

`.env*`、`.git`、`.aws`、`.ssh`、`.codex`、常见私钥/凭据文件等默认排除；未信任项目、只读文档及纯文本编辑器不触发。普通配置文件仍可能包含敏感信息，需要使用者自行判断。

## 本地存储

- 普通设置：IDE 配置目录中的 `options/linesprout.xml`（由 IDEA 管理）。
- 授权记录保存在 IDE 配置目录的 `options/linesprout-privacy.xml`，只记录同意的政策版本，不随 IDE 设置漫游。
- 独立 Codex 配置和凭据：IDE 配置目录中的 `linesprout/codex-home`。
- 隔离工作目录：IDE 配置目录中的 `linesprout/empty-workspace`。

使用 Codex 文件凭据存储，不等同于系统钥匙串；不要共享、提交或上传 `codex-home`。插件不读取或复制其他 Codex/VS Code 的账号文件。进程启动时清除继承的 OpenAI/Azure OpenAI/Codex 环境配置后使用独立 CODEX_HOME；只接受 ChatGPT 身份。

退出登录通过 Codex 的 `account/logout` 完成，同时关闭本地服务、清空近期编辑。卸载插件不保证删除 IDE 配置目录；如需清理残余数据，退出登录并关闭 IDE 后只删除该插件自己的 `linesprout` 配置子目录及以上两个 options 文件。

## 请求与日志

请求采用临时线程、只读沙箱、关闭工具与项目说明读取，并拒绝服务端工具审批。插件自身不保存补全正文；Codex 自身仍可能产生运行日志等本地文件，不承诺其实现永不留下诊断数据。

插件内存日志最多 80 条，仅记录状态、耗时、模型和字符数，不记录源码、token、认证 URL 或服务端原始错误。没有额外遥测服务。取消操作会请求中断，服务无响应时关闭该进程；已发生的账号额度消耗不保证返还。
