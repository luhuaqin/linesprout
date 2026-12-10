# LineSprout 隐私说明

更新日期：2026-12-10。适用于 0.1.4 预览版。

## 数据流向

LineSprout 通过本机 Codex App Server 向 OpenAI 请求代码建议。扩展作者没有接收代码的服务器，也未添加遥测或分析服务。模型服务的数据处理适用你的账号设置、服务条款及 [OpenAI 隐私政策](https://openai.com/policies/privacy-policy/)。本扩展不能保证服务端不保存数据或不用于训练。

## 发送的内容

请求包括当前文件的语言、文件名、光标前后片段、文件开头的有限片段，以及当前文件最近 45 秒最多 3 次编辑的插入文本（每次最多 160 字符）。这些源码片段合计受 `codexInline.maxContextChars` 限制，默认 6000 字符；指令和格式说明另计。提示中的文件名使用基本名称，不包含项目绝对路径。

扩展不扫描整个仓库，也不主动读取其他文件作为上下文。它排除常见环境变量、私钥和凭据文件名；这是文件名过滤，并不能检测普通源码中嵌入的全部秘密。自动补全默认开启，登录后停顿输入可能发送请求。关闭 `codexInline.automatic` 后仅手动触发。

## 本地存储与登录

登录在官方认证网页完成。Codex 使用该扩展专用的 VS Code globalStorage 下的 `codex-home`，不会复制官方 Codex 扩展的登录文件。当前凭据存储配置为 `file`，可能写入 `auth.json`；这是本地凭据文件，不应视为操作系统密钥库加密存储。

标准 Windows 安装中，Publisher 为 `huaqinlu`，目录通常为 `%APPDATA%\Code\User\globalStorage\huaqinlu.linesprout\codex-home`。不同 VS Code 发行版、用户数据目录或 Publisher 会改变此路径。请勿分享该目录。

标准 macOS 安装中，对应目录通常为 `~/Library/Application Support/Code/User/globalStorage/huaqinlu.linesprout/codex-home`；VS Code Insiders、自定义用户数据目录或不同配置可能改变实际位置。

近期编辑和补全缓存仅存在扩展进程内存。LineSprout 的输出日志记录状态、错误、延迟、模型和字符数，不主动写入源代码、完整补全或凭据。本机 Codex 自身可能另有诊断或缓存文件；本说明不承诺第三方程序不会持久化数据。补全使用临时线程，关闭会话历史持久化并禁用执行工具。

## 停止与清理

可先关闭自动补全，再执行 `LineSprout: 退出登录`，由 Codex 清除该扩展登录状态。退出成功后停止专用服务并清空内存编辑记录。禁用或卸载扩展会停止运行，但 VS Code 可能保留 globalStorage；如需清理残留，可关闭 VS Code 后手动删除该扩展专属目录。不要删除其他扩展或共享 Codex 目录。

本地退出或删除目录不等于删除 OpenAI 服务端数据；服务端数据权利请通过 OpenAI 提供的渠道处理。
