# Codex Inline 扩展执行方案

> 当前进度：**P0 macOS 兼容实现及 0.1.4 三平台打包完成，待 Mac 真机及发布验收**（不代表 W0 体验已验收）  
> 更新：2026-12-10

## 独立目录迁移

用户要求插件不再放在 NestJS 项目内。目标根目录为 `D:/self/linesprout`，与 `D:/self/nest_project` 同级；原目录为 `D:/self/nest_project/tools/codex-inline`。整体迁移源码、依赖、测试、发布包和本地开发数据，不迁移或修改 VS Code globalStorage 登录数据。插件目录未被父仓库跟踪，父项目未发现对它的引用。后续命令均在新根目录执行；交接入口为 `D:/self/linesprout/docs/handoff.md`。迁移后的验证结果见本节后续记录。

## 目标和边界

创建独立 VS Code 扩展，经本地 Codex App Server 使用 ChatGPT 登录，提供灰色行内补全和 Tab 接受。无需 API Key；仅允许 ChatGPT 身份，禁止自动退回 API 计费。现有 NestJS 业务及用户未提交修改不动。

## 进度

### P0 补充：macOS 兼容（2026-12-10 用户明确要求直接实施）

方案：保持同一 huaqinlu.linesprout ID，版本升级 0.1.4；发布 win32-x64、darwin-arm64、darwin-x64 三个定向包。补齐 Mac 原生 Codex 架构/执行权限校验、GUI PATH 和 npm 包发现、快捷键提示与文档。保持既有账号隔离与补全行为，不安装、不上传、不改用户环境。

- [x] 实现：Mac 程序发现、架构校验、跨平台提示及针对性测试。
- [x] 实现：三平台打包、校验、发布材料和使用说明。
- [ ] 用户侧验收：Mac 真机登录、自动/手动建议、Tab/Esc、退出及额度检查。
- [ ] 本步结束：用户确认兼容体验通过。

约束：当前只有 Windows 执行环境，Mac 行为可用文件系统和 Mach-O 样本模拟测试，但不能代替 macOS 真机运行。若本轮完成代码与包检查，交付可安装的 Mac 预览包并明确真机验收待完成；不因原 W0 性能问题宣称性能达标。

实现与验证记录：Mac 原生程序校验支持 arm64、x64 及 Universal Mach-O，检查执行权限，不运行 npm JavaScript 入口；优先官方扩展 bin，补充 PATH、用户 .local/bin、Homebrew 目录和 npm 可选原生包。Mac 快捷键改为 Control+Option+Space。未添加运行时依赖、未改登录数据，也未自动修改可执行文件权限。

31/31 测试通过，其中新增 9 项覆盖双架构、错误架构/脚本/路径、执行权限、Dock PATH、npm 链接、Windows 回归和 Universal 二进制头。Windows 沙箱限制临时目录 realpath，首次测试 EPERM；经授权在沙箱外重跑后全部通过，不是 Mac 真机验证。官方 vsce 三平台打包与 14 文件白名单、清单平台/版本/发布者、许可/图标及密钥路径扫描均通过。

当前交付：`artifacts/linesprout-0.1.4-{win32-x64,darwin-arm64,darwin-x64}.vsix`，每包附报告和 SHA-256；`artifacts/linesprout-0.1.4-release-kit.zip` 包含全部三包及说明。上传同一 huaqinlu.linesprout 条目的三个平台包后，市场才能为两个 Mac 架构分发对应预发布版。旧 0.1.3 仅 Windows 包保留作历史，当前应使用 0.1.4。`docs/PUBLISHING.md` 已更新；尚未公开上传。

### P0：LineSprout 预览版发布准备（用户新增明确授权）

范围：命名、市场清单、MIT 许可、隐私和支持文档、图标、官方工具打包、包内容检查。当前不注册发布者、不上传市场、不推送仓库、不替换用户正在使用的本地扩展。

已确认：用户选择 MIT；2026-12-10 用户提供实际 Publisher ID `huaqinlu`，取代原候选 `luhuaqin`；尚未通过市场管理页独立核验归属。品牌为 LineSprout（续芽），初步网络搜索未发现同名扩展，最终以市场校验为准。首发只打包已验证的 Windows x64 平台预览版。

- [x] 实现：补齐品牌、市场元数据和发布文档。
- [x] 实现：图标、官方 vsce 打包及包含内容校验、测试。
- [ ] 用户侧验收：审阅名称、介绍、许可与发布包。
- [x] 外部步骤：用户提供实际 Publisher ID huaqinlu，清单与文档已同步。
- [ ] 本步结束：用户确认准备物可用。公开上传需后续明确执行。

