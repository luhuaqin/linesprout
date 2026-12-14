# LineSprout · 续芽

用自己的 ChatGPT 账号在 **VS Code** 和 **IntelliJ IDEA** 中获得行内代码建议。输入停顿后查看灰色建议，按 `Tab` 接受，按 `Esc` 关闭。

Inline code completion for VS Code and IntelliJ IDEA, powered by a local Codex executable and your own ChatGPT account.

## 选择编辑器

| 编辑器 | 源码版本 | 安装入口 | 使用与隐私 |
| --- | --- | --- | --- |
| [VS Code](vscode/) | [0.1.6](vscode/CHANGELOG.md) | [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=huaqinlu.linesprout) | [安装与登录](vscode/README.md) · [隐私说明](vscode/PRIVACY.md) |
| [IntelliJ IDEA](jetbrains/) | [0.1.4](jetbrains/CHANGELOG.md) | [JetBrains Marketplace](https://plugins.jetbrains.com/plugin/37340-linesprout--ai-completion)（已提交审核） | [安装与登录](jetbrains/README.md) · [隐私说明](jetbrains/PRIVACY.md) |

- **VS Code 1.85+** 支持 Windows x64、Apple 芯片 Mac 和 Intel Mac。市场按 VS Code 架构选择 VSIX。在扩展中搜索 `@id:huaqinlu.linesprout`。
- **IntelliJ IDEA** 声明兼容 2025.3 至 2026.3，Windows 和 Mac 使用同一个插件 ZIP，Mac 仍待真机验收。审核期间若市场页面不可用，可按[构建指南](docs/contributing.md)生成 ZIP，从 **Settings → Plugins → ⚙ → Install Plugin from Disk** 安装。

两个插件独立发布。表中列出当前分支的源码版本，市场可安装版本以各自页面为准。

## 首次使用

1. 准备与本机架构匹配的 Codex 原生程序和有可用 Codex 额度的 ChatGPT 账号。无需填写 API Key。插件找不到程序时，可在设置中指定 `codex.exe` 或 `codex` 的绝对路径。
2. 打开可信项目。在 VS Code 中点击右下角 **LineSprout**，或执行 **LineSprout: 打开设置**。在 IDEA 中打开 **Settings → Tools → LineSprout**。
3. 阅读隐私说明，确认授权，点击 **登录 ChatGPT 账号** 并在浏览器中完成登录。两个插件分别管理授权和登录状态。
4. 回到代码文件，输入注释或部分语句后稍停。也可手动触发，Windows 按 `Ctrl+Alt+Space`，macOS 按 `Control+Option+Space`。

开启自动补全后，停顿输入就可能消耗账号额度。补全请求会经本机 Codex 向 OpenAI 发送文件名、语言、部分代码及近期编辑。请仅在允许分享这些信息的项目中启用。可在插件设置中关闭自动补全或撤回授权。

<details>
<summary>查看两个编辑器的登录和设置入口</summary>

| VS Code · 0.1.5 设置示例 | IntelliJ IDEA · 0.1.4 设置示例 |
| --- | --- |
| ![VS Code 的账号、隐私授权和补全偏好](docs/images/vscode-settings-0.1.5.png) | ![IDEA 的 Tools → LineSprout 登录与授权设置](docs/images/jetbrains-settings-0.1.4.png) |

</details>

## 开发与反馈

在 `master` 分支直接进入 [vscode/](vscode/) 或 [jetbrains/](jetbrains/)。[贡献指南](docs/contributing.md)包含测试、打包、版本标签及历史源码位置。

[报告问题](https://github.com/luhuaqin/linesprout/issues)时，请注明编辑器、插件版本、系统及处理器架构，附上脱敏的复现步骤。请勿提交登录回调地址、凭据、私有代码或完整日志。

LineSprout 是独立的第三方项目，与 OpenAI、Microsoft 或 JetBrains 无官方关联。采用 [MIT 许可证](LICENSE)。
