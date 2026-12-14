# 参与 LineSprout 开发

从 [仓库首页](../README.md) 选择目标编辑器。`master` 同时维护两个插件。以下各节命令均从仓库根目录开始执行。

| 模块 | 源码 | 测试 | 版本来源 |
| --- | --- | --- | --- |
| VS Code | [vscode/src](../vscode/src/) · [设置界面](../vscode/media/) | [vscode/test](../vscode/test/) | [package.json](../vscode/package.json) |
| IntelliJ IDEA | [jetbrains/src/main](../jetbrains/src/main/) | [jetbrains/src/test](../jetbrains/src/test/) | [plugin.xml](../jetbrains/src/main/resources/META-INF/plugin.xml) |

## VS Code

准备 Node.js 22 或更高版本、npm 和 Python 3。请确保命令行能找到 `python`。切换到扩展目录后安装锁定依赖，运行测试并打包。

```powershell
cd vscode
npm ci --ignore-scripts
npm run package
```

`npm run package` 包含元数据检查、单元测试、三平台打包和 VSIX 内容校验。只运行单元测试可在 `vscode/` 下执行 `npm test`。要验证编辑器集成，可在同一目录运行以下命令，将路径换成本机 VS Code 可执行文件。

```powershell
node scripts/test-host.js "$env:LOCALAPPDATA\Programs\Microsoft VS Code\Code.exe"
```

`vscode/artifacts/` 下的 `win32-x64`、`darwin-arm64`、`darwin-x64` 三个 VSIX 对应不同架构。`python scripts/release-kit.py` 可汇总本地发布资料。详见[发布指南](../vscode/docs/PUBLISHING.md)。扩展包内的 [MIT 许可证](../vscode/LICENSE) 与[仓库许可证](../LICENSE)应保持一致。

## IntelliJ IDEA

准备 Python 3 和带有 JBR、Kotlin 编译器的本地 IDEA。示例使用 Windows 路径，其他环境替换为实际安装目录。使用完整仓库构建，脚本会读取根目录的 `LICENSE`。

```powershell
$ide = "C:/Program Files/JetBrains/IntelliJ IDEA 2026.1.4"
python jetbrains/build.py --ide-home "$ide"
python jetbrains/smoke.py --ide-home "$ide"
```

第一条 Python 命令编译并测试插件，在 `jetbrains/build/distributions/` 生成本地安装 ZIP。第二条在隔离的 IDE 配置中检查设置、授权和行内建议。正式发布前还需按 [IDEA 说明](../jetbrains/README.md)核对最低 SDK 和兼容范围，并检查[发布资料](../jetbrains/release/MARKETPLACE.md)。

两个编辑器的集成测试都使用模拟账号或后端。涉及登录、补全或快捷键的改动还应在目标系统上用可公开的示例项目验证。

## 分支、提交与版本

- 从 `master` 创建短期分支，名称包含编辑器与任务，例如 `feature/vscode-settings`、`fix/jetbrains-login`。合并后回到 `master` 开展下一项工作。
- 分开提交两个插件的变更，例如 `fix(vscode): 修复登录状态刷新` 和 `fix(jetbrains): 修复手动触发`。只暂存需要的文件，提交前用 `git diff --cached --stat` 核对范围。公共说明单独提交。
- 只有需要发布的插件更新版本、变更记录与标签。标签格式为 `vscode-vX.Y.Z` 或 `jetbrains-vX.Y.Z`。每个标签指向当时的完整仓库快照。
- 保留 `feature/jetbrains-inline`。IDEA 0.1.4 送审资料引用了该分支的[源码](https://github.com/luhuaqin/linesprout/tree/feature/jetbrains-inline/jetbrains)、[隐私政策](https://github.com/luhuaqin/linesprout/blob/feature/jetbrains-inline/jetbrains/PRIVACY.md)、[变更记录](https://github.com/luhuaqin/linesprout/blob/feature/jetbrains-inline/jetbrains/CHANGELOG.md)和[许可证](https://github.com/luhuaqin/linesprout/blob/feature/jetbrains-inline/LICENSE)。后续开发从 `master` 开始。
- 本地登录信息、签名密钥、SDK、构建产物及交接记录请留在本机。反馈问题时移除个人信息、项目路径、登录地址和令牌。

### 历史版本

目录整理前的标签保留原有路径。查看旧版 VS Code 时，`package.json` 位于对应快照的根目录。

| 编辑器 | 版本快照 | 当时的插件目录 |
| --- | --- | --- |
| VS Code | [0.1.4](https://github.com/luhuaqin/linesprout/tree/vscode-v0.1.4) · [0.1.5](https://github.com/luhuaqin/linesprout/tree/vscode-v0.1.5) · [0.1.6](https://github.com/luhuaqin/linesprout/tree/vscode-v0.1.6) | 仓库根目录 |
| IntelliJ IDEA | [0.1.4](https://github.com/luhuaqin/linesprout/tree/jetbrains-v0.1.4/jetbrains) | `jetbrains/` |
