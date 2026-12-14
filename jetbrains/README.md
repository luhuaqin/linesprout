# LineSprout - AI Completion

Inline suggestions for IntelliJ IDEA using your own ChatGPT account and a local native Codex CLI. This independent preview has a primarily Chinese interface. Install the plugin ZIP, open a trusted project and go to Settings → Tools → LineSprout. Review the [privacy policy](PRIVACY.md), grant consent and sign in. Type in a source file, pause and press Tab to accept or Esc to dismiss. You can withdraw consent at any time. Requires available Codex quota. No API key is used.

使用自己的 ChatGPT 账号，通过本机 Codex 在 IntelliJ IDEA 中获得灰色行内代码建议。第三方独立插件，与 OpenAI、ChatGPT 或 JetBrains 无官方关联。

IDEA 插件版本为 **0.1.4**，独立于 VS Code 插件的版本号。源码位于同一仓库的 `jetbrains/`，开发分支为 `feature/jetbrains-inline`。

## 安装与首次使用

1. 准备本机 Codex 原生程序。手动指定路径优先。留空时优先查找官方 VS Code Codex 扩展中的程序，再查找 PATH、常用安装目录和 npm 中的原生程序。只复用程序，账号仍独立。无需为 IDEA 另外安装 VS Code。
2. IDEA → Settings → Plugins → 齿轮 → **Install Plugin from Disk**，选择 `build/distributions/linesprout-jetbrains-0.1.4.zip`。如 IDE 提示，重启。
3. 打开并信任自己的代码项目，进入 Settings → Tools → LineSprout，点击 **登录 ChatGPT 账号**，查看隐私政策，选择 **同意并启用** 后在浏览器中完成登录。设置页会显示结果。如果更改了 Codex 路径，请先点 **Apply**。主菜单 Tools → LineSprout 也可以登录。
4. 在 Java、Kotlin 或 TypeScript 等代码文件中输入代码或描述意图的注释，停顿后等待灰色建议。也可以按 **Ctrl+Alt+Space**；Mac 使用 **Control+Option+Space**。
5. 按 **Tab** 接受建议，按 **Esc** 关闭原生行内补全。Tools → LineSprout → **取消当前操作** 可取消正在执行的请求或登录。

从旧版升级也需要首次授权。已有登录时可点击 **授权使用** 恢复连接。授权适用于当前 IDE 配置下的所有受信任项目。点击 **撤回授权** 会立即停用、取消请求并清空近期编辑，登录凭据保留。若要清除登录，请用 Tools → LineSprout → 退出登录。

只填写本机程序路径，不填写 API Key。若未找到 Codex，在 Settings → Tools → LineSprout 中选择原生 `codex.exe`（Windows）或 `codex`（Mac/Linux）；不要选择 `codex.cmd`、`codex.js` 等启动脚本。Mac 程序需要执行权限，架构须匹配 IDEA 进程（Apple Silicon 或 Intel）。

如果快捷键冲突，在 Settings → Keymap 搜索 `LineSprout` 自定义快捷键；也可从 Tools 菜单手动触发。若同时启用了其他 AI 行内补全，建议测试时暂时关闭其自动建议，避免多个提供者争用显示位置。

## 功能

- 停顿后自动请求，默认等待 400ms，相邻自动请求至少间隔 1 秒。
- 自动建议最多 3 行，手动默认最多 8 行；原生行内补全负责显示、接受、取消及继续输入时的建议更新。
- 当前文件光标前后片段、必要的文件头和最近编辑辅助理解意图。默认 6000 字符预算，可在设置中调整。
- 独立 ChatGPT 登录、退出登录、账号额度查询、模型选择、自动补全开关、服务重启和简要日志。
- 持久化本地 App Server 连接；过期请求取消，必要时停止服务进程，避免积压。
- 不执行模型发起的工具请求；敏感文件、未信任项目、只读编辑器及纯文本文件排除补全。

这是基于通用 Codex 模型的预览实现，**不保证即时建议**；网络和模型生成会增加等待时间。近期编辑只是辅助信息，并非读取整个项目或持续分析所有文件。请求消耗所登录账号的可用 Codex 额度，取消请求不保证返还已消耗额度；插件不回退到 API Key 计费。

## 兼容性与验证边界