P0 实现记录：版本 0.1.3，扩展 ID `huaqinlu.linesprout`；新增原创 256px PNG 图标、MIT、用户 README、CHANGELOG、PRIVACY、SUPPORT 及 `docs/PUBLISHING.md`。界面改为 LineSprout，保留 `codexInline.*` 配置与命令；新增退出登录命令，通过专用 App Server 的 account/logout 清理登录并终止连接。作者与 MIT 署名继续保留 luhuaqin，不受 Publisher ID 变化影响。

验证：22/22 自动测试通过，含退出登录后停止自动建议及后端退出协议。官方 `@vscode/vsce@4.1.1` 打包成功，14 个包内文件精确白名单、Windows x64、预发布、许可/图标资源、疑似密钥及开发路径扫描通过；图标已目视检查。未重新执行曾被更新锁阻止的真实 Extension Host 测试，未安装新 ID 版本或动用用户现有登录。

产物：`artifacts/linesprout-0.1.3-win32-x64.vsix`（约 29 KB），旁附 `.vsix.sha256` 与 `.report.json`；发布材料合集 `artifacts/linesprout-0.1.3-release-kit.zip`。本次覆盖同名旧候选包，SHA-256 以重新生成的校验文件为准。可通过 `npm run package` 重新测试、打包和审查，再运行 `python scripts/release-kit.py` 更新材料合集。

尚未完成：市场管理页归属核验、用户对名称及资料的审阅、新 ID 的实际安装体验验收、公开上传。Publisher 已按用户提供的 huaqinlu 更新；之前下载的旧候选包不能继续使用。

### W0：可安装原型

代码实现：
- [x] 独立扩展、原生行内建议、手动触发、自动触发开关与状态栏。
- [x] App Server 协议、登录检查、模型选择、超时取消、过期结果丢弃。
- [x] 限定上下文、敏感文件过滤、关闭执行工具并拒绝工具审批、隔离临时会话。
- [x] 协议与补全逻辑测试、真实协议连接验证、VSIX 打包及使用文档。

用户侧验收：
- [x] 扩展在用户 VS Code 加载，账号检查通过（用户已登录，日志记录真实模型返回）。
- [ ] TypeScript 文件中出现灰色建议，Tab 接受、Esc 关闭。
- [ ] 连续输入时旧建议不出现；自动补全开关有效。
- [ ] 用户确认速度、质量和额度消耗可接受。

当前反馈：用户已确认“现在有了”，展示问题改善；速度与质量未通过验收，仍在 W0。实际日志请求约 3–8 秒，连续输入出现频繁 App Server 重连。先修复取消时销毁进程的问题，减小自动生成长度并补充同文件上下文，验证后再提测；不进入 W1。

步骤结束：
- [ ] 用户明确验收通过。

### W1：按验收反馈优化（尚未开始）

- [ ] 代码实现：根据实测再决定缓存、上下文或触发策略改进。
- [ ] 用户侧验收：用户复测改动。
- [ ] 步骤结束：用户明确验收通过。

## 约束与风险

- 遵守用户 AGENTS.md：代码完成不等于步骤结束，W0 未验收不得开始 W1。
- App Server 是实验协议；以本机程序生成的 schema 和官方文档为准。
- 不保证专用补全产品的低延迟；频繁补全会使用 Codex 账号额度。
- 仅发送当前文档光标附近片段；不记录源代码、凭据、完整模型返回到日志。
- 不替用户安装、启用第三方补全插件，不修改它们的设置。
- 本机已有多个 Codex 扩展版本，优先发现正在运行的扩展所附可执行文件。
- 已验证本机 `codex-cli 0.174.0-alpha.17`。该版本虽然 schema 仍列出 `untrusted`，实际已不支持；已改为 `on-request`，客户端对工具审批一律拒绝。
- 原型使用独立登录目录，不复用/复制官方扩展凭据。因此用户要通过“Codex Inline: 登录 ChatGPT 账号”完成一次登录；身份不是 ChatGPT 时不会开始补全请求。
- 0.1.2 优先通过 turn/interrupt 取消当前生成，并等待结束通知；1 秒未确认才结束专用进程。真实请求已验证取消后复用同一连接；已产生的用量不保证退回。
- 用户已完成真实登录；输出日志记录 `补全 6060ms；356 字符；模型 gpt-6.2-sol`，证明至少一次生成返回。用户仍报告没有可见建议，不能认定展示和 Tab 接受已通过。

## 验证与交接

已完成验证：

- `node --test test/*.test.js`：15/15 通过。覆盖协议分包、乱序、错误脱敏、超时、进程关闭、拒绝工具审批、API 身份拒绝、上下文限制、后缀去重、编辑取消和过期结果、并发防抖、敏感文件/不可信工作区。
- `node scripts/smoke.js <本机 Codex 原生程序>`：initialize、account/read 成功；未登录账号被正确阻止生成。
- 真实 `thread/start` / `thread/unsubscribe` 成功：ephemeral=true、sandbox=readOnly、instructionSources=0；未调用真实模型生成。
- `python scripts/package.py`：生成且校验白名单 VSIX，无测试数据、认证文件或依赖目录。
- 获得系统授权后执行 VS Code CLI 安装：返回 `Extension 'codex-account-inline-0.1.0.vsix' was successfully installed.`。

