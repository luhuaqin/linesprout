# LineSprout 0.1.4 · JetBrains Marketplace 首次提交清单

## 要上传的文件

在仓库的 `jetbrains/build/marketplace/0.1.4/` 找到 `linesprout-jetbrains-0.1.4-signed.zip`。在插件上传框中只选这一个文件。不要解压重打包。其余文件用于填写表单、上传媒体或核验。作者签名独立于 JetBrains 审核和市场签名。

## 提交前

1. 先用隔离的测试配置在 IDEA 选择 Settings → Plugins → 齿轮 → Install Plugin from Disk。检查新装和从 0.1.3 升级两种情况。只在确认作者和校验值后安装本地包。
2. 用自己的公开示例项目打开 Settings → Tools → LineSprout。拒绝授权后确认自动与手动补全均不发送请求。查看隐私政策并同意。已有可用会话时点“授权使用”可重新连接，新用户点“登录 ChatGPT 账号”。在浏览器完成登录。
3. 输入 Java 示例，检查自动灰字、Tab 接受、Esc 取消、手动快捷键和菜单触发。检查模型和额度。撤回授权再输入应无新请求。撤回不会退出登录，退出请点 Tools → LineSprout → 退出登录。
4. 将本次发布源码公开到下方对应的 GitHub 分支或固定版本。核对 MIT 和隐私页面。用未登录窗口打开链接，确认看到 0.1.4 对应文件。不要上传 `.local`、`build`、个人交接记录、凭据、签名密钥或 IDE 日志。建议以资料包中的源代码归档为公开范围清单。若改用标签或其他分支，请同步调整表单链接。
5. 以个人 JetBrains 账号登录 [Marketplace](https://plugins.jetbrains.com/)，通过头像菜单选择 Upload plugin。首次发布需本人确认开发者协议、创建或选择 Vendor，并据实际情况申报 Trader / Non-trader。Vendor ID 由平台确认可用性，创建后不能修改。

## 表单建议

| 字段 | 填写内容 |
| --- | --- |
| Plugin for | IntelliJ Platform，基于 IntelliJ IDEA 的插件 |
| Vendor ID / Public name | huaqinlu（ID 为候选值） |
| Website | https://github.com/luhuaqin/linesprout |
| Email | huaqinlu69@gmail.com |
| Name | LineSprout - AI Completion |
| Plugin ID | dev.linesprout.inline |
| Version | 0.1.4 |
| Business model | Free。插件本身免费，用户需自行安装本机 Codex，并使用个人账号可用的 Codex 额度 |
| License | MIT，附带的 LICENSE 为完整文本 |
| Tags | 优先选择与 Code Completion、AI 相关的可用标签，按市场实际选项填写 |
| Channel | 公开首发用默认渠道，公开时不勾 Hidden。需要限制可见性时先检查渠道和隐藏选项 |
| Advertising | 当前插件无广告、无推广链接 |
| Support | huaqinlu69@gmail.com |

以下是**待公开后验证的拟用链接**。仓库首页有 VS Code 代码，需单独确认 IDEA 子目录可访问。

- Source code — https://github.com/luhuaqin/linesprout/tree/feature/jetbrains-inline/jetbrains
- License — https://github.com/luhuaqin/linesprout/blob/feature/jetbrains-inline/LICENSE
- Privacy policy — https://github.com/luhuaqin/linesprout/blob/feature/jetbrains-inline/jetbrains/PRIVACY.md
- Change log — https://github.com/luhuaqin/linesprout/blob/feature/jetbrains-inline/jetbrains/CHANGELOG.md

插件清单中已内置英文在前的双语介绍、更新说明和 40×40 SVG。表单如需单独填写，可复制资料目录下的 description.html 和 change-notes.html 的源文本。三张 1600×1000 PNG 按序上传。首图使用模拟模型返回和实际编辑器显示，第二张为隔离设置面板，第三张是根据真实命令制作的双语对照图。它们不包含私人项目或账号。

## Review notes

This independent plugin requires a local native Codex executable and a ChatGPT account with available Codex quota. It does not bundle Codex or an account. Settings → Tools → LineSprout supports a manual executable path. Open a trusted project, click 登录 ChatGPT 账号 (Sign in), review the consent prompt, then complete browser sign-in. Declining leaves suggestions off. To test completion, type a field declaration in a sample Java file and pause or press Ctrl+Alt+Space. Use Control+Option+Space on macOS. The UI is primarily Chinese. See the command guide in the media assets.

Codex sends limited editor context to OpenAI after consent. There is no developer proxy or separate telemetry service. To stop suggestions, click 撤回授权 (Withdraw) in settings. To remove the login, use Tools → LineSprout → 退出登录 (Sign out). The privacy policy is bundled and available offline.

## 发布与更新

核对预览、联系方式、外链、许可和公开范围，再由账号所有者提交。上传后仍需等待自动检查和人工审核。更新版本沿用同一插件 ID 和 Vendor，递增版本号后上传到原条目。每次重新构建后都要重新签名、验签和执行 Plugin Verifier。

## 本机复现

使用 Windows、PowerShell 7.2+、Python 3.10+、JDK 17+（含 java 和 keytool）。在仓库根目录执行，按本机情况替换 IDEA 和基线 SDK 目录。

```powershell
python jetbrains/build.py --ide-home jetbrains/.local/sdk-2025.3-core --compiler-ide "C:/Program Files/JetBrains/IntelliJ IDEA 2026.1.4"
python jetbrains/smoke.py --ide-home "C:/Program Files/JetBrains/IntelliJ IDEA 2026.1.4" --media
./jetbrains/release/sign.ps1
java -jar jetbrains/.local/zip-signer-0.1.45.jar verify -in jetbrains/build/marketplace/0.1.4/linesprout-jetbrains-0.1.4-signed.zip -cert jetbrains/build/marketplace/0.1.4/author.crt
```

本次已生成作者自签名证书。仅首次建立全新签名身份时使用 `-CreateKey`。私钥库位于 `%LOCALAPPDATA%\LineSprout\signing`，口令用当前 Windows 用户的 DPAPI 保护。不要提交、公开或发送这两个文件。仅复制该目录不能保证跨电脑恢复，换机或重装前应安排独立安全备份。签名脚本只对已经过测试且哈希匹配的构建签名，不上传到任何服务。

参考 [首次上传](https://plugins.jetbrains.com/docs/marketplace/uploading-a-new-plugin.html) · [审核规范](https://plugins.jetbrains.com/docs/marketplace/jetbrains-marketplace-approval-guidelines.html) · [开发者身份](https://plugins.jetbrains.com/docs/marketplace/trader-status.html) · [插件签名](https://plugins.jetbrains.com/docs/intellij/plugin-signing.html)。
