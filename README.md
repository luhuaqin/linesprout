# LineSprout · 续芽

**从当前代码，接着写。**

使用自己的 ChatGPT 账号，通过本机 Codex 为 VS Code 提供灰色行内代码建议，按 **Tab** 接受。

这是独立开发的第三方扩展，与 OpenAI、ChatGPT、Codex 或 Microsoft 没有官方关联。提供适用于 **Windows x64、Apple 芯片 Mac 和 Intel Mac** 的安装包。Mac 兼容逻辑已完成模拟测试，仍待真机验收。

## 0.1.6 登录与设置

如果浏览器显示登录成功，回到 VS Code 等待“正在确认本机账号”结束，无需重复点击登录。若本次登录未获确认但检测到已有账号，只有确认该账号符合预期时才选择“使用已有账号”。仍无法连接时，点击“重启服务”，再点“检查连接与额度”。可从“查看日志”获取 Codex 版本、运行平台和错误类别。请勿分享浏览器回调地址或凭据文件。

点击右下角 **LineSprout** 或通过命令面板执行 **LineSprout: 打开设置**。账号、额度、模型、自动补全、等待时间、上下文预算、行数、程序路径和排除语言集中在同一页。

**新装及从 0.1.4 升级都需要确认一次授权。** 从 0.1.5 升级会沿用本地授权状态。 已登录用户点“授权使用”，同意后扩展会尝试恢复独立登录。未授权时不启动自动连接、不记录近期编辑、不生成建议。授权、撤回和退出登录立即生效，与表单保存无关。

参数改好后点“保存设置”。“原生设置”可打开 VS Code 用户设置，搜索 `@ext:huaqinlu.linesprout` 也可以找到。两处共用 `codexInline.*` 配置。受工作区覆盖的选项请在原生设置中编辑。恢复默认会先确认，只重置未受工作区覆盖的用户参数，保留账号与授权。若原生设置和未保存的草稿冲突，请放弃修改后重试。

## 可以做什么

- 停顿输入后自动请求建议，或按 `Ctrl+Alt+Space` 手动触发（Mac：`Control+Option+Space`）。
- 结合当前文件光标前后片段、文件开头与近期编辑，辅助判断接下来要写的代码。
- 自动建议最多 3 行，手动默认最多 8 行；沿着已有建议输入时复用剩余文本。
- 查看账号连接与额度、选择账号可用模型、开关自动补全和退出登录。

这不是即时补全模型。模型和网络通常仍会带来数秒等待；少量开发样例约 3–4 秒，不代表其他环境的速度保证。近期编辑只能提供有限线索，无法保证实时理解业务意图或生成正确代码。请检查建议后再接受。

## 使用前准备

1. Windows x64 或 macOS（Apple 芯片 / Intel），VS Code 1.85 或更高版本，且当前工作区可信。
2. 已安装本机 Codex 原生程序。扩展优先寻找官方 Codex 扩展附带的程序，也可在 `codexInline.executablePath` 配置原生程序绝对路径：Windows 为 `codex.exe`，Mac 为 `codex`。本扩展不捆绑 Codex。
3. 可使用 Codex 的 ChatGPT 账号、可用额度和网络连接。是否可用由账号方案与服务状态决定。

Windows 开发验证使用 `codex-cli 0.174.0-alpha.17`。App Server 协议仍可能变化；其他版本尚未逐一验证。Mac 已覆盖架构匹配、程序发现、权限和 npm 入口的自动测试，但尚未在 macOS 真机验证登录与补全。当前不提供 Linux、Windows ARM64、浏览器或远程开发环境的支持承诺。

### Mac 安装说明

发布者上传同版本的两个 Mac 平台包后，VS Code 插件市场会选择与当前 VS Code 架构匹配的包：Apple 芯片原生版使用 `darwin-arm64`，Intel 版使用 `darwin-x64`。若手动安装 VSIX，请按 VS Code“关于”显示的架构选择；Apple 芯片上通过 Rosetta 运行 Intel VS Code 时使用 x64 包和对应 Codex。