0.1.1 修复：

- 旧版在 IntelliSense 候选框存在时直接返回空结果；手动命令现在先隐藏候选框、在独立请求中生成，最后通过原生 provider 的缓存立即展示。
- 其他文档的变更和光标位置未变化的选择事件，不再取消当前补全。
- 手动命令记录触发及请求展示日志，空上下文、空返回等情况显示提示。
- 回归测试 17/17 通过，包含手动触发/缓存展示和无关编辑不取消两项新测试。
- 0.1.1 VSIX 已重新打包并通过 VS Code CLI 安装成功；现有账号登录目录未改动。
- 新增 `test/host/index.js` 和 `scripts/test-host.js`，用独立配置测试真实 VS Code 原生建议接受。实际启动被 VS Code 后台更新锁阻止：`Code is currently being updated`。此项尚未通过，不能当作真实编辑器展示验证。

0.1.2 体验修复：

- 用户确认建议已出现，但“不智能”指没有实时理解编辑意图；速度和质量仍未验收。
- 日志显示大量 App Server 重连：旧版取消时销毁进程。现改为 turn/interrupt 保持进程，仅确认超时才终止。
- 自动触发默认等待从 1200ms 降为 400ms，最短间隔从 3000ms 降为 1000ms；显式用户设置不强制覆盖。自动最多生成 3 行，手动仍最多 8 行。
- 同文件上下文增加文件开头导入/声明、最近 45 秒最多 3 次编辑（每次最多 160 字符），合计仍受 6000 字符预算限制。沿着已有建议输入时复用剩余建议。
- 20/20 自动测试通过，包括真实取消请求的协议模拟、无确认时终止兜底、编辑历史隔离/过期/字符预算、输入一致时缓存推进。
- 用户授权短样例实测：gpt-6.2-sol 3380/4335ms；gpt-6-luna 3103/3182ms，简单样例均返回预期逻辑。未自动更换模型。
- 真实中断联调通过：中断后 App Server 保持存活；下一次生成使用同一连接，耗时 3792ms，按最近编辑将返回 name 改为 email。仅一个合成编辑意图样例，不能等同真实业务质量已达标。
- 原始测量保存在 `.local/benchmark-before.json`、`.local/check-interrupt.json`。测试脚本仅发送合成代码，不发送用户项目源码。
- 0.1.2 VSIX 已通过 VS Code CLI 安装成功，等待用户重载并复测；保留原账号和设置。

历史产物：`artifacts/codex-account-inline-0.1.2.vsix`（相对插件根目录），扩展 ID：`local-dev.codex-account-inline`。源代码在 `src/`，说明在 `README.md`。父项目原有修改未动。

下一步：
1. 在 Mac 上用对应架构的 0.1.4 VSIX 和本机 Codex 验证登录、Control+Option+Space、自动建议、Tab/Esc、取消与退出。Windows 测试通过不等于 Mac 真机验收。
2. 用户审阅发布资料并确认 Publisher huaqinlu；使用 0.1.4 三个平台包，操作见 docs/PUBLISHING.md。试用时禁用旧 local-dev 原型，不复制认证文件。
3. 用户明确要求公开上传后才执行发布；在同一扩展条目上传三个包。W0 的性能体验仍待验收，不进入 W1，不把兼容代码或发布材料完成当作性能达标。

下一会话开场白：

> 按 D:/self/linesprout/docs/handoff.md 继续，工作目录使用 D:/self/linesprout，插件已从 NestJS 项目中独立迁出。用户要求 Mac 可从市场安装使用；已实现 LineSprout 0.1.4 的 macOS 原生程序发现、双架构/权限校验、npm 原生包发现和 Control+Option+Space 快捷键。31 项自动测试通过，Windows x64、Mac arm64、Mac x64 三个 VSIX 及 release-kit 已生成并审核，Publisher huaqinlu，MIT 署名仍 luhuaqin。当前仅 Windows 环境，Mac 真机登录/补全验收未做，不能宣称已实测可用。下一步先 Mac 试用，再按 docs/PUBLISHING.md 和用户后续明确授权上传同一条目的三个包。尚未公开发布或替换旧插件；W0 速度/意图理解仍未验收，不复制认证 token，不改 NestJS 业务。

迁移验证（2026-12-10）：目录已整体移动到 D:/self/linesprout，原目录不存在，迁移前后 package.json SHA-256 一致。在新目录完成 31 项自动测试、三平台官方打包与 VSIX 审查，并重新生成 0.1.4 发布材料合集。源码、依赖和发布脚本可在新目录工作；未修改父 NestJS 业务、安装中的扩展或账号登录。
