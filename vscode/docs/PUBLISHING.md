# LineSprout 发布指南

更新日期：2026-12-14。用户已提供实际 Publisher ID `huaqinlu`，已据此重打包；**没有上传 Marketplace**。

本次为已有扩展更新。请在 `huaqinlu.linesprout` 原条目分别上传三个正式版 VSIX。升级验收时先检查授权前不请求、授权后恢复账号、原生设置双向同步与工作区覆盖，再验证自动和手动建议、Tab/Esc、撤回与退出。升级前请保留 0.1.5，升级后确认既有授权仍有效。验证浏览器登录后能恢复连接，取消时不继续登录。

## 本次上架信息

| 项目 | 内容 |
| --- | --- |
| 品牌 | LineSprout（中文别名：续芽） |
| 显示名称 | LineSprout — AI Inline Completion |
| 扩展名称 | `linesprout` |
| 版本 | `0.1.6`，正式版 |
| 目标平台 | `win32-x64`、`darwin-arm64`、`darwin-x64` |
| Publisher | `huaqinlu`（用户提供，未通过管理页独立核验归属） |
| 组合 ID | `huaqinlu.linesprout` |
| 许可 | MIT，署名 luhuaqin |
| 图标 | `media/icon.png`，256 × 256 PNG，原创代码行与新芽图形 |
| 分类 | Programming Languages、Machine Learning |
| 支持渠道 | 发布后 Marketplace 的 Q & A |

简介：使用自己的 ChatGPT 账号，通过本机 Codex 获得行内代码建议。支持近期编辑上下文与 Tab 接受。第三方扩展。

完整市场介绍来自根目录 README.md，更新记录来自 CHANGELOG.md。MIT、隐私与支持说明已包含在 VSIX 中。没有填写尚不存在的项目网站或公开源码仓库，也没有将父 NestJS 项目的仓库当作本扩展主页。初步名称搜索未发现同名扩展，最终可用性仍由 Marketplace 校验。

## 注册 Publisher

1. 打开 [Marketplace 发布者管理页](https://marketplace.visualstudio.com/manage)，使用自己的 Microsoft 账号登录。
2. 选择已创建的 Publisher `huaqinlu`，确认这是 Publisher ID，而不只是显示名称。
3. 本次 VSIX 已匹配 `huaqinlu`。请使用重新生成的文件，不要上传之前下载的 `luhuaqin` 候选包；如果再次更换 ID，先按下节重打包。

无需为了首次手工上传配置自动发布凭据。不要把登录密码、令牌或验证码写入项目文件。

## 重建安装包

开发环境需要 Node.js 22 或更高版本（vsce 要求）、npm 和 Python 3。图标已生成；只有重新绘制图标时才需要 Pillow。

在本扩展目录运行：

```powershell
npm ci --ignore-scripts
npm run package
python scripts/release-kit.py
```

若注册的 Publisher ID 不同，先执行下面命令，把 `actual-publisher-id` 换成真实 ID：

```powershell
npm pkg set publisher=actual-publisher-id
npm install --package-lock-only --ignore-scripts
npm run package
```

隐私说明中的路径已使用 `huaqinlu`，实际路径随扩展 ID 改变。作者和 MIT 署名仍为 `luhuaqin`，与 Publisher ID 是独立字段，无需因注册 ID 不同而修改。若需要修改作者署名，请同时核对 package.json 和 LICENSE。

`npm run package` 检查元数据、执行自动测试、使用固定版本的官方 `@vscode/vsce` 打包，再校验 VSIX 白名单、目标平台、正式版标记（无 Preview 和 PreRelease）、许可和图标，扫描疑似密钥及开发机路径。输出：

- `artifacts/linesprout-0.1.6-win32-x64.vsix`：Windows x64 上传文件。
- `artifacts/linesprout-0.1.6-darwin-arm64.vsix`：Apple 芯片 Mac 上传文件。
- `artifacts/linesprout-0.1.6-darwin-x64.vsix`：Intel Mac 上传文件。
- 同名 `.vsix.sha256`：SHA-256 校验值。
- 同名 `.report.json`：实际包内文件及审查结果。

`python scripts/release-kit.py` 将三份 VSIX、对应校验文件及用户文档汇总为 `artifacts/linesprout-0.1.6-release-kit.zip`。上传 Marketplace 的是其中三个 VSIX，不是 ZIP。

包内仅包含运行代码、清单、图标与用户文档。测试、node_modules、.local、交接记录、缓存和登录数据均排除。旧 `python scripts/package.py` 入口也已转交官方打包流程。

## 上传前验收

可在独立 VS Code 配置中通过“Extensions: Install from VSIX”安装本次文件。若在现有配置试用，先禁用旧 **Codex Account Inline**，避免共用命令冲突；新扩展 ID 要重新登录，不复制旧凭据。

- 在可信 `.ts` 文件中登录、检查连接、手动触发建议，确认 Tab 接受及 Esc 关闭。
- 检查自动补全开关、连续输入取消旧建议、退出后不再自动发送请求。
- 确认速度、建议质量和账号额度消耗可以接受。

Mac 需额外确认：用匹配 VS Code 架构的 VSIX 和 Codex，执行 Control+Option+Space、Tab/Esc、浏览器登录及退出。Apple 芯片和 Intel 的程序发现及二进制头样本已自动测试；当前构建环境是 Windows，尚未做 Mac 真机运行验证。包内没有需要执行权限的捆绑原生文件，因此从 Windows 打包不会丢失 Codex 执行位；Codex 由用户在 Mac 本机安装。

单元测试和包检查不能替代上述实际体验验收。0.1.6 已在隔离 Windows VS Code 宿主中，用模拟账号验证设置读写与手动建议的原生接受，未使用真实账号请求模型。补全速度和建议质量仍受网络、上下文和模型影响。

## 手工发布

确认发布者与实际测试结果后，通过已有扩展的更新入口分次上传三个平台包。检查每个平台均显示 0.1.6 正式版，等待校验与索引刷新。

三个包的 Publisher、name 和 version 相同，TargetPlatform 不同。仅上传 Windows 包仍不能让 Mac 安装；两个 Mac 平台包也上传后，Mac 用户可在 VS Code 市场直接安装匹配版本。这种同版本不同平台的发布是正常用法，不属于替换同平台的已发布版本。依据：[平台定向扩展](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#platform-specific-extensions)。

后续更新增加 package.json 的版本号，再打包并在原扩展条目上传；保持 Publisher ID 和扩展名称不变，否则会成为另一扩展。不要通过重复上传相同版本来替换已发布内容。

本次未注册账号、未上传、未自动安装新扩展、未推送 Git 仓库。将来如需 CI 自动发布，可按官方文档配置 Trusted Publishing / OIDC；首次网页上传不需要先做此项。

官方依据：[发布扩展](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)、[扩展清单字段](https://code.visualstudio.com/api/references/extension-manifest)。