安装本机 Codex 后，通过本扩展单独登录 ChatGPT。自动发现也会检查常见 Homebrew 和用户安装目录，并跳过 npm JavaScript 入口、错误架构或没有执行权限的文件。找不到时，可显式配置匹配当前 VS Code 架构的原生 `codex` 路径；不要选择 `codex.js`。扩展不会自动下载程序、修改执行权限或绕过 macOS 安全检查。

## 开始使用

1. 打开 LineSprout 设置，阅读隐私说明，点 **登录 ChatGPT 账号**，确认授权后在官方网页完成登录。已有登录时点 **授权使用** 即可尝试恢复连接。
2. 返回 `.ts` 等代码文件，输入函数名、代码或描述意图的注释。
3. 停顿等待，或按 **Ctrl+Alt+Space**（Mac：**Control+Option+Space**）。灰色建议出现后按 **Tab** 接受，**Esc** 关闭。如快捷键被占用，可从命令面板执行 **LineSprout: 立即补全** 或自行重绑定。

命令面板的 **LineSprout: 快捷操作** 保留原有操作菜单。没有建议时，先运行 **LineSprout: 检查连接和账号额度**，确认 `editor.inlineSuggest.enabled` 已开启，再通过 **LineSprout: 查看日志** 排查。

登录目录与官方 Codex 扩展隔离，因此需要在 LineSprout 内单独登录。扩展不使用 API Key、不自动切换到 API 计费；请求使用你账号的 Codex 额度。MIT 是软件许可，不代表模型服务免费或无限量。

## 设置

保留 `codexInline` 设置前缀，方便本地原型用户沿用已有配置。

| 设置 | 默认值 | 作用 |
| --- | --- | --- |
| `codexInline.automatic` | `true` | 停顿后自动请求；关闭后仍能手动触发 |
| `codexInline.debounceMs` | `400` | 等待停止输入的毫秒数，不是模型响应时间 |
| `codexInline.minIntervalMs` | `1000` | 自动请求的最短间隔 |
| `codexInline.timeoutMs` | `20000` | 单次补全超时，不改变登录等待时间 |
| `codexInline.maxContextChars` | `6000` | 源码片段和近期编辑的合计字符预算 |
| `codexInline.maxCompletionLines` | `8` | 手动建议最大行数，自动建议最多 3 行 |
| `codexInline.model` | 空 | 使用账号默认模型，建议通过选择模型命令修改 |
| `codexInline.executablePath` | 空 | 自动发现本机 Codex 原生程序 |

## 隐私与控制

补全会将当前文件的有限片段、文件名、语言与近期编辑内容经本机 Codex 发送至 OpenAI。扩展作者不接收代码，也未添加遥测。常见敏感文件名会被排除，但不能检测普通源码中的所有秘密。

自动补全默认开启，登录后停顿输入会请求模型。可通过设置关闭自动请求，或执行 **LineSprout: 退出登录**。专属登录目录采用文件凭据存储，请勿分享 `auth.json` 或整个 globalStorage。完整说明见安装包内的 **PRIVACY.md**；服务端数据处理见 [OpenAI 隐私政策](https://openai.com/policies/privacy-policy/)。

## 从本地原型迁移

如果已安装 **Codex Account Inline**（`local-dev.codex-account-inline`），请先禁用或卸载它，再启用 LineSprout。两个版本共用命令和设置前缀，同时启用可能冲突。LineSprout 使用新的扩展 ID，需要重新登录；不要手动复制旧凭据。

## 反馈与许可

发布后请通过本扩展 Marketplace 页面的 **Q & A** 反馈，附上版本、脱敏复现步骤及错误。详细模板见安装包内 **SUPPORT.md**。此项目使用 **MIT License**，许可全文随安装包提供。

## English summary

LineSprout is an independent, third-party VS Code extension for inline code suggestions through a local Codex App Server and your own ChatGPT account. Press Ctrl+Alt+Space (Control+Option+Space on Mac) to request a suggestion and Tab to accept it. Packages are available for Windows x64 and macOS arm64/x64. macOS behavior has automated coverage but still awaits testing on real Macs. A compatible local Codex binary and eligible account are required. Requests consume account usage and send limited code context to OpenAI. Suggestions may take several seconds. LineSprout is not affiliated with OpenAI or Microsoft.
