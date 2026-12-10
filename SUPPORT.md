# LineSprout 支持

发布后可在本扩展的 VS Code Marketplace 页面使用 **Q & A** 提问。尚未发布的本地预览版通过提供安装包的渠道反馈。个人项目按可用时间维护，不提供响应时限承诺。

反馈请包含：

- LineSprout、VS Code 和 Codex 版本，以及操作系统和架构。
- 使用的语言、模型、自动或手动触发方式。
- 能公开分享的最小复现步骤、期望结果和实际结果。
- `LineSprout: 查看日志` 中相关的脱敏错误与耗时。

不要上传账号凭据、`auth.json`、完整 globalStorage、访问令牌或未获准公开的业务代码。若怀疑泄露了凭据，请先通过对应账号服务处置，勿在公开 Q & A 中粘贴秘密。

常见排查：确认工作区可信、`editor.inlineSuggest.enabled` 开启、已通过本扩展登录且账号有可用 Codex 额度；确认没有同时启用旧版 Codex Account Inline。必要时运行检查连接或重启补全服务命令。