| 项目 | 状态 |
| --- | --- |
| 声明兼容范围 | IDEA 2025.3–2026.3（253–263.*） |
| JetBrains Plugin Verifier 1.411 | 2025.3.6.3、2026.1.4、2026.2.6、2026.3.1 的平台接口均通过静态检查。手动触发和模型选择各有一处弃用警告 |
| SDK 编译与 16 项自动测试 | 2025.3.6.3、2026.1.4 |
| 本机 IDE | Ultimate 2026.1.4 隔离无窗口加载，使用模拟后端检查 Java 行内灰字元素。其他三个版本仅检查官方发行包的平台 SDK，未启动完整 IDE |
| Community / 其他 JetBrains IDE | 只依赖通用平台及语言模块；尚未逐产品验收 |
| Windows | 已编译、打包及隔离加载检查 |
| Mac Intel / Apple Silicon | 同一 ZIP；有路径、架构及执行权限适配，尚待 Mac 真机验收 |
| Codex 稳定版（Windows x64） | 0.120.0、0.136.0、0.177.4 通过本地协议检查 |
| Codex 预览版（Windows x64） | 0.173.0-alpha.4.1、0.174.0-alpha.17、0.176.0-alpha.10、0.177.0-alpha.2.1 通过本地协议检查 |

安装包以 2025.3 SDK 为基线编译。平台检查和 Codex 检查分开进行，未逐一测试所有组合。Codex 检查包含读取配置、列出模型、连续创建两个临时会话及取消订阅，未登录或调用模型。尚未发布到 JetBrains Marketplace，发布前仍需在目标 IDE 上完成交互验收。

首次使用建议将程序路径和模型 ID 留空。0.1.3 按数字比较本机多个官方 VS Code 扩展的版本号，手动指定的程序仍然优先。若旧版 Codex 能连接却提示模型不可用，先检查账号可用模型。0.136.0 曾因模型列表过旧选中不可用的模型，可在设置中指定较新的原生 Codex，点击 Apply 后重试。旧版没有授权检查，回退到 0.1.3 或更早版本前请先退出账号并关闭自动补全。

## 配置与数据

Settings → Tools → LineSprout：原生程序路径、模型 ID、自动补全、停顿时间、请求间隔、超时、上下文预算及行数。

认证保存在 **IDE 配置目录 / linesprout / codex-home**，与现有 Codex、VS Code LineSprout 的登录分开。不要复制其他工具的认证文件。详细内容见 [PRIVACY.md](PRIVACY.md)。

日志命令仅显示状态、耗时、字符数和模型，不显示代码正文、认证链接或 token。遇到无提示，依次检查状态栏、连接和额度、原生 Codex 路径、自动补全开关与快捷键。模型失败后自动请求会退避 30 秒。

## 发布资料

[0.1.4 发布清单](release/MARKETPLACE.md) · [版本记录](CHANGELOG.md) · [隐私政策](PRIVACY.md)

## 开发与验证

需要 Python 3.10+ 和包含 Kotlin 编译器的本机 IDEA。脚本使用 IDE 自带 JBR、编译器和 SDK，不修改安装目录，不额外打包 Kotlin 标准库或协程库。

在仓库根目录执行：

```powershell
python jetbrains/build.py --ide-home "C:/Program Files/JetBrains/IntelliJ IDEA 2026.1.4"
python jetbrains/smoke.py --ide-home "C:/Program Files/JetBrains/IntelliJ IDEA 2026.1.4"
```

`build.py` 编译、运行 16 项协议/取消/上下文等自动测试，生成 ZIP、SHA-256 和构建报告。测试只使用模拟 App Server，不读取真实账号、不发送真实代码。不要把 `--skip-tests` 构建当作已验证版本。

可给 `build.py` 追加一个或多个 `--check-codex <原生程序绝对路径>`，用全新临时目录验证真实 CLI 的配置、模型列表和临时会话创建。此检查不登录，也不向模型发送补全请求。

`smoke.py` 使用 `jetbrains/.local/` 中全新的配置和插件目录，加载实际 IDEA、实例化服务和设置、检查菜单与原生输入事件；不使用个人 IDE 配置、不登录真实账号、不生成真实补全。只有测试副本注册自检入口，发布 ZIP 不包含测试类。该检查不替代真实输入、Tab/Esc 的交互验收。

如需用较早的 SDK 验证：

```powershell
python jetbrains/fetch-sdk.py --url <JetBrains官方WindowsZIP地址> --output jetbrains/.local/sdk-baseline
python jetbrains/build.py --ide-home jetbrains/.local/sdk-baseline --compiler-ide "C:/Program Files/JetBrains/IntelliJ IDEA 2026.1.4"
```

`fetch-sdk.py` 仅通过 HTTP Range 提取官方 ZIP 的核心 SDK JAR 和版本信息，不安装 IDE。构建产物、SDK 缓存、IDE 测试沙箱均由 Git 忽略。此模块被现有 VS Code 的打包白名单排除。

开发进度与用户验收项见 [docs/handoff.md](docs/handoff.md)。许可证沿用仓库 MIT。
