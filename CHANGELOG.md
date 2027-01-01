# Changelog

## 3.1.0

**主题：适配 DSH 0.4.0-rc.2，收敛侧边卡片布局。**

- **0.4.x 子代理流归属更稳**：事件里的 Agent 现在按 `session.header.id`、`session.id`、`agent.id` 依次匹配。即使托管激活不再暴露 `localAgent`，流式文本和错误诊断也不会退化成空答案。
- **卡片布局**：长答案支持更可靠的断行，操作栏在窄栏中自动换行并保持可见，流式卡片有轻量状态边框，触屏和减少动态效果偏好得到更好的支持。
- **兼容矩阵**：将 npm 最新 `@deepseek-ai/dsh@0.4.0-rc.2` 纳入门禁探针，并新增回归覆盖 `session.header.id` 事件归属。

## 3.0.9

**主题：修复 2026-12-27 实测报告（3.0.8 × DSH 0.4.0-rc.1）的阻断项与三项残留——engines 放行 0.4.0 代际、兼容矩阵纳入 0.3.0-rc.5/0.4.0-rc.1、`subagentToolFilter` 误报、better-sidebar 约 200 ms 焦点闪烁。无新依赖、不改宿主。**

### 修复

- **P1 · 0.4.0-rc.1 整包被跳过**：`engines.dsh` 追加 `|| >=0.4.0-0 <0.5.0-0`。`<0.4.0-0` 在 SemVer 里排除 0.4.0 的所有预发布（`0.4.0-0 < 0.4.0-rc.1 < 0.4.0`），所以 3.0.8 在桌面端 0.4.0-rc.1 上既不能安装也不挂载。版本号三处同步：`package.json` / `index.js` `PLUGIN_VERSION` / `client.js` `CLIENT_VERSION` → **3.0.9**。
- **P2 · 矩阵与闸门盲区**：`tools/compat-probe.mjs` 的 `VERSIONS` 增加 `0.3.0-rc.5`、`0.4.0-rc.1`（均作为 gate，不再漏掉引擎已放行或真实宿主正在跑的代际）；`test/verify.mjs` 同步 engines 期望串、floor 白名单与矩阵版本断言。
- **P3 · `subagentToolFilter` 误报**：该行改为读 `@deepseek-ai/dsh-subagent` 中真实 provider 能力字面量 `toolFilter: true`（新增 `providerToolFilter` / `providerPersona` 标记），0.4.0-rc.1 与 0.3.0-rc.5 均正确显示 ❌；`providerCaps` 行改读 `subagentCapabilities`（只表示能力对象存在）。插件运行时仍按 provider 实际能力降级，不改行为。
- **P3 · 焦点瞬时闪烁**：`holdRailFocus` 订阅 `controller.openTabs`（`任务管理` tab 新增时立即同步夺回焦点），并把兜底轮询从 250 ms 缩到 50 ms；守卫在卡片关闭/替换、切会话、2 s 到期、插件 dispose 时清定时器并取消订阅。`surfaces.native.open()` / `surfaces.better.open()` 的调用方不变。

### 测试

- `test/verify.mjs` 引擎/矩阵断言更新；`test/contract-test.mjs` 焦点守卫用例覆盖：inventory 更新立即重激活、无 inventory 更新的纯焦点切换在 150 ms 内被 50 ms 兜底轮询夺回、卡片关闭后停止并取消订阅。
- `verify` **97** / `contract` **1646** / `smoke` **494** 全部 0 failed；`gen-locale --check` 通过；`node tools/compat-probe.mjs 0.3.0-rc.5 0.4.0-rc.1 --require` exit 0（`subagentToolFilter` 两版均 ❌、`toolRegistry` 仍为 advisory ❌）。

### 隔离实测（2026-12-27，独立 `DSH_HOME`，`dsh web` 0.4.0-rc.1 + `dsh-better-sidebar@0.36.0` + Chromium，工作区 3.0.9，**不需要放宽 engines**）

- 安装：`dsh plugin --profile web add link:D:/Users/34332/AI/dsh-sidecard-ask` 直接通过；`/ping` → `3.0.9`；`/diag` 正常；无 cookie `/state` → 401。
- `sideSurface:"auto"`（better-sidebar）与强制 `native-rightbar` 各做两次追问（`mango`、`banana`）：提交后 25–30 ms 采样 3 s，`foreignSamples=0`、`cardHiddenSamples=0`、`active` 始终是「追问」；首次「任务管理」tab 分别在 +502 ms（auto）/ +513 ms（native）出现但未夺走焦点；第二次任务页已存在同样 0 次；卡片完成，无 console 错误。
- 刷新后仍无「追问」孤儿 tab（右栏只剩「任务管理」）。
- 证据：`2026-12-27/dsh-latest-compat-bugcheck/outputs/evidence/fix-3.0.9/`（`verify-309-auto.json` / `verify-309-native-rightbar.json` 及截图）。

## 3.0.8

**主题：修复 2026-12-24 实测报告（3.0.7 × DSH 0.3.0-rc.5）的 P1「任务管理 tab 抢走追问卡片焦点」与 P2「刷新后右栏残留『该卡片已关闭』孤儿 tab」。无新依赖、不改宿主。**

### 修复

- **P1 · 原生右侧栏 / better-sidebar 镜像栏：新追问的卡片被同会话的「任务管理」tab 抢走焦点（3.0.0 起，rc.5 实测复现）**
  - 现象：`dsh-better-sidebar@0.36.0` 的 `autoOpenSubagent` 在检测到子代理时自动激活「任务管理」页，晚于插件 `openTab` 约半秒（实测 +400 ms 追问 tab active，+800 ms 被抢，持续 10 s+），卡片其实在流式渲染但用户看不见，要点一下「追问」tab 才出现。
  - 修复：新增 `holdRailFocus(kind, sessionId, stillWanted, reactivate)`。`surfaces.native.open()` 与 `surfaces.better.open()` 成功后，在最长 2 s 的窗口内每 250 ms 检查一次宿主公开的 `controller.active()`；若活动 tab 不是本卡 kind，就重新 `openTab`（幂等聚焦）把卡片 tab 顶回最前。卡片被关闭/替换、用户切到别的会话、窗口到期，任一条件满足立即停止；宿主没有 `active()`（旧版本）时完全不介入。
- **P2 · 刷新后右栏残留「追问」孤儿 tab，渲染「该卡片已关闭 / 关闭此页」**
  - 根因：0.3.0-rc.5 的 `sidebarRight` 把打开过的 tab 持久化到 `dsh.sidebar-right.v1.<sessionId>`，并在**会话 seat 挂载之后**才把恢复的布局灌进 `controller.openTabs`；插件注册时的那次清扫与 900 ms 重试都跑在它前面，于是晚到的孤儿行一直留着。`CardHost` 只把它画成「该卡片已关闭」。
  - 修复：`sweepOrphanRailTabs()` 改为按「是否有活卡认领」判断——`store.state.cards` 里没有 `surface` 匹配且 `open !== false` 的卡时，清单里同 kind 的行即孤儿并 `closeIn`；`CARD_KIND` 与 better-sidebar 镜像的 `CARD_KIND_BETTER` 同规则（此前 better 行刻意不扫，导致 better 栏同样残留）。并在原生适配器注册时订阅 `controller.openTabs`（若提供 `subscribe`），清单一更新就清扫；外来 kind（如「任务管理」）与活卡认领的 tab 永不触碰。
- 版本：`package.json` / `PLUGIN_VERSION` / `CLIENT_VERSION` → **3.0.8**。

### 测试

- `test/contract-test.mjs` **1631 → 1642**（+11）：焦点守卫——开卡一次 `openTab`、活动 tab 被换成 `subagent` 后 600 ms 内重新以 `CARD_KIND` 激活同一 `cardId`、卡片关闭后不再激活；晚到清单清扫——900 ms 重试之后才出现的 `CARD_KIND` 与 `CARD_KIND_BETTER` 行在 `openTabs` 更新时被关、`subagent` 行不动、活卡认领的 tab 不扫。
- `verify` 94 / `contract` 1642 / `smoke` 494 全部 0 failed；`gen-locale --check`、`fix-anchors --check` 通过。

### 说明（对上轮报告的更正）

- 上轮报告里的 **F3「better-sidebar 跨会话串页」是误判**：复核时按可见性测量，better-sidebar 0.36 的面板是按会话隔离的——会话 B 里保留的 A 卡片 DOM `visible:false`（`getBoundingClientRect().width === 0`），B 自己的追问正常出卡；A 的卡片并未显示在 B 上。无需改动，本版未改 better 的 tab 语义。

### 隔离实测（2026-12-25，独立 `DSH_HOME`，`dsh web` 0.3.0-rc.5 + `dsh-better-sidebar@0.36.0` + Chromium，工作区 3.0.8）

- `/ping` → `3.0.8`；`state.client.better`：`available:true`、`version:"0.36.0"`、21 项能力。
- **F1 · better 镜像栏（`sideSurface:"auto"`）**：选 `papaya` 追问「芒果的英文是什么？」→ 每 120 ms 采样 30 次：前 3 次（≤360 ms）`*追问`；第 4–5 次（480–600 ms）被 `任务管理` 抢走；第 6 次（720 ms）起 `*追问` 恢复并保持到采样结束（3.6 s）；卡片 `已完成`、`vis:true`、无 console 错误。**通过。**
- **F1 · 原生右栏（`sideSurface:"native-rightbar"`，better 仍安装）**：选 `papaya` 追问「荔枝的英文是什么？」→ 120/240/360 ms `*追问`；480/600 ms 被 `*任务管理` 抢走；720 ms 起 `*追问` 恢复并保持到 3600 ms；卡片 `已完成`、`vis:true`。**通过。**
- **F2 · 刷新后孤儿 tab**：两种承载面各做一轮——追问出卡（`beforeReload`：`追问*` + `任务管理`，卡片可见）→ `reload` → 等 9 s + 再等 4 s：`tabs` 只剩 `任务管理`，**无「追问」孤儿 tab**，`closedFace: []`（`[data-dsa-action="close-orphan-tab"]` 0 个），无 console 错误。**通过。**（修复前同一流程在刷新后保留「追问」tab 并渲染「该卡片已关闭 / 关闭此页」。）
- **对照**：无 better-sidebar 时原生右栏流程（rc.5 审计已测）不受影响；3.0.7 的 `send_message` 三层防线（persona 禁令 + `toolFilter` deny + `tools.guard` 硬闸门）在 rc.5 上 14 个子会话 0 次 `send_message`、0 relay，本版未触碰该逻辑。
- 证据：`2026-12-24/dsh-latest-compat-bugcheck/outputs/evidence/fix-3.0.8/`（时间线与截图）、`verify-308.json` / `verify-f2-308.json`。

## 3.0.7

**主题：修复 2026-12-21 实测报告（3.0.6 × DSH 0.3.0-rc.4）的唯一 P1——侧边卡片子代理通过 `send_message` 把答案发进主对话，导致主对话被注入「收到任务消息」并额外启动一轮主模型回复（多花 token、污染上下文）。无新依赖、不改宿主。**

### 修复

- **P1 · 侧边作答与主对话串扰（`send_message` → `agent-message/relay` → 主对话新 turn）**
  - `SIDE_PERSONA`（`index.js:366`）新增硬禁令：`Your final reply is the only answer: never call send_message or any other agent-to-agent messaging tool, and never report the answer to the parent agent.` 宿主支持 `persona` 时它作为 persona 段下发；DSH 0.3.0-rc.4 的 spawn provider 只广告 `agentOptions/agentPreset/outputSchema/depthLimit`，该句内联进 prompt，因此桌面端与网页端都生效。
  - `readonlyGuard()` 在 `sideTools === 'inherit'` 时不再返回 `undefined`：若 provider 广告 `toolFilter: true`（旧宿主 / 兼容 provider），返回 `{ deny: ['send_message'] }`（新增 `INHERIT_DENY_TOOLS`）。`startSubagent()` 下发 toolFilter 的条件从「必须有 `allow`」改为「`allow` 或 `deny` 至少一个数组」；legacy `service.start()` 面据此带上 deny 列表。0.3.0-rc.4 的 `startActivation` 面不广告、也不转发 `toolFilter`/`persona`，该形态由 persona 禁令承担。
  - **`tools.guard` 硬闸门（rc.4 上也真实生效）**：`createSideEngine()` 在插件 apply 时调用 `ctx.get('tools').guard(fn)`（宿主没有该 API 时自动跳过）。守卫只对「`exec.name ∈ INHERIT_DENY_TOOLS`（`send_message`）且 `exec.agent` 的会话 id 属于本引擎正在运行的子会话集合 `sideChildIds`」返回拒绝文案（`Agent-to-agent messaging tools are disabled for side-card answers. Put the answer in your final reply instead.`）；主对话 agent、其它 agent、其它工具一律放行。`sideChildIds` 在 `startSubagent()` 返回后加入、run 统一 `dispose` 时移除；`runRecord` 新增 `childId` 便于清理。这一层不依赖模型是否遵守 prompt，也不依赖宿主是否支持 `toolFilter`。
  - 只读模式不变：`readonly` 仍用 allow 白名单（天然不含 `send_message`）。
  - 设置页/卡片文案（zh+en）：`setSideToolsHint`、`toolGuardInherited`、`toolGuardUnavailable` 明确写出「继承会话工具，但代理间通信工具 `send_message` 已禁用」；未改 `locale/*.json` 的 54 键子集，`gen-locale --check` 仍通过。
- 版本：`package.json` / `PLUGIN_VERSION` / `CLIENT_VERSION` → **3.0.7**。

### 测试

- `test/smoke-test.mjs` **479 → 494**（+15）：默认无 `persona`/`toolFilter` 载体时内联 prompt 含禁令；广告 `toolFilter+persona` 的宿主的 inherit 请求收到 `{deny:['send_message']}` 且无 `allow`、persona 含禁令、start 事件仍报 `inherit`；`tools.guard` 收到恰一个守卫、运行中的侧边子会话调用 `send_message` 被拒且返回固定文案、主对话/其它 agent/其它工具不受影响、执行无 agent 身份时放行、run dispose 后释放子会话 id（8 条）。
- `test/contract-test.mjs` **1627 → 1631**（+4）：基础 persona 含三句禁令、`customPersona` 无法去掉禁令。
- `verify` 94 / `contract` 1631 / `smoke` 494 全部 0 failed；`gen-locale --check` 通过；`tools/fix-anchors.mjs` 重定向 `NODE-HOST-CONTRACT.md` 行号锚点。

### 文档

- README `sideTools` 配置行、§安全说明更新（三层：persona 禁令、`toolFilter` deny、`tools.guard` 硬闸门）；`cordis.patch.yml` 的 sideTools 注释更新；`NODE-HOST-CONTRACT.md` §8 新增 inherit 的 deny 过滤、persona 禁令与 `tools.guard` 硬闸门说明。

### 隔离实测（2026-12-21，独立 `DSH_HOME`，`dsh web` 0.3.0-rc.4 + Chromium，工作区 3.0.7）

- **persona 禁令层（post-fix 首轮，`tools.guard` 尚未加入）**：`/ping` → `3.0.7`；主对话 1 轮 `banana`，随后 6 次侧边追问（草莓/葡萄/菠萝/桃子/橙子/西瓜，前两者在 3.0.6 实测中正是会调 `send_message` 的题）全部 3–5 s 完成；主对话仍是 **1 轮 1 步 15.7K tok**、0 条「收到任务消息」；6 个子会话 `tool/call` 均为空，`promptHasBan` 6/6，`request.header.tools` 里仍有 `send_message`（34 个工具，证实 rc.4 确实不转发 `toolFilter`、由新加禁令兜底）；无 console 错误。
- **完整构建（persona 禁令 + `tools.guard`）**：主对话 1 轮 `banana` 后 5 次追问（草莓、葡萄、2 条对抗指令、桃子）全部完成、答案正确；主对话仍为 1 轮 1 步 15.7K tok、0 条「收到任务消息」；5 个子会话均无 `tool/call`（对抗指令被模型依 persona 直接拒绝执行）；无 console 错误。
- **硬闸门专项（隔离 home 的测试副本里只删掉 persona 禁令那一句、保留 `tools.guard`）**：5 次追问中 3 次子代理尝试 `send_message`（`grape`、对抗问题 `leak-test-1`、`peach`），每次都在真实 host 上被守卫拒绝——子会话出现 `tool/result`：`Error: Agent-to-agent messaging tools are disabled for side-card answers. Put the answer in your final reply instead.`（`isError:true`）；主对话仍是 1 轮、0 relay、0 条「收到任务消息」，卡片答案正常完成。对抗问题在「含 persona 禁令」的构建里则被模型直接拒绝调用工具（连尝试都没有）。
- 真实桌面端：按「禁止重启 DSH」未重启，内存中仍是 3.0.6 host 半；`desktop` profile 的 `dsh-sidecard-ask` 是 `link:` 指向本工作区，下次自然重启后加载 3.0.7。

## 3.0.6

**主题：修复 3.0.5 × DSH 0.3.0-rc.3 实测报告（2026-12-17）的 2 个 P2 与 2 组 P3 文案/文档问题。无新依赖、不改宿主、不破坏旧线。**

### P2 · 侧边追问丢答案（两端共用客户端逻辑；网页端实测复现）

- **无会话承载面的页面（「插件」页、设置页等）划词追问不再把答案丢掉。** 旧路径：`pickSurface()` 只看服务是否注册（`surfaces.native.available()` 恒 true），选中原生右侧栏 → `controller.openTab()` 在 0.3.0-rc.3 抛 `Error: sidebarRight: no session surface is mounted` → `submit()` 只 toast「所选侧边承载面不可用」（约 1–2 秒消失），却照常 `void runSideCard(card.id)` 把 `/ask` 子代理跑完、模型调用照计费，卡片没有任何可见承载面；切回会话也不出现，只能去历史里恢复。
  修复（两道防线）：
  1. `pickSurface()` 增加 `mountedSessionSeat()` 闸门：宿主公开 `sidebarRight.mounted` 观测时，快照为空/非字符串即视为「当前页面没有会话承载面」，`auto`、显式 `native-rightbar`、`better-sidebar`（0.28+ 镜像同一原生 seat / 为未在屏会话排队）都不再选中；`sidebarRight` 缺该观测的旧宿主返回 `null`，行为与以前一致。选中不到任何承载面时走已有的主对话兜底：`carrier:'main'`、`surface:null`、`open:false`，发给 `sessions.using(...).prompt()`，**不发起 `/ask` SSE**。
  2. `submit()` 里 `adapter.open(card)` 返回 false 或抛错时（选中后才卸载会话 surface 的竞态等），不再只 toast：此时 `runSideCard()` 尚未启动（无 SSE 可取消），把该卡改为主对话承载并真正调用 `askInMainConversation()` 投递（复用抽出的 `deliverToMain()`），最后提示「已发送到主对话」；若宿主连主对话通道也没有（`no-main-carrier`）会明确 toast。
  `/state.client.native.available` 与 `better.available` 仍是能力级自报（服务是否注册），不随当前页面抖动；真正决定去哪里的门在 `pickSurface()`。

- **渲染证明超时的文案与行为对齐**：`client.js:7282–7289` 的分支只置 `surfaceNote` + toast，从未把问题改发主对话（3.0.0 起也没有第二承载面可搬）。`surfaceUnproven` 改为如实说明：中文「目标承载面没有渲染这张卡片，可在设置 → 历史追问卡片中恢复」／英文对应改写；`fellBack` 分支的 toast 改为与 `surfaceNote` 相同的 `surfaceFellBack({name})`，不再两处提示不一致。卡片仍留在原 tab（是它唯一的家），数据不丢，流式继续。

### P3 · 过时文案与文档

- 3.0.0 已删除浮层，但历史管理器说明/toast、删除确认仍写「浮层 / floating layer」：
  `historyDesc`、`historyRestored`（实测 toast →「已恢复到右侧栏」）、`cardDeleteBody` 全部改为「右侧栏 / 侧边栏卡片 / side rail」。
- 设置页：`setSurfaceAuto` 从「自动选择（插件 → 内置卡片）」改为「自动选择（侧边卡片插件 → 右侧栏）」；`setSideToolsReadonly` 改为「只读（需宿主支持或填写 preset）」；`setSideToolsHint` / `setSideAgentPresetHint` 去掉「0.2.x 无效」「0.2.2-alpha.3 两者都没有」这类把某个旧版本当普遍规则的绝对化表述，保留「两者都没有时会拒绝作答、默认继承、用 preset 收窄」的真实语义。`setHistoryMaxHint` 的 origin 说明改为通用表述（不再写桌面外壳是 `dsh-app://`——2026-11-28 起桌面主窗口也走 `http://127.0.0.1:<port>`）。
- 已重跑 `tools/gen-locale.mjs`：本次改动的键都不在 `locale/*.json` 发布的 54 键子集内，因此两份 JSON 不需改动、内容保持同步（`--check` 通过）。
- `README.md` §十四：第 3 条更新为 2026-12-17 实测事实（原生右栏与 better-sidebar 0.35.1 均已出卡）并改述渲染证明的提示；第 13 条「浮层」→「右侧栏」；**第 14 条重写为「刷新后历史卡片不自动回到右侧栏（3.0.0 起）」**（`restorePersisted()` 回放条目一律 `surface:null, open:false`，只在设置 → 历史追问卡片里，需要时手动「恢复」；旧的冷启动回放预算不再意味着自动显示）；第 19 条更新 profile 隔离：0.3.0-rc.3 的网页端也有 `profileContext`，写 `config.web.json`（旧网页端才回退共享 `config.json`）；同时整理该节重复的编号（17 之后依次 18–23）。

### 测试

- `test/contract-test.mjs`：新增 3.0.6 用例，覆盖无 seat 时 auto/强制 native/better 都不被选中、无 seat 提交改发主对话且不调用 `openTab`/不发起 `/ask`、seat 恢复后重新可选；`openTab` 抛错时真实改发主对话、卡片 `carrier:'main'`/`surface:null`/`open:false`/`status:'done'`、无孤儿 `/ask`；以及 4 组双语文案不再含旧「浮层 / 改发主对话 / 0.2.x」表述、渲染证明超时 toast 等断言。原来断言 hint 必须含 `0.2.2` 的用例改为断言通用 preset 表述。
- `npm test`：verify **94** / contract **1627** / smoke **479**，0 failed；`gen-locale --check` 通过（zh/en 各 54 键）。

### 隔离实测（2026-12-17，独立 `DSH_HOME`，真 `dsh web` 0.3.0-rc.3 + Chromium；profile 同时装本地 3.0.6 与 `dsh-better-sidebar@0.35.1`）

- 启动后 `/ping` → `version:"3.0.6"`；`/diag` → `endpoints:9`、`authGate:"host-gate"`、`authField:"kept"`、`hasProblems:false`。
- **F1 复现场景**：在「插件」页（`/state.client`：`sessionKnown:false`，但 `native.available:true`、`better.available:true`、`better.version:"0.35.1"`）选「侧边卡片」→ 追问「请只回复：好」→ 实测 toast 依次 `所选侧边承载面不可用`（0.00 s）→ `已发送到主对话`（0.13 s）；**没有** `POST /sidecard-ask/api/ask`、**没有** console error、没有 `.dsa-card`/右侧 tab；切回会话后主对话出现「侧边卡片【来源：其它区域】请只回复：好」并完成回答「好」（模型 3 s，主对话用量增加），证明这次追问真正走了主对话且可读。
- **正常路径回归**：会话页选中助手消息「收到测试」→ 追问「香蕉的英文是什么？只回答一个单词。」→ `POST /ask` 200 SSE → 右侧栏 tab「追问」激活、卡片标「侧边卡片插件」→ 9 s 完成 `banana`，console 错误 0。
- **新文案实测**：设置 → 划词追问页读到「可搜索、恢复到右侧栏或删除」「自动选择（侧边卡片插件 → 右侧栏）」「只读（需宿主支持或填写 preset）」「只读需要宿主提供载体……preset」等新文案，`恢复到浮层 / 0.2.x 无效 / 0.2.2-alpha.3 / 内置卡片 / dsh-app://` 均未再出现；历史「恢复」toast 实测「已恢复到右侧栏」，卡片出现在右侧栏 tab「追问」。

### 未验证 / 说明

- **真实桌面 App 窗口内点击复测未做**：与 2026-12-17 报告相同，Windows 前台激活被拒、后台窗口点击不生效；真实桌面端仍在运行内存中的 **3.0.5 host 半**（`/ping` 仍报 3.0.5），按「禁止重启 DSH」未重启——工作区已链接到 desktop profile，下次重启 App 后加载 3.0.6；客户端静态文件若被重新请求会读到 3.0.6，host 半重启前两者版本不一致时保存设置会触发已有的 `versionMismatch` 提示，这是预期的「重启后生效」。
- 仍属既有边界（本轮未改）：刷新后卡片需手动恢复（文档已改）；右键菜单、快捷键 Alt+Q、通知、导出、写回输入框、多标签同步不在本轮回归范围。

## 3.0.5

**主题：DSH 0.3.0 代际放行。** 桌面端在 2026-12-12 升到 `@deepseek-ai/dsh-desktop@0.3.0-rc.1`（内置 `dsh` 同版本），而 3.0.4 的 `engines.dsh` 三条区间全部以 `<0.3.0-0` 封顶 —— 宿主不是降级运行，是**整包跳过**。

### P1 · 宿主拒载

- **`engines.dsh` 加第四条代际 `>=0.3.0-0 <0.4.0-0`（P1-1）**。实测：隔离 `DSH_HOME` 上跑真实 `dsh web` 0.3.0-rc.1，加载 3.0.4 时宿主打印
  `skipping profile bundle "dsh-sidecard-ask": … incompatible with dsh 0.3.0-rc.1 … Exact-version exemption: not active`，随后 `/sidecard-ask/api/ping`、`/diag`、`/state`、`/plugins/dsh-sidecard-ask/client.js` 全部 404；同一台机器的桌面 App（profile 以 `link:` 指向本仓库）`GET /sidecard-ask/api/ping` 也是 404 —— 界面里没有插件，不是坏了，是没挂。`dsh plugin add` 走同一道闸，同样被拦。
  这条是 3.0.3 那条「engines 不覆盖 0.2.3-alpha.\*」的**第二次复发**：宿主每次抬高次版本线，`<0.3.0-0` 就把新代际整段切掉。

### P2 · 闸门盲区

- **兼容矩阵补 `0.3.0-rc.1` 且列入 gate（P2-1）**。`tools/compat-probe.mjs` 的 `VERSIONS` 原先止于 `0.2.3-alpha.3`，所以 `--require` 跑得再绿也证明不了「能在 0.3.0 上装」；`ADVISORY_VERSIONS` 又把 0.2.3 线降级成「只报不拦」，两次都恰好落在闸门看不见的那一代。
  0.3.0-rc.1 已按真机验证过一次（见下），因此**不放 advisory**，直接 gate。
- **`test/verify.mjs` 新增矩阵与 `engines` 的对齐断言（P2-2）**：`0.2.1-rc.5` / `0.2.2-rc.5` / `0.2.3-alpha.3` / `0.3.0-rc.1` 必须都出现在 `VERSIONS` 里，`>=0.3.0-0` 也进了 floor 白名单。以后只改 `engines` 不改矩阵，`npm test` 直接红。
- **两条「恒 ❌」的能力行（P2-3）**：`CAPABILITIES` 里 `routeAuth` 读 `authPolicy`、`subagentToolFilter` 读 `SubagentCapabilities`，而 `PROBES` 从未声明这两个 key ⇒ 这两行在**所有宿主上永远是 ❌**。0.3.0-rc.1 上路由鉴权实测是好的（`/state` 无 cookie 401、带 cookie 200），表却报「缺能力」。一条永远红的能力行会被当成噪音，真问题反而看不见。
  修：`PROBES` 补齐两个 marker，并在生成矩阵前自检——`CAPABILITIES` 引用了 `PROBES` 未声明的 key 直接抛错，不再打印死行。
  修后读数：`routeAuth` → 0.3.0-rc.1 ✅ / 0.2.2-rc.5 ❌（真实缺少，插件靠 loopback+Origin 围栏兜底）；`subagentToolFilter` → 两个宿主 ✅；`toolRegistry` → 0.3.0-rc.1 ❌（`tools.schemas()` 已移除，插件走 `no-tool-registry` 兜底，属既有降级路径）。

### 放行后在 0.3.0-rc.1 上的实测（隔离 `DSH_HOME` + 真机 Chromium，无豁免）

| 面 | 读数 |
|---|---|
| 路由 | `/ping` 200、`/diag` 200（`route:"prefix"`、`authGate:"host-gate"`、`authField:"kept"`、`endpoints:9`、`fenceDelegation:"route-policy"`）、`/state` 无 cookie 401 / 带 cookie 200、未知接口 404 JSON |
| 写入口 | `POST /ask` 无 `x-sidecard-ask: 1` → 403 `missing-request-marker`；带 marker + 活动会话 → `start`(provider=spawn, `parentSessionId` 正确) → `status(committed)` → `error(engine-error)`，消息为 `作答失败（error）：Subagent failure (code: MISSING_CREDENTIAL)`（3.0.4 的 N4 兜底仍成立） |
| 客户端 | `/plugins/…` 组合包 200（含 `dsh-sidecard-ask/client.js`）、`[data-dsa-root]` 已挂载、无 console 错误、`POST /sidecard-ask/api/diagnose` 200 |
| 槽位 | `/state.client.slots` = `shell.overlay` / `settings.section` / `conversation.input.right`；`native.available: true` |
| 依赖 | `dsh-client-locale` / `-ui-renderer` / `-ui-conversation` 在 0.3.0 全在；`dsh.client.platform: "web"` 仍被 `dsh-client-modules` 认 |
| 旧线回归 | 0.2.2-rc.5（npm `latest`）：`/ping` 200、`/state` 200，未被本次修改破坏 |

### 明确未验证

- **设置页「划词追问」分节的实际渲染**：隔离宿主无凭据，设置入口打不开；只证明槽位注册成功，没证到分节渲染。
- **划词 → 弹层 → 右栏开卡**：隔离宿主页面是引导页且全局 `user-select: none`，选不到可划词文本；`Alt+Q` 在 `trigger: both` 下也没唤起（配置已确认被读取）。这一段只证到「挂载 + 槽位」。
- **真实模型作答**：环境无凭据，`/ask` 停在 `MISSING_CREDENTIAL`。
- **桌面 App 窗口内的最终确认**：需要重启 App 让 `link:` 的 `engines` 修复生效，重启未执行（按约定先确认）。

### 测试

- `npm test`：verify / contract / smoke 全绿，locale zh/en 54 键同步。
- `node tools/compat-probe.mjs 0.3.0-rc.1 --require`：6 条 required 能力全 ✅，exit 0。
- `node tools/compat-probe.mjs 0.3.0-rc.1 0.2.2-rc.5`：两行死 marker 修复后，`routeAuth` / `subagentToolFilter` 按宿主真实差异给出 ✅/❌。

## 3.0.4

**主题：3.0.3 自己引入的 2 条 P1 与 5 条 P2。** 3.0.3 是为了修 3.0.0–3.0.2 的问题而写的，它本身没有经过真机验证；一轮复查在它身上找到了同一类缺陷换了个方向回来。

宿主事实（本次实读）：桌面端 `resources/app/package.json` 与 `resources/app/dsh/package.json` 均为 **0.2.2-rc.5**；`profiles/desktop` 以 `link:` 加载本仓库；`profiles/web` 与 `profiles/headless` **未安装**本插件。

### P1 · 3.0.3 引入

- **`exactFirst` 的前提被证伪，已删除（架构 F1）**。3.0.3 让 0.2.3+ 宿主优先走 exact 注册，理由是"宿主用 `route.auth === 'anonymous'` 字面比较，会把 prefix 路由的函数形态当成 required"。真包不是这样：`dsh-host-webserver@0.2.3-alpha.3` 的实现是 `authPolicy(auth, request) => typeof auth === 'function' ? auth(request) : auth ?? 'required'`，**函数是一等公民**。这条分支为一个不存在的行为付了三笔账：两条注册路径各要验一次、`endpoints`/`routesRegistered` 语义在该形态下恒等、`apply()` 时刻对 `connection` 挂载顺序有隐含依赖。已回到"prefix 优先、抛错才回退 exact"，与 3.0.2 行为一致。

- **`authPolicy` 是伪测量，改名为 `authField` 并重定值（架构 F2 / 安全 F2）**。3.0.3 只有 `authPolicy: 'declared'`，文档解释为"宿主接受了声明"。可实际能观测到的只有"`register()` 没抛"——而 `dsh-host-webserver@0.2.2-rc.5` 的 `register()` **完全不读这个字段**（`auth` 在该文件出现 0 次），只是把 route 对象塞进 map。所以真机 `declared` 的含义是"宿主忽略了未知字段"。现在叫 `authField`，值是 `kept`（`register()` 正常返回，**是否被执行无法从这里观测**）、`threw`（宿主拒绝该字段，已回退裸注册）、`unsupported`。`fenceDelegation` 相应三态：`credential-gated` 只留给插件能看见并调用的宿主门（`requestRejection`），0.2.3+ 报 `route-policy`（门在路由准入层，插件只能观测自己的声明没被拒），什么都没有才是 `disabled`。`/state.provenance` 也带上同一个值——此前设置页只看得见 `authGate`。

### P2

- **`endpoints` 从常量改成测量（验收 P1-1 / 架构 F3）**。它原先是 `API_METHODS.length`，恒为 9。exact 形态下宿主拒掉一条 path（重名、保留路径）时，`routesRegistered: 8` 旁边仍是 `endpoints: 9`，而那条路真的 404。现在由 `registerRoutes` 记录实际成功的方法数；`harness` 新增 `refuseRegistrationPaths`，用例断言 8/8 且被拒的那条真的不可达。
- **两个新错误码补上客户端文案（验收 P2-1）**。`no-host-auth`（3.0.3 新增）与 `no-tool-registry`（3.0.3 新增）都不在 `client.js` 的 `ERROR_CODES` 里，英文界面会直接显示宿主的中文行——正是那张表存在的原因。两条都补了 zh/en，并加进 contract 的 `HOST_STATIC_CODES` 分类门禁（`no-tool-registry` 是以变量形式传的，`code: '…'` 扫描抓不到，属于手工登记）。
- **`persistedError` 漏了脱敏（安全 F4）**。3.0.3 把 `persistedPath` 改成 `<DSH_HOME>/…`，紧邻一行原样回吐 `String(error.message)`，而 node 的 fs 错误内嵌完整路径：`EPERM: … open 'C:\Users\<name>\…'`。新增 `redactConfigError()`，把错误消息里的引号绝对路径换成同样的相对标签，`code` 保留以便诊断。
- **`problems` 在界面上零可见，且保存会静默删键（架构 F6 / 安全 F6）**。`/state.problems` 从 2.3.3 起就在报告"这个键被忽略/已退役/被钳制"，`client.js` 有三个写入点、**零读取点**。升级用户带着 4 个退役键，`/diag.config.hasProblems: true`，页面上一个字都没有，然后某天保存一次——文件从 sanitized 层重写，4 个键被删，全程无提示。这与 2.3.3 RB2 为 `feedbackSmtpHost` 定下的规则冲突。现在：① 设置页渲染一份「配置告警（N）」列表；② `/config` 成功响应多带 `cleanedKeys`，客户端 toast 说出具体删了哪几个键。
- **`NODE-HOST-CONTRACT.md` 三处与行为相反（验收 P1-2）**。`:228` 写"服务不存在 → 放行"（3.0.3 起是 403）、`:293` 写 `tools.schemas` 缺失返回 `undefined`（已改 `blocked`）、`:390` V2 写"无会话体系此条应 200"。这份文档随 npm 包发出，是第三方宿主唯一的对表依据——照着它验收自建宿主会把正确行为判成失败。V2 已拆成 V2a（有门禁 → 401）与 V2b（无门禁 → 403 `no-host-auth`），反模式清单第 4 条也改成两个方向都说清楚。
- **README 的桌面宿主版本与真机不符（验收 P1-3）**。README 写"桌面 2026-11-28 构建，内置 dsh 0.2.3-alpha.2"，本机实读是 `0.2.2-rc.5`，与 CHANGELOG 3.0.3 自述也矛盾。这条危险的后果是：它会被当成"exactFirst 已在 0.2.3 真机验证过"的依据。已按实读值更正，并写明 `0.2.3-alpha.*` 至今只有假宿主（契约形态）证据。

### P3

- `schemaVersion > 2` 的迁移提示原写"未知键会被保留"，实际是"保留下一次保存时被备份然后丢弃"。文案改成完整事实。
- `index.js` 的 `unauthorized === undefined &&` 是死条件（该分支之前已 return），删掉。
- `docs/OPERATIONS.md` 新增 §2.3：写操作全部 403 `no-host-auth` 时的诊断与两条自救出路（改配置文件 / 给宿主补 `connection`）。这个形态在 3.0.3 起从"能存"变成"存不了"，原文案给的出路（"从带 authGate 的页面对插件做设置"）并不存在。

### 测试

- `verify` 89 / `contract` 1600 / `smoke` 479，全部 0 failed；locale zh/en 54 键同步。
- 新增/改写断言：`/diag` 字段集（`authPolicy`→`authField`）、0.2.3 形态回到 prefix、`endpoints` 在部分注册失败时等于 `routesRegistered`、被拒 path 真的 404、退役键 problems 恰好 4 条且不重复、保存响应带 `cleanedKeys` 且键真的从盘上消失、`data-dsa-problems` 渲染点存在、`problemsTitle`/`cleanedKeysToast` 双语存在、两个新错误码在字典里。
- `test/harness.mjs` 新增 `refuseRegistrationPaths`（原来只能按 `kind` 整类拒绝，表达不出"只挂掉一条路径"）。

### 明确未修 / 未验证

- **0.2.3-alpha.2/alpha.3 仍无真机证据**。`exactFirst` 的删除依据是 `dsh-host-webserver@0.2.3-alpha.3` 的源码，不是跑出来的；`route-policy` 这个值同理。`tools/compat-probe.mjs` 里这两代仍是 ADVISORY，不 gate。
- **网页端零载体**：`profiles/web`、`profiles/headless` 都没装本插件，所有"网页端"结论来自代码。
- **`fence-only` 的触发面**是"挂了 webServer 但没有 `connection`"的自定义组合；`dsh-headless` 因为没有 `webserver` 行而根本不会激活本插件，不在其中。
- 上一轮记录的 A5（模块级单例 `hostProfileName`）、P2-5（harness 的 React 替身无法表达状态变更）、S7–S11 仍然悬着，理由同 3.0.3。

## 3.0.3

**主题：三方审查（架构 / 应用安全 / 验收边界）对 v3.0.0–v3.0.2 三版在桌面端与网页端的一次全量复查——2 条 P1 安全面、1 条 P1 自述失真、2 条 P1 门禁失效，以及 12 条 P2。**

审查输入（实测，非推断）：桌面端内置 `@deepseek-ai/dsh` **0.2.2-rc.5**（`resources/app/package.json`）、网页端 stable 0.2.2-rc.5 / alpha 0.2.3-alpha.3；桌面 profile 以 `link:` 加载本仓库，`web`/`headless` profile 未安装本插件。基线自测 `verify 86 / contract 1574 / smoke 448`，全部 0 failed。

### P1 · 安全

- **`fence-only` 不是弱门，是没门（S1）**：`Origin` 与 `Host` 都是调用方自己写的头，本地任意进程把两者设为彼此即可穿过围栏（实测 `POST` + 伪造同源对 → `ok: true`；`GET /state` 连头都不用伪造）。现无宿主会话服务（`ctx.get('connection') === undefined`）时，**一切改状态动词一律 403 `no-host-auth`**；`/ping`、`/diag` 与脱敏后的只读 `/state` 保留（`/state` 是诊断这个组合本身的手段）。`smoke-test.mjs` 原先固化的"无门禁下 `/state` 可读"改为显式 `fenceOnly: true` 形态，并新增伪造同源写必须 403 的用例。
- **`/diag` 的回环判定被本机反向代理绕过（S2）**：`isLoopbackRequest` 只看 `socket.remoteAddress`，而 `ngrok` / `cloudflared` / nginx `proxy_pass` / frp 都从 127.0.0.1 连入并把 `Host` 改写成源站——公网请求因此被判为"本机"。只要请求带 `forwarded` / `x-forwarded-for` / `x-forwarded-host` / `x-real-ip` / `x-client-ip` 中任意一个即拒。这条暴露面是 **3.0.1 把 `/diag` 声明为 `auth: anonymous` 时打开的**。

### P1 · 自述与真实行为

- **`/diag` 报"有门"而实际没门（A1）**：`authGate` / `fenceDelegation` 由"`connection` 服务存在"单一事实推导，宿主拒绝 `auth` 字段时仍会报 `host-gate` + `credential-gated`。新增三态 `authPolicy`（`declared` / `refused` / `unsupported`），`fenceDelegation` 改为同时要求 `authPolicy !== 'refused'`。回归：`refuseRouteAuth` 形态下必须 `refused` + `disabled`。
- **0.2.3+ 的路由鉴权以函数形态声明（A3）**：prefix 路由传的是 `(request) => policy`，exact 路由传的是字面量。宿主若按 `route.auth === 'anonymous'` 字面比较，函数恒不相等，`/ping`、`/diag` 会被当作 `required`——验收仪器恰好在最需要时 401。已挂 `connection` 而无 `requestRejection` 的宿主改为**优先 exact 字面量注册**（旧宿主仍走 prefix，行为不变）。
- **`/diag.routesRegistered` 在 prefix 形态恒为 `1`（A9）**：线上实测 `routesRegistered: 1` 旁边是九个能用的方法。新增 `endpoints`（调度器真实服务的方法数），两个数字不再可被读成"只有一个接口活着"。

### P1 · 门禁

- **`engines.dsh` 不覆盖 `0.2.3-alpha.*`（P1-1）**：追加 `|| >=0.2.3-0 <0.3.0-0`。宿主自己用 `includePrerelease: true` 判定所以一直能装，但 pnpm 的 engines 检查 / 市场校验这类**标准 semver 消费方**会判 0.2.3-alpha.2/3 为不兼容——恰好是 3.0.1、3.0.2 专门修过的两代宿主。
- **兼容门禁看不见它守的那一代（A2）**：`VERSIONS` 止于 `0.2.2-rc.1`，所以"3.0.1 修的是 0.2.3 路由鉴权"这件事在矩阵里没有任何一列。已补 `0.2.2-rc.5`、`0.2.3-alpha.2`、`0.2.3-alpha.3`；新增 `routeAuth`（host-webserver 的 `authPolicy`）与 `subagentToolFilter` 两行；`toolRegistry` 与 `routeAuth` 走 **ADVISORY**（插件有降级路径，不该阻塞发布）；`npm pack` 加 120s 超时（全量矩阵实测 >300s，此前后端一挂就是无输出的死等）。
- **"全绿"不指向任何 commit（P1-2）**：本轮审查中同一条命令先后给出 1574 / 1583 两条通过的断言数，都报 `0 failed`——结论为真但不可归属。`verify` 现在开头打印 `tree: <commit> (clean|dirty)`；CI 增加"工作树必须干净"步骤，`compat` 矩阵扩到五个宿主版本。

### P2 · 数据与文案

- **`/state.problems` 每条重复两遍（P2-1）**：持久层被 `normalizeConfig` 与 `userLayer` 各清洗一次，`persistedNotes` 又被共用。升级用户有 4 个退役键就会看到 8 行。修掉后退役键（`floatMode` / `floatMaxWidth` / `dockRail` / `autoExpandOnDone`）也**真正进 `problems`**——CHANGELOG 3.0.0 早就承诺"记入 problems"，此前是静默丢弃，值留在文件里、界面看不见、没有任何一句解释。
- **只读拒绝文案指错原因（P2-2）**：0.2.3-alpha.3 的 `ToolsService` 已无 `schemas()`，而文案说的是"这台宿主不提供 agentPreset"——该宿主**提供** preset，正确的出路是配置 `sideAgentPreset`。新增 `no-tool-registry` 原因与对应文案，三因三文案。
- **SMTP 的 env 路径整段豁免（S3）**：`DSH_SIDECARD_SMTP_URL` 此前同时跳过字面量过滤与解析复检，指向 `169.254.169.254` 也会直接连，而 `/state` 仍报 `configured: true`。现在需要显式 `DSH_SIDECARD_SMTP_ALLOW_INTERNAL=1`，且每次发信记一条 warn。
- **数字型 IPv4 拼法只靠解析层兜底（S4）**：`2130706433`、`0x7f000001`、`0251.0376.0251.0376` 三种 inet_aton 写法在字面量层一律答 `false`。现统一归一化到点分段再判（归一化结果与输入相同则不递归）。
- **配置备份无限累积（S5）**：每份 `.bak-*` 都含 SMTP 授权码明文，且 Windows 上 `0o600` 是空操作。现只保留最近 5 份。
- **`/state` 泄露绝对路径与邮箱（S6）**：`persistedPath` / `persistedInheritedFrom` 改为 `<DSH_HOME>/sidecard-ask/config.json` 形式的相对标签；SMTP `user` 与 `effective.from` 走掩码。`/state` 在 `fence-only` 下可匿名读，这条是折中后的必要项。
- **主对话兜底留下一张画不出来的卡（A7）**：`surface: null` 但 `open: true` 的卡片会进未读统计与所有 `cards` 遍历。改为 `open: false`：记录保留（历史 / 重试 / 诊断页都读它），但不再"打开"。
- **旧标签页配新宿主静默失败（A8）**：桌面主窗口不随插件升级刷新，旧 bundle 提交已移除的键会静默丢弃。现在 `/state.version` 与 `CLIENT_VERSION` 不一致时提示"请刷新页面再保存设置"。同时修掉 `surfaceUnproven` 里"已回退到内置浮层卡片"这句 3.0.0 就不再成立的话。
- **`cordis.patch.yml` 注释仍列 `flow`（A6）**：这是 bundle default 层，最容易被当权威照抄。改为三值并注明 3.0.0 起没有它。
- **`AnswerCard` 的 `onFloatMode` 死参数**：浮层删掉后没有任何调用方，连同过期注释一并移除。
- **`docs/OPERATIONS.md` 停在 2.3.4（P2-4）**：补 3.0.x 承载面变化、3.0.0/3.0.1/3.0.2 × 0.2.2-rc.5 / 0.2.3-alpha.* 的回滚矩阵、E1 改为"有右栏 / 无右栏改发主对话"双分支，新增 E5/E6 两条验收。

### 测试

- `verify` 86 → **89**，`contract` 1574 → **1584**，`smoke` 448 → **464**，全部 0 failed；locale zh/en 各 54 键同步。
- 新增断言覆盖：退役键必须记入 `problems`、伪造同源写必须 403、反代头必须 403、`authPolicy` 三态、exact 注册优先、`endpoints` 与 `routesRegistered` 的区别、0.2.3 形态的无 Origin 写路径、`no-tool-registry` 文案、`<DSH_HOME>` 相对路径、env SMTP 开关。
- `harness` 的**默认组合改为带宿主门禁**（生产形态），无门禁形态必须显式 `fenceOnly: true`。此前默认无门禁，等于大半套用例在跑一个生产里不存在的组合——这是三位审查者共同指出的盲区。`callRoute` 同时支持 exact 注册的按路径匹配（此前恒拼 `routes[0].path`，exact 形态下 `/diag` 变 404）。

### 已知未修（明确记录，非遗漏）

- **A5 · 模块级单例 `hostProfileName`**：同进程两次 `apply()` 会互相覆盖配置路径。单宿主进程不受影响（本机即此形态），修复需要把 profile 参数化到 `readConfigFile` / `writePersistedConfig` / `configPathFor` 的签名里，属重构级改动，另开版本。
- **P2-5 · harness 的 React 替身无法表达状态变更**：每个 hook 调用都新建 slot、无重渲染，所以"点了之后变成什么"这类断言在替身上根本发生不了。真正的修法是换成 `react-dom/server` + `react-test-renderer`，会打破零依赖约束，需要单独决策。
- **S7/S8/S10/S11（P3）**：`/cancel` 的归属靠 Origin 而非会话身份；`/diagnose` 单槽 merge 可被任一被准入页面污染（已确认 client 无 `innerHTML`，不会变成存储型 XSS）；限流键随真实会话数放大；卡片历史按 origin 存在 `localStorage`（已在 OPERATIONS 标注）。
- **S9（P3）**：Origin 比较忽略 scheme（`http` vs `https` 同 authority 通过）。当前无可利用面（同 authority 即同端口），收紧需同时比 `protocol`。
- **桌面端 `0.2.3-alpha.2` 的真机复验**：本机桌面运行时是 0.2.2-rc.5，`dsh-app://` 转发实现（`resources/app/lib/main.js`）不在仓库内。A3 的 exact 注册优先、S1 的 fail-closed 均只在新宿主的**契约形态**上验证，未在真机 0.2.3 上跑过。

## 3.0.2

**主题：修复 2026-12-02 兼容性审计在 3.0.1 上确认的 4 条问题（3 条插件侧 + 1 条宿主侧兜底）。**

审计对象：桌面端最新安装内置 `@deepseek-ai/dsh` 0.2.3-alpha.2、网页端 stable 0.2.2-rc.5、网页端 alpha 0.2.3-alpha.3。

### 修复

- **`/state` 的 SMTP 自述混用「设置层」与「生效层」（N1）**：只通过环境变量提供凭据时，`capabilities.feedback.smtp` 会给出 `hasPassword: true` 而 `host`/`user`/`from` 全空，读起来像半套配置。现在扁平字段明确是设置层，新增 `effective: {host, port, secure, starttls, user, from}` 表示实际发信使用的端点（无解时为 `null`）。`hasPassword`/`source`/`storedPassword` 语义不变，客户端不读该对象，无 UI 变更。
- **客户端的槽位自报是「乐观值」（N2）**：`firstLiveSlot` 在注册回调发生之前就写入首选项，若整条候选链都不存在，`/state.client.slots` 会报一个从未挂载的槽位。现在只在注册真正落地时记录；整条链耗尽则记 `null`（诊断页显示 `—`）。
- **`dsh.client.immediately: true` 与 0.2.3-alpha.3 的可选脚本隔离互斥（N3）**：宿主在 `immediately` 行开启 `__unstable_enable_client_isolation: 'script'` 时直接抛错并中止客户端组合。该字段只影响预取时机（所有 row 仍在启动时创建），已从 `package.json` 移除；在 alpha.3 真机上确认插件仍正常激活（触发条、设置页、`slots` 自报均正常）。
- **宿主丢弃 `diagnostic` 时卡片只剩「作答失败（error）」（N4，宿主侧问题的插件兜底）**：0.2.3-alpha.3 的 `dsh-subagent` 对失败的本地子代理只返回 `{output: [], stopReason: 'error'}`，失败原因只出现在 `agent/error` 事件里。插件现在桥接该事件，按子代理归属收集失败文本；结果里没有 `diagnostic` 时用它填充错误消息。两者都没有时，消息改为明确说明「宿主没有返回失败原因」并提示检查模型/凭据或改用主对话，不再只印一个 `error`。

### 验证

- 真机（隔离 `DSH_HOME` + 真实 `dsh web` 0.2.3-alpha.3，装入 3.0.2）：`/state` 返回 `smtp.effective.host = "smtp.qq.com"`（设置层为空）、客户端 `slots` 为实际落点 `shell.overlay` / `settings.section` / `conversation.input.right`、`authGate: "host-gate"`；浏览器中划词触发条与设置页分节正常，控制台无插件错误。
- 隔离宿主没有模型凭据：`/ask` 因无活动会话返回 `no-parent`，**N4 的端到端模型失败场景未在真机复现**，由 smoke 用例按 alpha.3 的结果/事件形状覆盖。
- 全套自测：`verify` 86、`contract` 1574、`smoke` 448，**全部 0 failed**。
- `NODE-HOST-CONTRACT.md` 的源码行号锚点按新源码重算。

## 3.0.1

**主题：适配 DSH 0.2.3 的宿主管道鉴权，修掉 2.3.4/3.0.0 在最新宿主上的两处契约漂移。**

2026-11-30 对 v2.3.4 快照做的一轮 0.2.3-alpha.2 真机审计（隔离 `DSH_HOME` + 真实 `dsh web`）确认：插件在 0.2.2-rc.5 上正常，换到 0.2.3 后两处宿主假设同时失效——`connection.requestRejection` 被删除，`webServer` 路由新增默认 `required` 的鉴权层。

### 修复

- **`/ping`、`/diag` 在 0.2.3 上不再免会话（P1）**：宿主 0.2.3 对 `webServer` 路由默认要求会话，插件注册时没有声明 `auth`，导致两个"免会话探针"无凭据访问全部 401。现在 prefix 与逐方法退化注册都显式声明 `auth`：只有 `ping`/`diag` 是 `anonymous`，其余方法保持 `required`；宿主若拒绝该字段则自动回退为无声明注册（旧宿主行为不变）。
- **鉴权门禁自述失真（P1）**：`authGate` 原先按"`connection.requestRejection` 是否存在"判定，0.2.3 删掉该方法后 `/diag` 与 `/state.provenance` 一律误报 `fence-only`，并打出"未挂载 connection 服务"的误导 warn。现在判据改为**`connection` 服务是否存在**：0.2.3 上如实报 `host-gate`（凭据检查由宿主路由准入完成），只记一条 info 说明委派去向；真正没有 `connection` 的组合仍报 `fence-only` 并保留 warn。
- **文档**：`NODE-HOST-CONTRACT.md` §4.1 注册示例补 `auth` 声明与 0.2.3 路由鉴权说明；§5.2 闸门 2 的判定表新增"服务存在但没有 `requestRejection`"一行，并写明 `authGate` 判据；行号锚点按新源码重算。README 与本文档中"桌面端页面在 `dsh-app://app/`、`Origin: null`"的叙述按最新桌面端（2026-11-28 构建）更正——“主窗口加载 `http://127.0.0.1:<port>`，与网页端同源；`dsh-app://` 只剩 shell 自有页面（强制更新弹窗）与转发白名单”。
- **测试**：`test/harness.mjs` 新增 `refuseRouteAuth` 开关；`test/smoke-test.mjs` 新增 5 组断言（路由 `auth` 策略逐路径、0.2.3 无 `requestRejection` 时的 `authGate`/日志、宿主拒绝 `auth` 字段时的回退注册）。全套自测：`verify` 86、`contract` 1564、`smoke` 445，**全部 0 failed**。

## 3.0.0

**主题：移除内置浮层，侧边卡片只活在右栏。**

### 破坏性变更

- **内置浮层整体下线**：贴帧右边缘的胶囊、卡片栈、满栏铺满三种形态全部移除。`FloatingLayer` 组件（295 行）、`surfaces.flow` 适配器、`setFloatMode`、`revealFinishedCard`、卡片头的「收起为胶囊（⇥）」按钮、胶囊与卡片栈的 CSS 一并删除。此前侧边答案默认落在浮层上；3.0.0 起只落在 `dsh-better-sidebar` 的 tab 或 DSH 原生右栏的 tab 里。
- **两个右栏都不可用时改发主对话**：`pickSurface` 不再回落到浮层，改为返回 `{ adapter: null, fellBack: true }`；`submit` 在该分支把这次追问改发主对话并提示，不再创建一张没有承载面可显示的卡片。
- **删除四个配置项**：`floatMode`、`floatMaxWidth`、`dockRail`、`autoExpandOnDone`。Host `DEFAULT_CONFIG` 与 Client `CLIENT_DEFAULTS` 同步移除，`ENUMS` / `NUMBERS` 表同步收紧，`sanitizeLayer` 的布尔键清单去掉两项。旧配置文件里的这四个键会被忽略并记入 `problems`，无需手工迁移。
- **`sideSurface` 枚举去掉 `flow`**：只剩 `auto` / `native-rightbar` / `better-sidebar`，设置页下拉同步。
- **删除 20 个 i18n 键**：`setFloatMode` / `setFloatModeCapsule` / `setFloatModeFull` / `setFloatModeHint`、`setAutoExpandOnDone` / `setAutoExpandOnDoneHint`、`setFloatMaxWidth` / `setFloatMaxWidthHint`、`setDockRail` / `setDockRailHint`、`floatExpand`、`floatCollapse`、`floatStreaming`、`floatDone`、`surfaceFlow`、`setSurfaceFlow`、`cardMovedToFlow`（zh / en 各剩 54 键，`gen-locale --check` 通过）。
- **历史卡片回放不再自动浮现**：刷新后重放的卡片带 `surface: null, open: false`，留在设置页的历史管理器里；点「恢复」时才按当前 `sideSurface` 选一个右栏打开，两个右栏都没有则拒绝并提示。
- **两张卡抢同一个 tab 地址时被挤出的那张改为关闭**（`surface: null, open: false`），不再「迁回浮层」。
- **渲染证明失败不再搬卡**：适配器接受打开请求但 600ms 内没挂载时，保留 tab 并提示「承载面未就绪」，不再把卡片搬到浮层。

### 测试

- 删除 `test/float-placement.mjs`（459 行）与 `test/wire-geometry.mjs`（161 行）：被测对象已不存在。
- `test/contract-test.mjs` 改 30 余处断言到新契约；新增 `renderCard()` 测试接缝——卡片只活在右栏 tab 体里、harness 不模拟那个宿主，故直接渲染 client 导出的 `AnswerCard`（同时导出为 `components.AnswerCard`）；给 28 个客户端上下文补上 `dsh-better-sidebar` 服务 mock；`bareCtx` 与 `reloadCtx` 刻意保持无右栏，用来锁住「无承载面时改发主对话」「没有右栏时恢复被拒绝」两条新行为。
- `NODE-HOST-CONTRACT.md` 22 处行号锚点按新源码重算。
- `package.json` 的 `test` 脚本移除两套已删测试。
- 全套自测：`verify` 86、`contract` 1564、`smoke` 431，**全部 0 failed**；`gen-locale --check` 通过。

### 文档

- README 的 §4.1 / §4.2（浮层位置与 dockRail）合并改写为「承载面：3.0.0 起不再有内置浮层」；§5 承载面表格去掉浮层兜底行并说明改发主对话；配置表删除四行、`sideSurface` 改枚举；§九 自测要点第 8 / 9 条替换为「没有浮层」的验收步骤。

## 2.3.5

**主题：修 2.3.4 自己引入的两条 P1——一个把可用路径改成了硬拒绝，一个把安全边界建在客户端可伪造的头上。**

2.3.4 发布后的一轮三线复评（架构 / 安全 / 验收边界）确认：那批修复中 `ownerToken`、`candidates` 去 id、`readonlyGuard` 合一的落地是干净的（安全侧逐条核到生成/传递/回收/不泄露，含真机 curl），但有两处**新的**缺陷必须修，另有一条 CI 门禁是假的。

### P1

- **子代理曾被当成"另一个会话"（可用性）**：2.3.4 的 `no-session-multi-parent` 用 `liveCount > 1` 判定，而 `liveCount` 来自 `agents.roots() + agents.list()`——0.2.2-rc.5 的 `AgentRegistry` **没有 `roots()`**，`list()` 返回**全部活 agent，含子代理**（宿主自己的 `archive-admission` 就是靠它找 running descendants）。于是"一个会话 + 一个正在跑的侧边作答"被读成"两个会话"，任何不带 `sessionId` 的追问（手机网页版、网页岛、客户端还没采到会话 id 时）**在第一次作答之后全部被拒**，文案还告诉用户"去别的会话问"。
  现在只把**根对话**计入候选：`session.header.parentSession` 为空的才是会话（缺失该字段时按根处理，是保持单会话宿主可用的方向）；`liveAgents` 改用同一个计数，两个字段不再互相矛盾。
- **`/diag` 的回环边界建在 `Host` 头上（安全）**：2.3.4 用 `req.headers.host` 判断"是不是本机"，而 Host 是调用方自己写的。安全评审在真机上复现了前提——宿主 HTTP 层**不校验 Host**（`Host: 127.0.0.1:9999` 打真实端口仍 200）；两者合起来，宿主一旦绑 LAN，同网段任何机器加一个头就能读到诊断面。
  现在判定改用**socket 对端地址**（`socket.remoteAddress`，内核给的事实），Host 只在没有 socket 面时（单元测试对象）作为兜底；顺带把 `::1` 与 IPv4-mapped 的两种拼写（`::ffff:127.0.0.1`、`::ffff:7f00:1`）都归一化成回环——双栈宿主此前会把自己的监听地址判成"非本机"。
  语义也随之明确：**本机**（peer 回环）访问自己的 LAN 绑定地址仍 200（桌面主进程的转发就是这种），**LAN peer** 即使伪造回环 Host 也 403。

### 门禁与可观测性

- **CI 的 `compat` 作业此前永远是绿的**：`tools/compat-probe.mjs` 全文没有 `process.exit`，所以它打印一张带 `❌` 的矩阵然后退出 0。实跑 `node tools/compat-probe.mjs 0.2.2-rc.5` 就有两条 `❌`（`durableChunks`、`liveChild`），而作业照样通过。现在加 `--require` 门禁：六项**插件离不开**的能力（clientBundle/overlaySlot/composerSlot/streamFrames/sideEngine/pluginRoutes）任一缺失即 exit 1；而 `liveChild`、`durableChunks` 明确**不算必需**——插件对这两个都有降级，要求它们会让能跑的宿主变红。同时 marker 表补上 `getProvider` 与 `startActivation`：此前只跟踪 `start(`，恰好漏掉 2.3.0 修的那个 P0（`list()` 被删后必须转向 `startActivation`）。
- **11-24 那条"间歇性失败"的根因是测试不 hermetic**：`hasPassword` 的定义是 `source === 'env' ? true : stored`，而 SMTP 环境变量与兄弟插件共享（`DSH_CRB_SMTP_URL` 属于 dsh-conversation-recycle-bin）。一台**只是装了那个插件**的机器就会让这条断言常红，于是门禁的结论取决于谁在跑。
  现在 smoke 启动时显式清掉 `DSH_SIDECARD_*` / `DSH_CRB_*` 的 SMTP/FEEDBACK 变量，断言改读语义准确的 `storedPassword`（`index.js` 早已提供该字段），并**新增一条显式用例**锁住 env 语义：env 在场时 `source==='env'`、`hasPassword===true`、而 `storedPassword===false`——这两个字段不是矛盾，是回答两个不同的问题。
- **`no-delta-source` 终态**：0.2.2-rc.5 上 `durableChunks` 是死回退（`assistant/chunk` 只活在前两个 session-format 迁移 codec 里，运行时不发），帧桥是唯一的 delta 来源。此前若帧通道也没起来（进程外 provider），卡片会显示一个**没有任何理由的空答案**；现在命名该失败并给 `fallback: 'main'`，中英文案齐备。
- **`ownerToken` 在取消路径上不再泄漏**：`client.js` 的 `onDone`/`onError` 在处理前半段就有 `if (controller.signal.aborted) return`，而 `runOwnerTokens.delete` 写在早退之后——用户本地点"停止"时，那条 32 字符 token 会永久留在模块级 Map 里。现在释放提到早退之前。
- **`ownerToken` 比较改常量时间**（`timingSafeEqual`）；128-bit 随机值配 HTTP 抖动本来就不可利用，但正确比较的代价是零。
- **`/state.provenance.persistedAtBoot` 有了自己的快照**：`persisted` 在每次保存后重绑（让 `/diag.config.fileSchema` 描述当下的文件），但那个字段问的是"**这次加载**是否从已保存的层启动"，共用一个绑定会让它在下一次保存后从 `false` 变 `true`。现在两者分开，各答各的问题。

### 文档

- `docs/OPERATIONS.md` 重写 `/diag` 一节：版本对照表补 2.3.5 行、2.3.4 行改成如实描述（"只对诚实客户端成立"），并新增「三种部署形态下的真实行为」——本机直连 / LAN 绑定 + 本机访问（含桌面外壳转发）/ LAN peer。写明两个排障陷阱：反代下 403 的 reason 通常是围栏的 `untrusted-host`（改 `trustedHosts` 无用，健康检查用 `/ping`）；2.3.4 及更早不要把 `/diag` 当成访问控制。
- `tools/fix-anchors.mjs` 的声明识别支持 `*/export function …` 同行写法（`index.js` 里有多个辅助函数是这种形态，此前它们的锚点永远无法自动重算）。

### 测试

- `npm test` 全绿：**verify 86 / contract 1603 / float-placement 160 / wire-geometry 15 / smoke 431**（合计 2295 条 + locale zh/en 各 56 键同步）。
- 新增/更新用例：`/diag` 的四个 peer 变体（LAN peer + 伪造回环 Host → 403、LAN peer + 诚实 LAN Host → 403、回环 peer → 200、IPv4-mapped 与 `::1` 回环 → 200）与 `isLoopbackHostname('[::ffff:7f00:1]')`；SMTP env 语义三分支；"子代理不算会话"（`candidates.count===1`、`liveAgents===1`、无名 `/ask` 仍 `done`）；`storedPassword` 取代 `hasPassword` 的两条断言 + "移址后 `configured===false`"。
- 既有断言按新判据更新两处：LAN 绑定下**回环 peer** 访问 `/diag` 由 403 改为 200（这是 2.3.5 的预期），以及移址后不再断言 `source==='config'`（密码作废导致整个层不可用，`configured` 才是那个问题的答案）。
- **门禁自测**：`node tools/compat-probe.mjs 0.2.2-rc.5 --require` → 打印 `6 required capabilities present` 且 exit 0；`liveChild ❌` 按设计不拦。
- **未验证（如实标注）**：桌面窗口内点击与真实 `/diag` 响应体、真机"多 agent"现场、真 LAN 绑定实例下的跨机 curl、`0.2.1-rc.5` 实机、`2026.1123.0` 的实际文件（只有 manifest）、macOS/Linux、无障碍与性能。

### 一处澄清（登记，非缺陷）

npm 上存在同名的 `@deepseek-ai/dsh-desktop-runtime@2026.1123.0`（日期式版本线），与本机桌面外壳自带的 `0.2.2-rc.5` **不是同一个东西**：asar 实读确认 `@deepseek-ai/dsh` 仍是 `0.2.2-rc.5`，`2026.1123.0` 的 350 个 `dsh*` 依赖也全部钉在 `0.2.2-rc.5`，本机并未安装它。`engines.dsh` 的判定对象未变。若将来宿主改用 `dsh-product-version` 之类的日期式版本做 engines 判定，现有区间对它为 `false`，届时需要追加 `|| >=2026.0.0 <2027.0.0`——这是前瞻风险，不是当前故障。

## 2.3.4

**主题：把 2.3.1→2.3.3 这轮的"实现与自我声明分叉"逐条对齐——以及让"新端点必须被测试"从教训变成门禁。**

本轮起点是一次三线评审（架构 / 安全 / 验收边界），结论是 2.3.3 没有新引入的 P0，
但有 6 条 P1 与一批 P2：多数不是"代码算错"，而是**代码做的和注释/文案/自述说的不是一件事**。

### P1 · 实现与声明不一致

- **A1 · 只读状态机有两份判定（可给出相反答案）**：`readonlySurface()` 只看宿主通报的
  能力位（`caps.toolFilter === true`）就报 `viable: true`，而 `/ask` 期的判定还要求
  `Array.isArray(filter.allow)`，而 `readOnlyToolFilter()` 在"注册表里认不出任何只读工具"
  时返回 `{ blocked: 'no-readonly-guard' }`（没有 `allow`）——正是宿主升级改名那种场景。
  于是 `/state`、`/diag` 说"只读可用"，每次 `/ask` 却被拒，而设置页那条
  "保持只读会让每次追问都被拒绝"的警告永不出现。现在两边共用 `readonlyGuard()`，一个判定。
- **A2 · STARTTLS 关不掉的死循环指引**：502 的文案让用户"在设置页显式关闭 STARTTLS"，
  而 SMTP 表单早已从设置页移除（`client.js` 自己就这么写着），`feedbackSmtpStarttls`
  在 Client 里只作为默认值出现，没有任何控件。文案改为点名两个真实出口：
  配置文件里的 `feedbackSmtpStarttls: false`，或 `DSH_SIDECARD_SMTP_URL` 上加 `?starttls=0`；
  `DEFAULT_CONFIG` 与本文件的说明同步更正。
- **A3 · 环境变量中继的"豁免"从来没落地**：注释与 2.3.3 的 CHANGELOG 都说
  `DSH_SIDECARD_SMTP_URL` 是运维逃生口、故意豁免内网过滤，但发送前的
  `assertRelayTargetAllowed` 不看来源，照拒，并返回一个 Client 没映射的
  `feedback-relay-refused`（英文界面直接露中文）。现在只有 `source === 'config'`
  的目标才被复查；该码补上 zh/en 文案与 `ERROR_CODES` 映射。
- **F1 · 一条路由都没注册成功也照打 "host ready"**：`registerRoutes` 里 prefix 与
  9 条 exact 全部抛错时，`disposers` 为空却正常返回，日志还是健康的
  `host ready at /sidecard-ask/api` —— 而 `/diag`、`/ping` 此时全是 404，
  等于"用来证明插件加载了的端点"在最该生效时失明。现在按实际注册数决定日志级别，
  并把 `routesRegistered` 放进 `/diag`。
- **F5 · 2.3.1 的历史删除二次确认零测试**：`4206641` 改了 `client.js` 却**没改任何测试**。
  现在有结构性断言：`deleteHistoryCard` 只有一个调用点、它在确认回调里、
  对话框只在 park 了 id 时存在。
- **F6 / A9 · portal 挂载分支从未被执行**：2.3.2 的浮层几何修复正是这个分支
  （`position: fixed` 的层被 composer 的 `absolute` 容器裁切），而 `npm test` 里
  `require('react-dom')` 直接抛错 → `createPortal === null`，整套只跑 in-slot。
  现在 harness 支持 `withReactDom: true` 并记录每次 `createPortal(element, container)`；
  `verify` 的不变量也从"从不写 document.body"（正则只看 `append/insert/prepend`，
  portal 路径能绕过去）改为真实不变量：**恰好一处 portal、容器必须是 `document.body`、
  受槽位形态门控、挂载层带 `data-dsa-root`**。

### 安全

- **S1 · `/diag` 在 LAN 绑定下未认证可达（已复现）**：该分支在 `authOnce()` **之前**返回
  （这是有意的：无头验收没有会话），但没有任何"只给本机看"的限制。宿主把
  `webServer.host` 绑到 `0.0.0.0` 且存在 `connection` 闸门时，同网段任意主机
  `GET /sidecard-ask/api/diag` 得 200（同形态 `/state` 401、`/config` 403）。
  现在 `isLoopbackRequest()` 把关：非回环一律 403，回环仍 200。
- **S2 · 每会话限流可被轮换绕过（已复现）**：限流键来自请求体的 `sessionId`，
  而 `/state.capabilities.parent.candidates` 恰好把**所有**真实会话 id 列出来。
  实测交替两个真实 id 连发 24 次 `/ask` → 24 次全部 `done`、起满 24 个子代理、0 次限流。
  现在 `candidates` 只给 `{ count, archivedCount }`（Client 只消费 `liveAgents` 这个计数），
  轮换源消失。
- **S3 · 无会话 run 的取消没有归属校验（已复现）**：`cancel()` 的归属判定被
  `typeof owner === 'string'` 守着，`owner === null` 时整段跳过——而手机网页版/网页岛
  正是这条路径。现在无会话 run 在 `start` 帧拿到一次性 `ownerToken`，
  `/cancel` 必须回传；Client 在内存里记住它（不进 localStorage），
  不带或带错与"未知 id"同样返回 `false`。
- **S4 · SMTP 的 DNS TOCTOU**：发送前解析过一次、判定过一次，`tls/net.connect`
  又按**名字**再解析一次，答案翻转即可绕过。现在判定结果里的地址就是连接地址
  （`connectHost`），`servername` 仍用原名以保证证书校验。
- **S6 · 无 `confirm` 的 WebView 上"清空全部"等于没有确认**：`if (typeof window.confirm === 'function' && …)`
  在函数不存在时直接放行——爆炸半径最大的一条路径反而没有确认。现在与单行删除
  共用同一个确认层（`pendingHistoryClear`），不再依赖宿主提供 `confirm`。
- **S7 · 默认收件人是维护者个人邮箱**：`b64:` 只是混淆（解码函数就在同一个包里）。
  默认改为空（"反馈邮件未配置"是合法状态，面板本来就有这条分支与"复制内容"出口），
  需要信箱的部署用 `DSH_SIDECARD_FEEDBACK_TO` 或自己填。
- **S8 · 无会话请求借用"别人"的会话**：宿主有多个活动会话而请求没点名时，
  原本按列表顺序取第一个——子代理挂到无关会话、继承**那个会话**的工具集。
  现在只在**恰好一个活动候选**时才借（归档会话本来就无法承载 run），
  否则以 `no-session-multi-parent` 拒绝并说明原因（该码已补 Client 文案）。

### 验收与门禁

- **F2 · "新端点零断言"从教训变成门禁**：`git show v2.3.2:test/smoke-test.mjs` 里
  `/diag` 出现 **0** 次——2.3.2 的 P0 就是这么发出去的。现在 `verify` 断言
  `API_METHODS` 里**每个**方法在 smoke 至少出现一次。该门禁立刻抓到第三个盲区：
  `/feedback` 在路由层没有任何断言，已补（未配置收件人 → 503 `feedback-unconfigured`）。
- **F3 · `route: 'per-method'` 从未被观测**：假宿主的 `callRoute` 取 `routes[0]`，
  退化形态下那是 `/ping`，拼出的 URL 永远打不到 `/diag`。harness 现在支持
  `refuseRegistrationKinds`，用例覆盖"prefix 被拒 → 9 条 exact + `/diag` 仍 200 且自报 per-method"，
  以及"两种形态都拒 → 零路由 + 记 error + 不打 host ready"。
- **F4 / A6 · 一条断言在证明生产不可达的路径**：`smoke-test.mjs` 曾断言
  `Origin: dsh-app://app` 的写请求 **200**「legacy direct path」——在"永远放行"的桩上成立，
  而宿主 `api-request-trust` 只认 http/https，`delegated()` 永远为 false。
  代码与断言一起改：该 Origin 现在**无条件 403** `desktop-origin`（桌面页走文档相对路径，
  主进程会删掉 Origin），断言同步为 403。
- **F8 · 唯一的状态升级路径缺 v1 用例**：`migrateConfigLayer` 只测了 `from=0` 与 `from=99`，
  跳过了每个 2.3.1 文件真正带的版本。已补 v1 直通 + 不产生告警两条。
- **A4 · `/diag.config.fileSchema` 是启动快照**：保存设置后仍报旧值，直到进程重启——
  2.3.3 修了假阳性却留下反向假阴性，而这个字段存在的唯一问题就是"文件迁移了没"。
  现在每次成功写入都会重绑。
- **A5 · 契约文档行号锚点腐烂 5 处，且门禁恰好跳过该写法**：`NODE-HOST-CONTRACT.md` 的
  `[源码] index.js:NNN` 裸锚点不在 `verify` 的检查形态内。新增 `tools/fix-anchors.mjs`
  （定义优先重算，`--defs` 可强制重指，`--check` 可做门禁），并把本轮改动造成的
  12 处漂移与 5 处腐烂一起修正。
- **A7 · `engines.dsh` 在标准 semver 下不覆盖实际宿主**：`>=0.2.1-rc.5 <0.3.0-0`
  在默认规则下对 `0.2.2-rc.3`/`rc.5` 判 false（本机桌面端与网页端正是 0.2.2-rc.5），
  只有宿主自己带 `includePrerelease: true` 才放过。range 增加
  `|| >=0.2.2-0 <0.3.0-0`——预发布下界正是让预发布版本在默认规则下合格的条件。
  实测 semver 7.8.6：两种 flag 下 0.2.1-rc.5 / 0.2.2-rc.3 / rc.5 / 0.2.2 全 true，
  0.3.0-0 与 0.3.0-rc.1 全 false。
- **F9 · `engines` 全区间没有运行时证据**：CI 新增 `compat` 作业，
  对 `0.2.1-rc.5` / `0.2.2-rc.3` / `0.2.2-rc.5` 各跑一次
  `tools/compat-probe.mjs`（发布产物探针，与 README §7 同源）。
  这是**契约面证据，不是端到端**。
- **A10 · 过期注释**：`ping is the ONLY verb that skips the gate` 与实际不符（`diag` 也是），
  已更正并写明 diag 额外受回环限制。
- **F10 / S5 · 运维边界成文**：新增 `docs/OPERATIONS.md`，记录
  ① 回滚到 ≤2.3.2 会**永久删除**私网 `feedbackSmtpHost`（回滚前先导出配置）；
  ② `schemaVersion` 在旧版是未知键（告警 + 备份，不丢数据）；
  ③ SMTP 密码明文落盘，**Windows 上 `mode: 0o600` 是空操作**，实际保护等于
  `%USERPROFILE%\.dsh` 的继承 ACL；
  ④ 历史记录 per-origin、`dsh-app://` 直连不受支持；
  ⑤ 必须人工过的四项端到端验收。

### 测试

- `npm test` 全绿：**verify 85 / contract 1598 / float-placement 160 / wire-geometry 15 /
  smoke 418**（合计 2276 条 + locale zh/en 各 56 键同步）。
- 新增用例：`/diag` 回环限制（LAN 403 / 回环 200）与 `routesRegistered`；`candidates` 只给计数；
  无会话 cancel 的 token 三分支（无 token / 错 token / 对 token）；
  per-method 退化与"零路由"两种注册形态；`/feedback` 路由；`migrateConfigLayer` v1 直通；
  历史删除与清空全部的破坏性调用点唯一性；portal 目标不变量；`API_METHODS` 覆盖门禁；
  多活动会话下的 `/ask` 拒绝（`no-session-multi-parent`）与"点名即作答"。
- **已复现的三条安全项**由评审侧实际跑出（LAN `/diag` 200、两会话轮换 24 次全过、
  无会话 cancel 成功），修复后同样以用例锁定。
- **未验证（如实标注）**：Electron 实机与 `dsh-app://` 真外壳；真实
  `dsh-host-webserver`（harness 是替身）；macOS/Linux；`window.confirm` 缺失的真实 WebView；
  Windows ACL 实测；恶意 DNS 竞态实验；portal 分支的**渲染级**断言（本轮补齐了 harness
  能力与结构门禁，没有写"渲染层真的挂到 body 上"的用例）。

## 2.3.3

**主题：修 2.3.2 的发布事故——`/diag` 上线即坏，外加三处被审计挖出的残留。**

### 修复

- **P0 · `/diag` 在 2.3.2 上一律返回裸 400（已复现）**：`diagSurface()` 位于 `apply` 作用域，却直接调用了定义在 `createSideEngine` 闭包内的 `readonlySurface()`，抛 `ReferenceError: readonlySurface is not defined`；宿主 `dsh-host-webserver` 把未捕获的 handler 拒绝统一译成 `res.writeHead(400); res.end()`（无 body、无 content-type），于是现场看起来像"宿主拒绝了畸形请求"。现在改为读 `engine.capabilities().readonly`（引擎自己发布的同一个值），并给 `diagSurface` 加了兜底。
- **P0 · 未捕获异常不再变成裸 400**：新增 `guardedHandler` 包裹路由处理器，任何未捕获抛出改为 `500` + JSON `{"code":"internal"}`，并记日志。之前一次 `ReferenceError` 在 wire 上完全没有痕迹。
- **P0 · `/diag` 补上测试**：2.3.2 发布时该端点零覆盖，整套 2120 条断言全绿而线上接口是坏的。新增 15 条断言（200/字段白名单/405/外部 Origin 403/cross-site 403/fence-only 形态/不泄露）。
- **S3 · IPv4-mapped IPv6 的十六进制写法绕过中继过滤（已复现）**：`::ffff:a9fe:a9fe` 就是 `169.254.169.254`（云元数据），`::ffff:0a00:0001` 就是 `10.0.0.1`；`dns.lookup` 以 `family: 6` 解析、内核再走 IPv4，所以内网/元数据目标仍可达。现在两种写法都归一化成四段十进制再进 IPv4 判定；`::ffff:7f00:1` 这类回环映射仍然放行。
- **S4 · 发送前不复查中继地址**：过滤只在 `sanitizeLayer`，而 `resolveSmtp` 也会读手改的配置文件，等于绕过。现在 `resolveSmtp` 末段复查 `isReservedRelayHost`；环境变量 `DSH_SIDECARD_SMTP_URL` 保持豁免（运维自有通道，有意留逃生口）。
- **S2 · `/diag` 两个字段语义失真**：`route` 硬编码 `'prefix'`（退化到逐方法精确路由时仍这么报），`fenceDelegation` 只报"闸门存在"却被读成"已委派"。现在 `route` 反映真实注册形态，新增 `gateMounted`，`fenceDelegation` 改为 `'credential-gated' | 'disabled'`（名称即条件，不冒充结果）。
- **S7 · `/state` 被能力查询拖垮**：`capabilities()` 会读可选服务与 provider 能力表，任一抛错就让整份 `/state` 变 500 —— 而 `/state` 正是用来诊断这个组合的。现在降级而不是失败（与 `/diag` 同一道兜底）。
- **RA3 · `/diag` 的 schemaVersion 是假阳性（架构评审）**：它报的是代码常量 `CONFIG_SCHEMA_VERSION`，而配置文件里根本没有 `schemaVersion` 键时它照样答 `2` —— 恰好把这个字段存在的唯一问题（"文件迁移了没"）永久答错。现在拆成 `config.targetSchema`（本版本写入的）与 `config.fileSchema`（文件实际带的，无文件为 `null`，无版本戳为 `0`）。
- **RB2 · 内网中继不再在加载期被删（架构评审）**：2.3.2 把 `feedbackSmtpHost` 指向内网时直接从配置层丢弃，于是升级过的人只剩内存里的一份值，下一次保存任何设置都会用不含该键的层覆盖磁盘 —— 永久、静默地丢配置。现在值保留并记一条 problems，拒绝发生在发送期（`resolveSmtp`），可读且可回退。
- **RB1 · 桌面直连端口的分支注释与事实相反（架构评审）**：`Origin: dsh-app://app` 的委派分支在当前宿主上**不可达** —— 宿主 `api-request-trust` 只认 http/https scheme，所以该 Origin 先被闸门判 403、`delegated()` 永远为 false，实际仍返回 `desktop-origin`。分支保留（将来宿主放宽时不必发版），注释改为如实描述，不再暗示"直连端口已支持"。
- **RB2 续 · 域名解析后的地址也复核（架构评审）**：字面量过滤挡不住 `internal.corp` 这类指向 10.x 的名字。发送前新增一次 DNS 解析（`assertRelayTargetAllowed`）：**任一**解析结果落在内网/保留段即拒绝；解析失败同样拒绝（"判不了"不等于"放行"）。`127.0.0.1` 这类回环字面量照旧可用。
- **R6 · 500 带引用号（现实核查）**：未捕获异常现在是 `500 {"code":"internal"}` + 8 位 `errId`，完整堆栈只进宿主日志。之前同一个裸 400/500 无法分诊。
- **S6 续 · `/diag` 收窄暴露面（安全 handoff）**：`readonly` 只留 `viable` 与 `effective`（去掉 `requested`——它只是 `effective` 的布尔化，以及 `carrier`——它描述宿主的 provider 形态）；`config.problems` 从计数改为 `hasProblems` 布尔。免会话端点不再透露"配置错了几条"。
- **RB3 · 去掉冗余字段**：`gateMounted` 与 `authGate` 由同一个布尔派生，多一个字段就多一处与断言漂移的机会。`/diag` 的键集稳定为 7 个。
- **文档**：端点表补 `diag` 行，删除"`ping` 是唯一免会话豁免"的过期说法（现在是 `ping` 与 `diag` 两个）。

### 测试

- 新增/更新：`/diag` 15 条；`guardedHandler` 4 条结构防护（两处注册都必须绑它）；IPv4-mapped 六条；无 Origin + 伪造 cookie 两象限。
- `npm test` 全绿：verify 79 / contract 1574 / float-placement 160 / wire-geometry 15 / smoke 395；locale zh/en 各 56 键同步。
- **已证实能抓到这个 bug**：把 2.3.2 的 `index.js` 换回 `git show ed672b8:index.js` 跑新测试 → exit 1 并抛同一个 `ReferenceError`。
- **未验证**：重载宿主后的 live 复验（`/diag` 应 200）、桌面端真机、macOS/Linux。

### 为什么 2.3.2 会带着这个缺陷发出去

`/diag` 是 2.3.2 新增的端点，但当时只写了实现、没写测试；而宿主把 handler 异常译成无 body 的 400，所以连"错误形状"都不指向插件。教训写进测试：新端点必须同时有正向断言与异常路径断言。

## 2.3.2

**主题：跨端审计后的整轮修复——桌面端恢复可写、SMTP 不再可降级、配置带版本。**

### 修复

- **P0 · 桌面端所有写操作 403（已复现）**：Electron 主进程的 `forwardWebRequest` 在转发前删掉 `origin` / `sec-fetch-site`（`resources/app/lib/main.js:15356-15362`），而插件围栏自 2.2.0 起把「无 Origin 的写请求」一律判 `no-origin`。桌面端 `/state` 能读，而 `/ask` `/config` `/reset` `/cancel` `/diagnose` `/feedback` 全 403——划词追问实际不可用，设置页却显示「已连接」。
  现在：`fenceVerdict(req, trustedHosts, { delegated })` 在**宿主会话闸门存在且接受该请求凭证**时，把 `no-origin` / `desktop-origin` 两种形态交给闸门裁决（与宿主自己的 `isTrustedApiRequest` 一致）；`fence-only` 组合维持原严格规则。鉴权结果每请求只算一次，围栏与分发共用。
- **S7 · 围栏拒绝按原因给文案**：客户端 `localizeError` 改为优先读 `error.reason`（六种原因六条文案），桌面用户不再被指去改一个改不了的 Origin/Host；`missing-request-marker` 也本地化。
- **A2 · `engines.dsh` 上界收紧**：宿主用 `semver.satisfies(..., { includePrerelease: true })` 判定，`<0.3.0` 会放行 `0.3.0-rc.1`。改为 `<0.3.0-0`：整个 0.2.x 通过，0.3.0 及其预发布全部挡住。
- **S3 · STARTTLS 不再可被剥离**：旧逻辑只在服务器主动宣称 STARTTLS 时升级，抹掉那一行即继续明文并发出 `AUTH PLAIN`。现在明文连接**默认要求** STARTTLS，未宣称即失败且不写凭证；本地明文中继用新配置项 `feedbackSmtpStarttls: false`（或 URL 的 `?starttls=0`）显式声明。改动该开关会作废已存授权码。
- **S4 · 反馈中继拒绝内网目标**：`/config` + `/feedback` 曾是面向内网的出站连接原语。`feedbackSmtpHost` 现在拒绝 RFC1918 / 169.254 / 100.64 / fc00:: / fe80:: / 组播保留段；回环与公网主机（含域名）仍可用。
- **S2 · 继承工具的后果显性化**：`sideTools: inherit` 仍是默认（改 readonly 会让没有只读载体的宿主每次追问都被拒），但 `/state.capabilities.readonly` 新增 `effective` 字段，卡片文案明确写出「含写文件、执行命令」。
- **B1 · 浮层在 composer 槽位 portal 到 body**：`shell.overlay` 之外的承载槽都在 composer 的 `position: absolute` 容器里，fixed 子元素会被裁切。现在非 `shell.overlay` 时用 `createPortal` 挂到 `document.body`（宿主没有 `react-dom` 时自动退回原行为）。
- **B2 · `ctx.inject` 的注销真的生效**：旧代码判 `typeof uninject === 'function'`，而 Cordis 返回的是 fiber（`dispose()`），该分支永远 false。新增 `disposerOf()` 同时接受函数与 fiber。
- **B3 · 复制失败说清原因**：LAN/远程 `http://` 不是安全上下文，`navigator.clipboard` 不存在，复制会静默降级为「已选中」。现在提示写明这一点；设置页的历史说明也写明桌面外壳与浏览器是两份独立存储。
- **R5 · 新增 `/diag`**：`/state` 在宿主会话门后面（应当如此），无头验收取不到诊断面。`/diag` 免会话返回非敏感事实：围栏形态、委派是否生效、只读是否可兑现、配置 schema 版本。无路径、无配置值、无客户端上报。
- **R6 · 配置带 schemaVersion**：写入时加 `schemaVersion: 2`，读取时剥离并过 `migrateConfigLayer`；来自更新版本的配置不再被静默重新解释。
- **S6 · 反馈收件人可见**：对话框显示掩码后的收件人（`toMasked`），用户知道内容寄给谁。

### 测试

- 新增用例：桌面转发形态（无 Origin + 有效凭证）放行；同形态无凭证仍 403；`fence-only` 不放宽；桌面端读仍 200。STARTTLS 缺失时拒发且不写 `AUTH`（带对照组）。私有中继地址被拒、回环可用。`engines` 上下界语义。
- `npm test` 全绿：verify 75 / contract 1566 / float-placement 160 / wire-geometry 15 / smoke 361；`locale/{zh,en}.json` 各 56 键同步。
- **未验证**：Electron 真机端到端（无签名 cookie）、原生右栏活体组合、macOS/Linux。

## 2.3.1

**主题：历史管理器的单条删除补上确认层——此前单击即永久删除。**

### 修复

- **P1 · 历史管理器行的「删除」没有二次确认**（`client.js` · `SettingsSection`）。
  设置页里每一行历史记录的「删除」直接调 `deleteHistoryCard(id)`：按同一 id 从 `cards` 与
  `history` 双删、立即写盘、释放右侧栏 tab，**不可撤销**（PRD §3.7 的 undo / 回收站至今未交付）。
  一次误点就永久丢掉一条记录，而这是浮层之外唯一的删除路径，入口还在设置页深处。
  现在点击只 `setPendingHistoryDelete(entry.id)`，是否执行交给卡片 × 用的同一个
  `DeleteConfirmDialog`（标题 / 正文 / 轮次数 / 取消 + 删除、默认焦点在取消、Esc 与点遮罩关闭）。
  待删 id **每次渲染重新解析**：记录若已被「清空全部」、恢复或别处删除移走，确认层不会出现，
  也不会拿旧 id 再删一次。
- **文档**：PRD 的 `E3` 与 §0.4 第 18 条从「补二次确认未交付」改为已交付，并带上当前代码位置。

### 测试

- `npm test` 全绿：verify 74 / contract 1521 / float-placement 160 / wire-geometry 15 / smoke 350。
- `locale/zh.json` 与 `locale/en.json` 仍是各 47 键——确认层复用已有文案（`cardDeleteTitle` /
  `cardDeleteBody` / `cardDeleteRounds` / `askCancel` / `historyDelete`），未新增 i18n 键。

## 2.3.0

**主题：宿主契约断裂的两处 P0，以及「2094 条全绿但几何一行没跑」。**

评审基线：2.2.2 跑在 **DSH 0.2.2-rc.3**（`app.asar` 内 `@deepseek-ai/dsh-desktop-runtime 0.2.2-rc.3`）上。
桌面端与网页端是**同一个宿主进程的两个 origin**，所以下面两条 P0 在两端同时命中。

### 修复（P0 · 侧边作答在最新宿主上整体不可用）

- **P0-1 · `subagents.list()` 已被宿主删除**。`providerNames()` 只会在 `typeof service.list === 'function'` 时工作，而 0.2.2-rc.3 的 `subagents` 成员表里已经没有 `list`（`resolveMaxDepth / startActivation / rootOf / namesOf / resolveName / waitForTreeWork / sendMessage / interrupt / registerProvider / getProvider …`）。
  结果：`names = []` → `resolveProvider` 返回 `undefined` → 每次追问立刻 `no-side-engine`，文案还是「这台 DSH 组合没有可用的子代理 provider」——把插件的错误假设说成宿主的裁剪。
  现在：`list` 存在就照旧用它；不存在时用 `service.getProvider(name)` 探测已发布的注册名（`spawn` / `fork` / `subagent-spawn-in-process` / `subagent-fork-in-process`），并在 `resolveProvider` 里对**用户显式配置的名字**额外做一次 `getProvider` 存在性检查。
- **P0-2 · `SubagentActivationSpec` 已扁平化**。rc.3 的声明是 `SubagentActivationSpec extends Omit<SubagentStartRequest, 'label' | 'signal'>`，`prompt` / `parent` / `agentPreset` **直接挂在 spec 上**；旧实现把它们塞进 `request: {…}`，宿主读到 `spec.parent === undefined` 并在创建子代理之前抛 `TypeError`。
  现在：`activationSpecShape(service)` 用 `typeof service.list === 'function'` 判代（这两处改动同版发布，`list` 的有无可无版本号字符串匹配地判别），`nested` 代发 `request`，`flat` 代平铺。修好 P0-1 不修 P0-2 只会换一个错误，两条必须同轮。

### 修复（P1）

- **`persona` / `toolFilter` 从来没有宿主接收方**。已发布的所有代际里 `SubagentCapabilities` 只有四个键 `agentOptions | agentPreset | outputSchema | depthLimit`，`SubagentStartRequest` 也没有这两个成员。现在不再发送；`agentPreset` 是唯一被真正 honor 的收窄通道，因此在 `sideTools: 'readonly'` 下没有 preset 就是 fail-closed 拒绝。
- **`engines.dsh` 从 `>=0.1.2-rc.1 <0.3.0` 收紧为 `>=0.2.1-rc.5 <0.3.0`**。旧区间把「有 `list()` 的嵌套代」和「没有 `list()` 的扁平代」算成同一个兼容带，于是安装门禁亲手放行了上面两个 P0。`test/verify.mjs` 新增四条结构性守卫（判代函数存在、`list` 是判代标记、`getProvider` 回退、不再发送 persona/toolFilter），下一次这类漂移会在 CI 里红，而不是在用户机器上。
- **写操作要求 `x-sidecard-ask: 1`**（`/ask` `/cancel` `/config` `/reset` `/diagnose` `/feedback`；`/state` 是读，豁免）。跨站页面无法在不触发 preflight 的情况下设自定义头，而本 API 不返回任何 `access-control-*`，所以 preflight 必败。**这是事故刹车，不是授权边界**——同源脚本仍能设这个头；真正的门依旧是宿主会话认证。

### 修复（P2）

- **断线回放串台**：`restorePersisted()` 原来全量回放，同一浏览器里 A 会话的选中原文与答案在 B 会话刷新后照样浮出，追问还会把 A 的问题发进 B。现在只浮出 `sessionId` 与当前会话一致、或没有会话信息的旧条目；证明属于别的会话的卡只留在历史里。
- **`/ask` 没有限流，且超时只 abort 不设上界**：`maxConcurrentAsks` 限的是「同时存在几次」，不是「启动了多少次」；一个页面可以无限次启动、每次最长 180s。现在按会话 60s 窗口限 12 次（`rate-limited`，客户端有中英文案），并把 `await run.result` 改成与 abort signal 竞速——provider 不配合 abort 时，`runs` 记录会在超时点释放，不会再累积到全部追问都 `busy`。
- **`/config` 事务化**：原来先合并进 `userLayer` 再写盘，写失败（磁盘满/权限）后内存已按新配置跑，与磁盘、与下次启动都不一致；`feedbackSmtpPassClear` 也在参数校验**之前**就删了内存里的授权码，于是「400 invalid-config」的请求照样清掉了密码。现在所有改动算在副本上，`writePersistedConfig` 成功后才提交。

### 测试

- **补上了让几何接线可执行的 harness**：`createElement` 给 `ref` 赋值假节点（含 `style.setProperty` 收集器、`dataset`、`getBoundingClientRect`），`window` 补 `getComputedStyle` / `requestAnimationFrame` / `ResizeObserver` / `MutationObserver` 并改为**记录式** `addEventListener`（新增 `dispatchWindow`），`document` 补 `querySelectorAll`。此前 `apply()` 第一行就 `return`，2.2.0 与 2.2.2 两个版本的旗舰几何修复**在自动化里一次都没执行过**。
- **新增 `test/wire-geometry.mjs`（15 条）**：直接读层真正写出的 `--dsa-gap-bottom` / `--dsa-float-w` / `--dsa-gap-right` / `--dsa-capsule-max` 与 `data-layer-bottom` / `data-keyboard-inset` / `data-dsa-surface`，覆盖桌面地板值（16px）、手机 412×844 + 504 可视高（键盘 340、层底 ≥ 键盘、不出帧、sheet 宽 396px）、以及高层不变式。
- **变异实验（本次修复的验收依据）**：三条变异跑在副本上，仓库零改动——
  `const node = containerRef.current` → `null`（几何整段不可达）→ `wire-geometry` **15/15 失败**；
  `keyboard,` → `keyboard: 0,`（键传参清零）→ **1 条失败**（`data-keyboard-inset` 与实测不一致）；
  `--dsa-gap-bottom` 写入 `+500px`（样式与 dataset 脱钩）→ **3 条失败**。
  补齐 harness 但**没有** wire 断言时，前两条都让 2094 条全绿——所以"补 harness"是必要条件，不是充分条件。
- 子代理替身改为**按代**：`activationGeneration` 默认 `'rc3'`（无 `list`、扁平 spec），`'alpha2'` 保留旧契约。默认值选真实宿主那一代——替身停在退役形状上，绿灯就没有意义。
- 四套件 + 新增：verify 74 / contract 1521 / float-placement 160 / **wire-geometry 15** / smoke 350，全绿。

### 仍未解决（明确记录）

- **零真机**：本轮几何结论来自合成 DOM 与纯函数算例。桌面窗口的实际 `Origin`（宿主用 `connection.authenticatedUrl(http://127.0.0.1:<port>)` 加载页面，故与网页端同源）与 Android `adjustResize` 的真实行为仍未在设备上确认。
- **`dsh-app://app` 分支仍在**：桌面壳 `lib/main.js` 的 `forwardWebRequest` 会删除 `origin/host/cookie/sec-fetch-site`，若某个窗口形态真走这条路径，插件的 `no-origin` 围栏会 403 全部写操作。主窗口当前不走它，但这条假设没有端到端实测。
  > **2.3.2 更正**：这条假设是错的。桌面主窗口的 URL 就是 `dsh-app://app/`（`resources/app/lib/main.js:20483`），除静态资源外所有路径都走 `forwardWebRequest`（`:20804-20811`），所以桌面端当时确实「能读不能写」。已在本版修复，见 2.3.2 的 P0 条目。
- 未在真实会话里跑过一次 `/ask`（需要浏览器会话 cookie，且会 spawn 子代理）。

## 2.2.2

**主题：评审发现的一处 P0 几何缺陷 + 一处「声明做到了、代码没做到」。**

三位评审（架构 / 安全 / 验收）对 2.2.1 做了实现级全量复检。结论是能修的都在这里；
唯一没修的是**测试基础设施本身**（见文末）。

### 修复

- **P0 · 底距把键盘算了两遍**（`client.js` §apply）。三个量被相加：
  `gapBottom`（避让输入框）+ `keyboard`（键盘高度）+ `island.bottom`。但
  `gapBottom` 量的是「布局底边 → composer 顶」，而 IME 打开时 composer 自己也会上移
  （`adjustResize`，WebView 最常见行为）——两个量衡量的是**同一段屏幕**。
  实测：844px 帧、300px 键盘、composer 在 y=484 时，`240 + 300 = 540`，卡片底边落到
  y=304，而键盘上沿在 y=544 —— 卡片浮在会话中间。小屏（640 高 + 340 键盘）直接越出可见区。
  现在改为**取锚点较小者**（可见底 或 composer 顶）+ 硬夹，抽成纯函数 `layerBottomOffset`，
  八种组合 + 七组"必须留在帧内"的不变式都有用例。
- **P1 · 发布声明与代码不符：error 从未落盘**。2.2.0 写着"`onError` 同样 `syncPersisted()`"，
  但 durable 过滤只收 `done` / `stopped` —— 那张卡被筛掉，调用是**空转**，断线后已显示的答案
  照样丢。现在 `error` 纳入过滤，写入与两处回放归一化都保留 `error` 这个终态。
  新增一条用例：驱动「先 delta 再 error」的流，断言部分文本真的进了 localStorage。
- **P1 · 手机常驻入口有死区**。判据是 `cards.length === 0`，但 `capLiveCards` 把溢出卡设
  `open: false` 后**仍留在数组里** → 攒够 20 张、关掉最新一张，手机上既没有卡也没有入口。
  改为「没有**可见**卡」（`open !== false`）。
- **P2 · 空选区在主对话承载上仍产出空引用块**。侧边承载加了
  `(no selection: answer the question on its own)`，主对话那条没跟上：`''.split('\n')` 是 `['']`
  → 往用户的对话里粘一行 `> `。现在没有引用就不产出引用行。
- **P2 · sheet 被 capsule 规则拉回原形**。手机默认 `floatMode: 'capsule'`，而 capsule 规则在
  sheet 规则之后且同特异性 → 满宽 sheet 被缩成右对齐药丸，`--dsa-capsule-max` 在 sheet 下无人读。
  补一条 `[data-dsa-surface="sheet"][data-dsa-float-mode="capsule"]` 覆盖规则。
- **P2 · 骨架测量与实际形状脱钩**。空选区分支让 `assemble('')` 变成
  `(no selection: …)` 这一行（比围栏形状长 23 字），而骨架长度正是长选区的预算基准 ——
  量错了形状，将来改一句文案就会**静默移动所有长选区的截断点**。改用 1 字符哨兵走真实分支。
- **P3 · 岛 inset 缺上界**。`--dsh-go-island-*` 任何同源样式表都能改写，`islandInsets`
  只夹了下界；补 4096px 上限（配合硬夹，任何组合都推不出帧外）。
- **文档**：README §十二 补清「`Origin` 挡的是**不设头**的调用」——它是 Fetch 的 forbidden
  header，页面脚本设不了（对浏览器是真控制），但 curl / 原生客户端**可以自由写**（对它们只是摩擦）。
  宿主没挂 `connection` 服务时，愿意写一个头的本机进程仍能过第一层，真正的门始终是宿主会话认证。
  不要因为这条加固就降低对宿主门门的依赖。

### 测试

- 四套件：verify 69 / contract **1515** / float-placement **160** / smoke 350，全绿。
- float-placement 从 142 增至 160：`layerBottomOffset` 的 8 条算术用例 + 7 组"留在帧内"不变式
  + 一条"相加形状不得复活"的守卫。
- contract 从 1512 增至 1515：断线保答案的三条（见上）。
- `NODE-HOST-CONTRACT.md` 锚点自动跟随（13 处，两阶段占位符替换，逐条校验）。

### 仍未解决（明确记录）

- **测试基础设施的"假绿"**（验收角色本轮最硬的发现，给了变异实验）：`test/harness.mjs`
  的 `createElement` 没有 `style.setProperty`，`apply()` 第一行就返回，迷你 React 也不给
  `ref.current` 赋值 —— **几何接线在测试里一次都没执行过**。实证：把 sheet 策略改成恒 false，
  10 条策略断言只死 3 条；HEAD 源码配 HEAD 测试 142 全绿。本轮的修法是"把算式抽成纯函数再测"
  （能抓住算术错误，抓不住接线错误）。真正修好需要给 harness 补 `setProperty`/`dataset`/`ref`，
  而它会改变 1515 条现有用例的执行路径，**必须单独一轮做，不能混在热修里**。
- 仍然**零真机**。几何修复的依据是纯函数算例与宿主行为的推断（`adjustResize` 是 WebView 最常见的
  行为，但 dsh-Go 的 `app/` Dart 源码本轮仍未能检出，无法确认）。
- 未做 `message` 级原生贡献（B-lite）。

## 2.2.1

**主题：按 B 路线复裁结论收尾 —— 两处为「网页岛」铺路，一处把安全加固钉死。**

起因是重新评审 dsh-Go 原生插件壳（B 路线）。这次把 `ccch1mneyyy/dsh-Go` 的
`sdk/plugin-kit`、`docs/plugins`、`runtime/bridge` 全部拉到本机逐条对照，结论是
**B 重写不可行**：桥接的可取文本只有 `WANTS = ["draft","clipboard","message"]`，
全仓 `selection` 命中全部是**文件选择**，不存在"文本区间"原语 —— 也就是说原生侧
只能"对整条回复追问"，做不出"对选中的那半句追问"，而那正是本插件的名字。

同时纠正了上一轮评审里我自己的两处错判（F1 是"复用率为 0"而非"路线不可行"；
F3 已被源码证伪：原生侧用 token 换 cookie，且 B 走进程内调用不经 HTTP 围栏）。

### 新增

- **网页岛兼容**：dsh-Go 的 web island 用 CSS 变量 `--dsh-go-island-top` /
  `--dsh-go-island-bottom` 描述原生顶栏与输入框裁出的范围。浮层现在读取这两个值
  （经 `getComputedStyle`，读不到即 0）并计入底距；`data-island-bottom` 可在
  DevTools 里核对。普通浏览器里两个值都是 0，位置与 2.2.0 完全一致。
- **无选区提问**：`/ask` 不再因为 `selection` 为空而拒绝（问题仍必填）。
  手机没有 `Alt+Q`，而**岛内 DOM 根本不含聊天正文**（`getSelection()` 恒空），
  所以"不引用任何文字直接提问"是部分用户唯一的入口。提示词里用一句
  `(no selection: answer the question on its own)` 明说，而不是留一个空围栏块
  被模型误读成"截断的上下文"。
- 手机常驻入口在无选中时**直接打开提问弹层**（此前只弹一句手势提示，等于一个
  只会自我解释的按钮）；弹层里引用区改为一行说明"没有引用任何文字，可以直接提问"。

### 测试

- 新增「无 Origin 的写请求必须 403 `no-origin`」回归（`/config`、`/ask` 各一条，
  外加"读请求仍放行"）。**这条安全侧明确要求固化**，防止将来有人为兼容某个原生
  客户端把围栏悄悄放宽 —— 2.2.0 的 F5 恰好也封死了原生壳复用 HTTP 路由的路径。
- 新增 12 条岛/空选区用例：`islandInsets` 六种输入（px、纯数字、负值、不可解析、
  读取器抛错、读取器缺失）、四个源码钩子、以及"空选区仍能 start"。
- 四套件：verify 69 / contract 1512 / float-placement 142 / smoke 350，全绿。
- `NODE-HOST-CONTRACT.md` 的源码行号锚点再次随位移同步（13 处，逐条校验唯一性）。

### 仍未验证（如实标注）

- 仍然**零真机**。岛的首帧（官方估 200MB / 1–3 秒）、4 Hz 观感、SSH 主机能否装桥，
  全部未实测。
- **`app/` 的 Dart 源码本轮没读到**（`--filter=blob:none` 的克隆需要按需取 blob，
  连接被重置），所以"原生聊天界面能否长按选字"无法确认。但即便能，桥接协议是闭集
  （`WANTS` 三项 + 封闭的 `ViewNode` 联合），没有传递文本区间的字段 —— 要翻案需要
  App 与桥接协议同时升级，属上游工作。
- 未做 B-lite（`message` 级原生贡献）。它需要先接受"整条追问"的产品语义，
  且新代码量估 600–1200 行起，不适合与本次补丁混在一起发。

## 2.2.0

**主题：手机适配（dsh-Go 网页版）。起因是一轮技术方案评审 —— 三份独立评审指向同一件事：这个插件从来没为手指设计过。**

评审对象：本插件 2.1.15 × dsh-Go（`ccch1mneyyy/dsh-Go`，Android + Flutter + 内嵌 Linux 运行时，
2026-11-12 的仓库状态）。路线结论是**只做网页版（WebView）适配**：原生 Flutter 界面不会加载
`dsh.client.platform = web` 的浏览器产物（`client.js` 靠 `window.__ModuleLoader__` 注册，原生侧没有它，
且整体缺席不报错），而桥接侧没有"文本选区"原语 —— B 路线（原生插件壳）等于重写客户端。

### 修复

全部有静态证据与回归用例；**真机仍未验证**，逐条在下方标注。

- **F1 长按选字被插件菜单抢走**。手机长按就是 Android 自己的文本选择菜单，而 `contextMenu: true` 会在
  选区合格时 `preventDefault()`，把「复制 / 翻译 / 全选」换成插件菜单；两个菜单还抢选区正下方同一块地方。
  现在**粗指针（`pointer: coarse`）下不再接管 `contextmenu`**，入口交给触发条与常驻胶囊。
- **F2 窄屏几何恒失效**。原模型是右锚定预留带：`avail = frame - 8 - lane`，再 `max(240, avail)`。
  360px 手机上 `avail` 恒为负 → 夹到 240px 下限 → `bleeds = true`，卡片占 61% 宽压住刚选中的正文。
  新增 `floatSurfacePolicy`：粗指针 + `frameWidth < 480` + 无右栏 → 满宽 sheet（`frame - 16`，左右各 8px）。
- **F3 键盘弹出遮住输入框**。全库此前没有 `visualViewport`；`AskPopover` 按固定 420×300 定位后立刻
  `focus()`，而 Android 的布局视口不随键盘缩小 → 输入框落在键盘下面。新增 `keyboardInset()` 用可视视口
  之差算抬升量，弹层监听 `visualViewport.resize` 自动上移；手机端弹层满宽并限高。
- **F4 断连丢答案**。Host 在响应 `close` 时立刻 abort，客户端只有 `onDone` 落盘、`onError` 不落盘。
  Android 切后台属于常态，等于"答到一半刷新后消失"。现在 `onError` 同样 `syncPersisted()`。
- **F5 无 Origin 的写请求被放行**。`fenceVerdict` 在缺 `Origin` 时直接放行第一层。Android 上所有 App
  共享网络命名空间，回环不是应用边界；一旦宿主没挂 `connection`（插件只 warn 并降级为 fence-only），
  `/ask`（默认 `sideTools: inherit`）、`/config`、`/feedback`、`/reset` 会对同机任意 App 敞开。
  现在**非 `GET/HEAD/OPTIONS` 必须带 Origin**，否则 403 `no-origin`（新增错误码文案）。
  浏览器页面永远带 Origin，脚本与原生客户端不再被当作页面。

### 新增

- **手机常驻入口**：粗指针、无卡片、无弹层时，右下角出现「追问选中内容」胶囊（避让安全区）。
  此前手机上唯一的入口是"长按选字"——没有 `Alt+Q`、也没有任何常驻 UI，不知道手势的用户永远发现不了。
  有选区时直接开问；无选区时弹一句手势提示，而不是静默无反应。
- **触摸目标**：`@media (pointer:coarse)` 下按钮 / 胶囊 / 芯片最小 44px（原来约 26px）；
  `env(safe-area-inset-*)` 接入浮层与入口。
- **触发条位置**：粗指针下改到选区**上方**，避开 Android 的选择手柄与 ActionMode 工具栏。
- **承载面选择**：`frameWidth < 480` 时 `auto` 直接落 `flow`，不再先开 better-sidebar tab
  再等 600ms 回落（省掉一次可见闪烁）。

### 测试

- `test/harness.mjs` 的合成 window 补齐 `visualViewport` / `matchMedia` / `documentElement`，
  默认仍是桌面形态；请求默认带同源 `Origin`（模拟页面），需要省略的用例显式传 `undefined`。
- 新增 29 条手机用例：360px 选 sheet、479/480 阈值、有右栏不选 sheet、键盘 inset 四种输入、
  `pointer:coarse` 三条探测路径，以及九个必须真实存在于源码的钩子。
- 四套件结果：verify 69 / contract 1512 / float-placement 130 / smoke 345，全绿。
- `NODE-HOST-CONTRACT.md` 的源码行号锚点随代码位移同步修正（16 处引用，逐条校验唯一性）。

### 仍未验证（如实标注）

- **零真机**：本轮没有 Android 设备、没有 dsh-Go 构建，也没有一张手机截图。"键盘不遮挡""系统菜单不再被抢"
  是按代码推定的结果，不是实测结论。
- **未做**：①「无选区直接提问」需要放开 Host 对空 `selection` 的硬拒（契约变更，需单独立项）；
  ②断连后的终稿重取（需同 sessionId 缓存接口，与"断开即止"语义冲突，需与安全侧联合裁决）。
- dsh-Go **原生界面**里本插件整体不出现 —— 这是架构边界（`dsh.client.platform = web`），不是缺陷。

## 2.1.15

**主题：信任围栏说清"为什么拒"。起因是对最新版宿主做的跨端评审 —— 顺手测出一个把人引向错误配置项的 403。**

评审环境（实测，非笔记）：桌面壳 `0.2.2-rc.1`（`DeepSeek Harness.exe` 的 FileVersion），
它同时通过 `http://127.0.0.1:11685` 对外提供网页端 —— 也就是说今天**两端是同一份宿主代码、两个 origin**
（桌面窗口 `dsh-app://app/`，浏览器 `http://127.0.0.1:<port>`），而不是两个独立运行时。
`@deepseek-ai/dsh` 的 npm dist-tags 当时是 `latest=0.2.2-rc.1`，落在插件 `engines.dsh` 的
`>=0.1.2-rc.1 <0.3.0` 窗口内，无需放宽。

### 修复

- **F1 围栏把"Origin 不匹配"错报成"Host 不在信任范围"**。对运行中的 2.1.14 实测
  （`GET /sidecard-ask/api/ping`，围栏在 ping 之前生效）：

  | 请求头 | 2.1.14 结果 |
  |---|---|
  | 无 Origin | 200 |
  | `Origin: http://127.0.0.1:<port>` | 200 |
  | `Origin: dsh-app://app` | **403 +「Host 不在信任范围 …… 写进 trustedHosts」** |
  | `Origin: null` | **403 + 同一句** |
  | `Origin: http://evil.example` | 403（正确） |

  问题不在拒绝，在**文案**：`trustedHosts` 的条目会被解析成 authority，而自定义 scheme 与不透明源
  都没有 host 可匹配 —— 这句话指导的操作**永远修不好**这两种情况。现在判定拆到
  `fenceVerdict(req, trustedHosts)`（`index.js:1528`），返回 `no-host / bad-host / untrusted-host /
  cross-site / desktop-origin / foreign-origin / opaque-origin` 之一；403 响应体多一个
  `error.reason` 字段（`code` 仍是 `forbidden`，客户端 i18n 不受影响），每种原因有自己的中文文案。
  只有 `untrusted-host` 仍然提 `trustedHosts`。`isTrustedRequest` 保留为布尔外壳，调用点不变。

### 新增（测试）

- smoke 新增 13 条围栏断言（332 → **345**）：桌面 origin 与 `Origin: null` 各自给出 `reason`、
  桌面文案**不含** `trustedHosts` 且**引用** `dsh-app://app`、跨站/异源/端口不同源分别归到
  `cross-site` / `foreign-origin`、只有 `untrusted-host` 才提 `trustedHosts`、
  `fenceVerdict` 与 `isTrustedRequest` 两个出口共享同一判定。

### 新增（能力探针）

- `tools/compat-probe.mjs` 的版本表加入 `0.2.1-rc.5`（2.1.12 审计基线）与 `0.2.2-rc.1`（当前桌面壳）。
  对已发布产物跑完的结果：**17 项派生能力位在两个版本上逐项相同**
  （`clientBundle / overlaySlot / composerSlot / settingsPage / zoneAnchor / nativeRightbar /
  submitUsing / submitRetain / archiveGate / streamFrames / sideEngine / providerCaps /
  toolRegistry / pluginRoutes` 全为 true；`durableChunks` 与 `liveChild` 在两版都为 false ——
  这两项是长期存在的能力缺口，插件本来就有降级分支，不是本轮引入）。
  结论：**0.2.1-rc.5 → 0.2.2-rc.1 之间没有影响本插件的 API 漂移**。

### 文档

- `NODE-HOST-CONTRACT.md`：闸门 1 一节改写为 `fenceVerdict` 的七个 reason，并明确
  「403 响应体现在带 `error.reason`」这条契约补充（2.1.15 起）。

### 未验证（如实标注）

- **桌面窗口实际发出的请求头**没有抓到：从进程外无法看到 Electron 的 `Origin`。若桌面外壳把
  `Origin: dsh-app://app` 原样转给本地 HTTP 服务，`/ask`、`/state`、`/config` 会被围栏 403。
  插件目前用 `document.baseURI` 相对路径（走自定义 scheme），所以线上是可用的；改成绝对地址才会踩，
  而首次出现的场景任何配置都修不好 —— 这也是 F1 的价值所在：至少现在错误会自己说清原因。
  验证方法：桌面窗口 DevTools → Network → 任一 `sidecard-ask/api/*` 请求 → 看 Request Headers 的 `Origin`。
- 真实浏览器 / Electron 的点按与流式观感本轮未跑（没有浏览器自动化）。

## 2.1.14

**主题：选区动作条默认只留主按钮。功能一个没删，改的是默认值。**

### 变更（默认值）

- **五个内置快捷动作默认关闭**：`quickActions[*].enabled` 在 Host 的 `DEFAULT_CONFIG` 与 Client 的
  `CLIENT_DEFAULTS` 两处同步改成 `false`（契约测试断言两边逐项一致）。选中文本后浮出的面板里
  只剩「追问选中内容」，`解释 / 翻译 / 总结 / 润色 / 纠错` 收进设置页。
- **为什么**：这条面板与页面里其它选中工具条（DSH 自带的、其它插件的）共用同一个选区锚点，
  一排胶囊画在同一点上会被读成"叠字"。用户在真机上看到的正是这个形态——`解释/翻译/总结` 互相压字、
  而 `润色/纠错` 干净，说明另有一条更短的（3 项）工具条压在同一处。这里要说明：**不是本插件的布局问题**，
  `.dsa-quickbar` 是 `flex-wrap:wrap`、`.dsa-chip` 带 `white-space:nowrap`，芯片之间只可能换行、不会重叠。
  默认收起主按钮以外的部分，是把"第一次打开就能用"的确定性放在"一排胶囊的丰富度"之前。
- **影响面**（三条都写清楚，别让人以为功能没了）：
  - 新装 / 未自定义过的账号：默认就是主按钮一个。
  - **已经存过 `quickActions` 的账号不受影响**：持久化列表整份覆盖默认值。想按新默认走，
    在设置页「重置」一次，或逐项关掉。
  - 能力没变：设置页能逐项打开；`Alt+1…5` 只对**已启用**的动作生效。

### 修复（连带，都是这次改动暴露出来的）

- **文档锚点重算**。`index.js` 因新增注释整体后移 7 行，`NODE-HOST-CONTRACT.md` 里 24 处
  `` `file.js:NNN` `` 引用全部重算。方法是「取 HEAD 里该行的原文 → 在新版里找同一行」，
  **不是**加偏移量（偏移量在同一次提交里既有增行又有改行时必然算错）。其中 1 处
  （localStorage 键那张表）原文恰好是 `onClick: async () => {` 这种重复出现的行，文本匹配会挑错邻居，
  改为按内容定位到键声明所在行。verify.mjs 的锚点守卫由红转绿即为本项验收。
- **两处测试的假设更新**：contract 的芯片 UI 用例改为显式启用五个动作（它验的是**能力**，不是默认值，
  默认值另有断言）；smoke 的 `/reset` 用例改为断言「五个动作还在、但默认关闭」——否则重置后
  设置页就没有可重新打开的条目。

## 2.1.13

**主题：工程流程与可访问性补课。功能逻辑一行未改 —— 改的是"改错了会不会被发现"和"键盘 / 读屏用户能不能用"。**

本轮起点是一次**针对本仓库自身**的只读审查（只看有没有可优化处，不动代码）。结论先说清：
功能与健壮性没有必须修的缺陷 —— 2009 条断言全绿，两端 cleanup 完整，宿主 / 客户端 31 个配置键
逐一比对一致。可优化点集中在工程流程与无障碍两块。下面每一条都注明为什么是现在，末尾单列
**刻意没做**的事，避免下一轮重复讨论。

### 新增（流程）

- **P-01 CI 门禁**。新增 `.github/workflows/test.yml`：push / PR / 手动触发，node `20 / 22 / 24`
  三个版本，外加一个 `windows-latest` 作业（宿主半有 Windows 专属 mode 语义：`chmod` no-op、
  路径分隔），矩阵 `fail-fast: false`。此前这套约 19 秒的测试**只在维护者手敲 `npm test` 时生效**；
  2.1.9 那 23 处文档锚点漂移，就是"只在本地跑"能漏掉的那类回归。仓库零运行时依赖、
  零 devDependencies、零构建，所以作业里没有 `npm ci`，也没有 cache。
- **P-02 locale 单一事实源**。新增 `tools/gen-locale.mjs`。背景：47 个发布键在 `client.js` 的
  内嵌 DICT 和 `locale/*.json` 里各存一份，`verify.mjs` 只能拦住"两边**矛盾**"，拦不住
  "同一句话要手改两处"这笔持续成本。现在 DICT 是唯一来源，`npm run gen:locale` 重生成，
  `--check` 已并入 `npm test`。生成器不是"重排一遍"：它已验证能**逐字节复现**现有两个文件。
  子集范围与键顺序仍由被跟踪的 JSON 拥有 —— 那是"对外发布哪些字符串"的决定，不该由脚本决定；
  某个键从字典里消失时脚本报错退出，而不是静默删掉一条已发布的字符串。
- **P-03 锚点守卫补盲**。`verify.mjs` 原有的文档锚点检查要求引用**旁边有符号名**
  （`symbol（index.js:NNN）` 或 `` `index.js:NNN` `symbol` ``），prose-only 的
  `` 见 `index.js:2928` `` 完全无守卫。新增一条"引用不得越过文件末尾"的检查：
  它抓得住"函数被删掉"这个真正的失效模式，又不强求把散文改写成机器可解析的形状。

### 新增（无障碍）

- **A-01 状态播报**。答案卡片此前**全文件 0 处 `aria-live`**，读屏用户提问后拿不到任何反馈。
  新增每卡一个 `.dsa-sr-only` 的 `role="status"` 区域，只播报**粗状态**
  （作答中 → 已完成 / 已停止 / 作答失败）。刻意**不**把 live region 套在答案正文上：
  正文每 50ms 推一批 delta，那样会让读屏反复重读一段越来越长的答案，比不播报更糟。
  失败卡片在这里单独走 `errorTitle` —— 卡片底部为了兼容历史外观仍显示"追问"，
  不给这个分支的话，读屏用户永远不知道答案是失败的。
- **A-02 弹窗焦点**。`AskPopover` 补上 `aria-modal="true"`（两个确认框本来就有，只有它漏了）；
  三个弹窗共用新增的 `useDialogFocus`：`Tab` 在弹窗内循环，关闭后焦点**归还给打开它的元素**。
  在此之前 Tab 会直接走到弹窗背后的页面（"模态"删除确认还开着，焦点就能跑进主对话输入框），
  关闭后焦点落在 `document.body`，键盘用户得重新走一遍页面才能回到触发按钮。
  打开者已被移除时（卡片自己把对话框删掉了）跳过归还，而不是抛错。

### 修复（工程整洁）

- **Q-01 缩进漂移**。`client.js` 中 `errorFeedbackInvalid`（zh / en 各一处）与
  `FEEDBACK_DEFAULTS` 三行缩进与同块不一致；随 `.editorconfig` 一并修正。
  刻意**不**做全量 prettier 重排：8200 行的整文件空白 diff 会把真实改动淹没，评审无法复核。
  要的是"别再漂"，不是"重排一遍"。
- **Q-02 归档边界写明**。`.compat-report/`（40 个文件：探针脚本 + 原始 JSON + 截图）与
  `design-preview/`（15 张方案比选图）属于过程证据。新增 `docs/archive/README.md` 说明
  其中的 `index.js:NNN` 锚点**指向当时那版源码、不要"修正"**（改了等于篡改记录），
  并对两者设 `export-ignore`：源码压缩包不再带这 1.5MB，npm 包本来就不含（`files[]` 是白名单）。
- **Q-03 快捷键解析缓存**。`onKeyDown` 挂在 `document` 的捕获阶段，页面里**每一次按键**都会
  重跑一遍 `split` / `trim` / `toLowerCase` 去解析同一批 accelerator 字符串（主快捷键 +
  每个快捷动作各一条）。改为按字符串记忆化。`quickActionsOf` 刻意**不**缓存：它的输出含
  `t()` 文案，而语言切换不会改变 config 数组的身份 —— 过期标签比省下的一次分配更糟。
- **Q-04 README 首屏**。README 开头原本是 **1.8.4 / 1.8.0 / 1.5.0 / 1.4.0 四段「增强一览」**，
  加上两次改名的历史 —— 插件已经是 2.1.13，第一次打开仓库的人要先读四段历史才能看到"怎么装"。
  这 39 行原样搬到 `docs/release-highlights.md`（逐字未改写），README 首屏换成三行指针。
  README 1148 行 / 107KB。

### 刻意没做（下一轮别重复讨论）

- **不把 README 正文的章节搬进 `docs/`**。看起来更"整洁"，但 §5.x（宿主适配核对）、§九（自测要点）、
  §10.1（自测脚本配方）**全都被冻结的审计报告引用**：`CROSS-END-AUDIT-2.0.2.md:135` 写着
  "README §10.1 自测配方已失效"，`CROSS-END-AUDIT-2.1.1.md:201/252` 写着 "README §5.4 / §5.5"。
  搬走正文只有两种结果——要么让这些记录指向不存在的位置，要么回头去改审计记录，
  而后者正是 `docs/archive/README.md` 明令禁止的事（改了等于篡改当时的记录）。
  所以只搬了没有任何入站引用的首屏横幅。
- **不引入构建步骤去拆 `client.js`（404KB / 8219 行）**。实测 V8 编译该文件中位 **0.2ms**
  （惰性解析，不执行的函数不编译），真实成本只有 **90.8KB brotli** 传输字节，本地 / 内网部署无感；
  为它引入 bundler 会直接破坏写进文件头的"单文件、无构建、无 client 依赖"设计。
- **不把 `CHANGELOG.md` 移出 npm 包**。136KB 在 tarball 里 gzip 后约 40KB，而包内发布说明对
  npm 使用者是有用的；删掉的收益抵不过损失。
- **不重写 `index.js` 里手写的 SMTP 客户端**。那是"连不上 SMTP 也要能降级为复制文本、
  不引入依赖"的权衡结果，不是失控。

## 2.1.12

**主题：三方独立评审（架构 / 安全 / 验收）报出的 11 条缺陷落地修复，其中两条 P1 都是"只有真机才会踩"的路径。**

触发是一次针对「最新版桌面端 + 网页端」的专项评审。宿主事实先摆清：桌面端 app.asar 内是
`@deepseek-ai/dsh-desktop-runtime` **0.2.1-rc.5**（hostProtocolVersion 4），网页端共享依赖树是
`@deepseek-ai/dsh` **0.2.2-alpha.2**，而 2.1.10 的文案声称对齐 **alpha.3** —— 同一份插件同时跑在
三个宿主版本上，而 1986 条断言只建模了其中一种能力位形状。本轮修的是能静态确证的那部分。

### 修复（阻断）

- **F1 断连后写死 socket（可拖垮整个宿主进程）**。`handleAsk` 的 `res.on('close')` 只
  `controller.abort()`，`sink.end()` 要等 `engine.ask` 结算；而 `res.write` 对已销毁的 socket
  **不抛错**，是异步 emit `'error'`，全文件又没有 `res.on('error')` —— 未处理的 error 事件按
  Node 语义是 uncaughtException。现在 `error` 与 `close` 两条路都走同一个 `abandon()`
  （先 `sink.end()` 再 abort，`end()` 幂等）。
- **F2 A3 把绑定地址并入信任集，却没有和鉴权闸门联动**。`trustedHostsOf()` 三条分支最后都
  `return bindAuthority()`，与 `connection` 服务是否存在无关；而 `authRejection()` 在闸门缺席时
  直接放行（代码注释自称"WEB 端的正常形态"）。两者叠加：绑到具体内网地址 + 闸门缺席 =
  **同网段任意主机可无鉴权调用 `/state`、`/config`、`/ask`**，而 2.1.11 的默认 `sideTools`
  已是 `inherit`，子代理直接继承父代理全部工具（含 bash/写盘）。现在闸门缺席时只信任回环，
  `/state.provenance.authGate` 如实报 `host-gate` / `fence-only`。

### 修复（中危）

- **F3 历史轮没有围栏**。R-02 只给选区加了长度自适应围栏，`history` 的 `Question:/Answer:`
  仍然拼在顶层指令区；而上一轮答案可以逐字引用 `web_fetch` 抓回来的网页文本 —— R-02 关掉的
  注入通道一回合后自己又开了。现在历史块有自己的围栏，长度按**历史自身**的最长反引号串 +1。
- **F4 R-10 的备份文件没设权限**。`copyFileSync` 不带 mode，而主文件专门写了 `0o600`，备份里
  却有 SMTP 明文密码。补 `chmodSync(backup, 0o600)`（Windows no-op）。
- **F5 网页端的 profile 隔离实际没生效**。R-03 的修复依赖宿主的 `profileContext` 服务：桌面端
  有（47 处引用），网页端依赖树里 **0 处**、也不设 `DSH_PROFILE`，于是两端一直共用
  `config.json`。不按端口派生假 profile（本机端口换过 5 次，会导致设置静默丢失），改为新增
  `profileSource()` 并在 `/state.provenance.profileSource` 如实上报
  `profile-context` / `env` / `shared`。
- **F6 持久化 `readonly` 的升级陷阱**。2.1.10/2.1.11 只改了补丁默认值，用户 profile 里存着的
  `readonly` 仍然生效，而两端宿主都没有只读载体 → **每一次追问都被拒绝**。这里刻意**不**自动
  改写为 `inherit`：那是未经同意扩大子代理权限。改为 `/state.capabilities.readonly` 上报
  `{requested, viable, carrier}`，设置页在"只读且无载体"时当场显示 ⚠ 警告。

### 修复（低危 / 文档纠错）

- **F7 `cancel()` 的 JSDoc 与实现相反**：注释写"不带 sessionId 仍放行"，实现一律拒绝。
  注释已改，README §14.17"老客户端仍可取消"一并更正，并补"不带/带错/带对"三条断言。
- **F8 iframe 内选区不触发**属功能边界：README §14.18 写明只支持主文档选区（跨源 iframe 在
  浏览器里本就拿不到选区）。
- **F9 "设置页的 `inherit` 仍需显式确认"说得过满**：那是客户端保存时带
  `confirmInheritTools: true` 标记、宿主只校验字段存在，不构成身份校验也没有弹窗。2.1.10 条目
  已就地加更正说明。
- **F10 跨端历史同步的注释假设不成立**：桌面 `dsh-app://app/` 与网页
  `http://127.0.0.1:<port>` 是两个 origin ⇒ 两套 localStorage，`storage` 事件不跨端，只有同端
  多标签才同步。注释已改，README §14.21 写明。
- **F11 文档行号锚点**：本轮代码改动使 22 处 `index.js` / `client.js` 行号引用漂移，已按
  `test/verify.mjs` 的锚点守卫逐条重算（29 处引用重跑 29/29 命中）。

### 测试

`test/harness.mjs` 的假 `ctx` 只提供 `ctx.webServer` 属性、`ctx.get('webServer')` 返回
`undefined`，导致 `bindAuthority()` 在测试里恒为空数组 —— A3 这条路径过去**在测试里根本不可观测**。
现在两个入口指向同一对象，A3 的回归才真正有效。另补：SSE `error` 事件、历史围栏、
`capabilities.readonly` 两种载体、`profileSource` 三种来源、备份文件 mode、`/cancel` 归属三态。
四套自测：68 + 1510 + 100 + 331 = **2009** 条断言全绿。

### 未验证

真机 GUI 仍未跑（桌面端 1067 需登录、重启 DSH 需用户同意）：局域网免鉴权、断连不崩、
桌面端 SSE 逐块透传三条都只在测试替身上验证过。alpha.3 与 0.2.2-rc.1 源码不可得，R-06 的
`end.outcome` 与能力位差异无法复核。

## 2.1.11

**主题：修 2.1.10 的漏改——bundle 补丁仍在把默认值钉回 `readonly`，导致默认配置下每一次追问都被拒绝。**

2.1.10 把代码默认值改成了 `inherit`，也改了文档，但漏了 `cordis.patch.yml`。补丁是**默认值层**，
合并时覆盖 `DEFAULT_CONFIG`，所以在当前宿主（0.2.2-alpha.3，`SubagentCapabilities` 无
`toolFilter`/`persona`）上 `sideTools` 实际仍是 `readonly`，`/ask` 一律返回
`readonly-unavailable`，一个子代理都不起。四套自测 1981 条全绿也没抓到，因为它们只断言
「补丁里有 `trigger: selection`」，从不比对补丁值与代码默认值。

### 修复

- **P-01 补丁默认值与代码对齐**：`cordis.patch.yml` 的 `sideTools` 改为 `inherit`。**注意**：
  已有 `<DSH_HOME>/sidecard-ask/config.json` 里持久化的 `readonly` 仍然优先，升级后需在设置页
  把「侧边工具」切到「继承父代理」，否则仍会被拒绝（拒绝文案会直接告诉你这么做）。
- **P-02 `readonly-unavailable` 的客户端文案**：`ERROR_CODES` 只登记了 `no-readonly-guard`，
  英文界面下这条最常见的拒绝会退回宿主中文。现在补上中英文案并指明改法。
- **P-03 README 三处纠错**：第十二章不再说「默认只读 / 只读白名单」（该白名单不存在，`readonly`
  现在是无载体即拒绝）；第 70 行不再说补丁「给出全部默认配置」（实际 12 个键，其余取代码默认值）；
  围栏描述改为「选区最长反引号串 + 1」，与 R-02 的实现一致。
- **P-04 测试补上盲区**：`test/verify.mjs` 新增「bundle patch ↔ DEFAULT_CONFIG」一致性断言——
  补丁里的每个键必须是真实配置键，值必须等于代码默认值，任何有意的差异必须登记在
  `PATCH_DEFAULT_EXCEPTIONS` 里，且例外表本身会被检查是否失效。这条断言若在 2.1.10 就存在，
  P-01 会被当场拦住。
- **P-05 文档行号锚点复核**：本版 `client.js` 增行使 `NODE-HOST-CONTRACT.md` 两处引用漂移——
  §11.2 回退链起点 7591→7598、`PERSIST_KEY` 6071→6078，已对齐；其余 27 处引用逐条比对源码，
  均仍指向所声称的符号。

## 2.1.10

**主题：把专家评审的 9 项修复落地——只读承诺改为失败关闭，注入面、profile、宿主 API 三处对齐 0.2.2-alpha.3。**

触发是一次三线独立评审（架构 / 安全 / 验收）。结论是「能加载、无硬崩」，但默认配置对
0.2.2-alpha.3 不成立：`SubagentCapabilities` 只有 `{agentOptions, agentPreset, outputSchema,
depthLimit}`，`toolFilter` 与 `persona` 都不存在，于是 `sideTools: readonly` 从来没有真正生效过。

### 修复（阻断）

- **R-01 只读必须失败关闭**。`readonly` 现在只有两条载体：配置的 `sideAgentPreset`（宿主
  真的广告 `agentPreset`），或宿主真的广告 `toolFilter` 且白名单非空。两者都没有时返回
  `readonly-unavailable` 并**不启动子代理**——不再静默继承父会话工具（在 danger-full-access
  下子代理可以写盘、跑 bash，而卡片只说「unsupported」）。同时把默认值从 `readonly` 改成
  `inherit`：宿主没有载体这件事不该由用户猜。设置页的 `inherit` 仍需显式确认。
  （**2.1.12 更正**：这句当时说得过满。所谓"确认"是客户端保存时带 `confirmInheritTools: true`
  标记，宿主的 `400 privileged-key` 也只校验这个字段——它防的是误调，不构成身份校验，也没有任何
  确认弹窗。代码注释与 README §14 已按此更正。）
- **R-02 选区围栏可被闭合**。原来固定三反引号，选区里出现三反引号就能提前结束数据块、把
  后半段变成顶层指令（选区可以来自网页/文档）。现在围栏长度 = 选区里最长反引号串 + 1。

### 修复（中危 / 低危）

- **R-03 每个 profile 的配置终于分开了**：`configFilePath()` 只读 `DSH_PROFILE`，而宿主进程
  从不设置该变量，per-profile 文件从未生效。改为优先读 `profileContext` 服务，env 仅作回退。
- **R-06 end 帧的结束原因**：0.2.2 的 end 帧带 `outcome: {kind}` 而无 `stopReason`，SSE 的
  `status` 现在两者都读（`abandoned` 映射为 `aborted`）。
- **R-04 点名的会话必须真的是它**：`/ask` 曾接受任意 `sessionId`，点名一个宿主不认识的
  会话时回退到「第一个活跃会话」作答——猜中的 id 就能把答案挂进别人的对话。现在点名却
  找不到会话时返回 `parent-session-unknown` 并拒绝，不再借用；不点名（老客户端）仍走原回退。
- **R-09 只读白名单**：移除 `todo_write`（它会改待办列表）。
- **R-10 降级不再静默丢配置**：保存时若发现旧文件里有本版本不认识的键，先写
  `config.<profile>.json.bak-<时间戳>` 再覆盖，并 warn 出掉了哪些键。
- **R-11 请求体过大返回 413**（原来一律 400）。
- **A3 信任围栏认宿主绑定地址**：`webServer.host/port`（来自配置，不可被 `Host` 头左右）在
  非回环且非通配时自动加入信任集，绑到具体内网地址的部署不再连 `/ping` 都被 403。
- **A6 客户端注入包名**：`dsh-client-ui-slots` 在 0.2.2 不存在，改为 `dsh-client-ui-renderer`。
- **R-07 文档纠错**：README 里「探针拒写」兜底从未存在（`CHANGELOG.md` 早期条目自己记过
  这句是错的），连同设置页提示一起删除，改为如实描述「无载体即拒绝」。

### 文档与发布物卫生

- **行号锚点全部重新对齐**：`NODE-HOST-CONTRACT.md` 引用的 29 处 `index.js:…` / `client.js:…`
  逐条按本版实际行号核对（本版 `index.js` +202/−25、`client.js` +12/−7，锚点必然漂移；
  2.1.9 就曾整批漂移而无人发现）。同时给 `test/verify.mjs` 加守卫断言：文档里
  `symbol`（`file.js:NNN`）形式的 15 处引用一旦与源码不符即失败，锚点不再能静默腐烂。
- **清理悬空引用**：`screenshots.json` 列了 6 张截图、仓库里实际只有 4 张，删除两条从未
  存在过的条目（该文件不在 `files[]` 内，属于仓库侧资料，不影响安装）。
- **行尾统一**：新增 `.gitattributes`（`* text=auto eol=lf`）。2.1.9 的发布包里
  `CHANGELOG.md` 与 `locale/*.json` 混进了 CRLF、与仓库内容不一致；本版起打包行尾与仓库同源。

### 测试

`test/harness.mjs` 的能力位改成真机形状 `{agentOptions, agentPreset, outputSchema, depthLimit}`，
补了三组回归：无载体时 `readonly` 拒绝作答、真机能力位下拒绝、有载体时白名单照常下发。
四套自测：61 + 1508 + 100 + 312 = **1981** 断言全绿（新增 R-02 围栏注入、R-04 未知会话、R-10 未知键备份、R-11 413 四组回归，另加设置页提示语义断言）。

## 2.1.9

**主题：承载面适配对齐 dsh-better-sidebar 0.28.2，修掉两个已复现的用户可见缺陷。**

触发是一次专家评审（架构 / 安全 / 验收三线独立复核）：0.28.x 把 better 的 tab 从它自己的
workbench 搬进了 **DSH 原生右栏**，而本插件仍按「better 是一个独立面板」建模——落点矩阵、
`dockRail` 锚点、tab 归属、菜单入口四处同时失真。四个发布闸门当时全绿（1928），
但绿只证明旧契约面没坏。

### 修复（适配）

- **A1 跨会话关闭/删除不关 tab**：归属从进程级单槽 `cardId` 改为按 `(kind, session)` 记录
  （`owners` Map）。单槽在跨会话时会误判「别的卡拥有它」，让 A 会话的 tab 永远关不掉。
  会话未知（历史条目、幽灵 id）时仍退回单槽，保住 2.1.5 R2 的归属语义。
- **A2 重载后的幽灵面板没有出口**：无主 body 现在渲染「关闭此页」；**只有本页真的挂载过**
  该 tab 才自动关闭。宿主会持久化栏布局，别的窗口恢复的同一张 tab 不会被本页抢走。
- **A3 dockRail 铺到别人的页面上**：`CardHost` 根节点声明 `data-dsa-card-id`，
  `findRail` 拒绝不属于本层卡片的 body；全部候选被占时 `data-dsa-dock="occupied"`，浮层保持浮动。
- **A4 `+` 菜单里的空页胶囊**：better 描述符加 `hidden: true`——保留 `openTab` 可用，只是不再进菜单。
  原生 guide 那一条缺宿主语义材料，仍会显示，已记入 README §5.6「仍未验证」。
- **A5 禁用态被误判成故障**：`available()` 读 0.28.x 的 `isTabEnabled`，禁用即 `reason='tab-disabled'`，
  `auto` 直接落浮层，不再先挂 600 ms 再报「承载面未证实」。
- **A6 非当前会话的卡被证明迁走**：宿主对非当前屏的 `openTab` 是排队而不是拒绝，渲染证明
  现在只对当前屏会话武装。
- **A7 自检看不清真相**：上报增 `railTabs`（宿主清单里本插件行数）与 `mountedTabId`。

### 修复（安全 / 归属）

- `/config` 改 SMTP 主机/端口/TLS/账号任一项 → 已存授权码作废（凭据不再跟随新目标外送）。
- `/config` 的 `sideTools: "inherit"` 需要 `confirmInheritTools: true`（防误触；不是安全边界）。
- 只读护栏 **fail-closed**：注册表答了却认不出只读工具时拒跑（新错误码 `no-readonly-guard`，
  客户端中英文案 + 错误码分类已补），不再静默继承父会话全部工具。
- `cardId` 不可预测；better tab 标题不再携带问题原文；`tab.meta.cardId` 校验归属会话。
- `closeRailRow` 容忍带 `dsh-better-sidebar:` 前缀的 kind；`/ask` 的 start 帧回带
  `parentSessionId` / `requestedSessionId`，跨会话作答可被看见。

### 新增（行为）

- **答完自动展开卡片**：浮层默认是胶囊（一行状态），答案在那里只看得到「已完成」三个字。
  现在回答结束（`done` / `stopped` / `error`）时自动把浮层切到卡片形态并展开该卡，
  答案内容直接出现在侧边卡片里。设置页新增「答完自动展开卡片」开关（默认开）；
  置 `autoExpandOnDone: false` 可恢复旧行为（始终停在胶囊，点一下才展开）。
### 闸门

- `node test/verify.mjs` → 58 / 0
- `node test/contract-test.mjs` → 1499 / 0
- `node test/float-placement.mjs` → 100 / 0
- `node test/smoke-test.mjs` → 291 / 0
- 合计 **1948**（2.1.8 基线 1928，新增 20 条：hidden、禁用门、SMTP 换目标清密码、
  inherit 确认、`no-readonly-guard` 拒跑等）。

### 未执行

真实浏览器/Electron 点按与视觉、桌面 profile、macOS/Linux 均未验证；详见 README §5.6。

## 2.1.8

**主题：交付《非 Node 宿主契约》文档，无代码改动。**

本轮没有功能与缺陷修复，发布物只多一份文档（`NODE-HOST-CONTRACT.md`，392 行），
内容是从本插件 2.1.7 的真实调用点反推出来的宿主契约面：需要宿主实现什么、
语义边界在哪、少了会怎样、如何验收。写它的直接起因是「用 Go 写一个 DSH 宿主」
这个需求——结论是纯 Go 宿主无法复用本插件代码，必须先把契约对齐再谈实现。

### 新增

- **`NODE-HOST-CONTRACT.md`**（已加入 `files`，随包发布）。分 14 节：
  - 硬依赖与软依赖分层表（L1–L11）：只有「运行时 + `(req,res)` 语义」与
    「前端模块加载器 + 具名槽位」是硬的，其余全部可降级。
  - 插件真正触碰的 `req`/`res` 成员**全量 13 个**、`ctx.*` **全量 7 个**——
    照这张表实现即可，不必复刻 Node 的 HTTP 类。
  - 8 个 API 方法的动词/鉴权/语义表；`ping` 是唯一免鉴权的动词。
  - `connection.requestRejection` 的 6 种返回值语义（含 fail-closed 与
    「服务缺失即放行」这条最容易做空的路径）。
  - SSE 帧格式、15 s 心跳、`res.write` 必须即时刷出的理由。
  - 两代子代理 API 形状、`delivery:'caller'` 的产品语义、工具白名单的交集规则。
  - 路径与原子写（`$DSH_HOME` 空白算未设置、profile slug 正则、0700/0600/rename）。
  - 前端契约：`__ModuleLoader__`、`/plugins` 与 rev、槽位回退链、右栏 DOM 标记、
    localStorage 键与预算。
  - **V1–V8 验收清单**（可直接 curl）与 **10 条反模式**。

### 说明

- 代码、API、行为与 2.1.7 完全一致；本版仅为把文档纳入发布物并让仓库与 npm 对齐。
- 文档里凡未经实测的推理都显式标注为 `[推断]`，不当作契约引用。

## 2.1.7

**主题：修复「技术方案评审团」在 0.2.1-rc.5（桌面 Electron 44.7.0 / 网页端同源）上复核出的 8 条缺陷。**

### 修复

- **A1（中）页面重载后右侧栏留下关不掉的「幽灵面板」**。宿主会持久化栏布局，重载
  后把插件的 tab 还原出来；而「哪张卡拥有它」（`surfaces.native.cardId`）是进程内存，
  卡片本身也不持久化。旧归属门是「`cardId !== card.id` 就拒绝」，于是没有卡片认领、
  也永远关不掉，面板长期渲染「该卡片已关闭」。现在归属门改为**已知别的卡拥有才拒绝，
  无主时按 kind + 会话定位**；并在注册完成时、以及 900 ms 后各清扫一次无主的同 kind
  tab（绝不碰其它插件的 kinds）。
- **A2（中）删除历史条目时孤儿 tab 不关**。`deleteRailTab` 与 `surfaces.better.close`
  在 `cardId === null` 时直接 return，删除后栏里留一块空面板。改为无主放行后，删除
  路径能真正清掉那张 tab。
- **A4（低）承载面标签标错宿主**。`CardHost` 过去读全局 `state.surface`；原生栏与
  better 镜像同时存在时，better 栏里的卡会被标成「原生右栏」。两个宿主槽现在都显式
  传自己的 `surface`，标签优先采用它。
- **A8（低）设置页文案仍写死 `0.2.1-rc.3`**。只读开关与 preset 提示改为「0.2.x 宿主
  均不支持（`0.2.1-rc.3` 实测、`rc.5` 复核）」。
- **CANCEL（中）`/cancel` 接受不带 sessionId 的调用**。run 有归属会话时，旧逻辑只在
  「两边都非空且不等」才拒绝，于是不带 sessionId 的调用能中止任意会话的子代理。现在
  只要 run 知道归属，就要求调用方给出**相等**的 sessionId，否则拒绝；老客户端一直带
  sessionId，不受影响。
- **AUTH-EDGE（低）`requestRejection` 的意外返回值被当成放行**。旧实现把任何非
  401/403 的值都当通过。现在只有 `undefined / null / false / 200` 算放行，其余按未
  认证（403）处理并留一条 warn；`connection` 服务缺失时的日志由 info 改为 warn
  （网页端就是这个形态，等于「没有宿主级认证」，不该静音）。
- **MULTITAB（低）跨页历史被「最后写者」复活**。桌面窗口与浏览器各持一份 store、每次
  写整个数组：A 删掉一条后，B 的下一次同步会把它写回来。现在监听 `storage` 事件，
  别的页面写盘后立即采用磁盘上的权威集合。
- **承载面未证实的空面板（低）**。卡被判定「承载面未证实」迁回浮层时，栏里那张 tab
  没有关闭，留下「已移到浮层」的空面板。迁移时同时请求两个宿主关掉自己的 tab。

### 评估后不改

- **run 没有归属会话时 `/cancel` 仍允许取消**。这类 run（宿主没给 sessionId、脚本
  直调）若一并拒绝，就只能等 120 s 超时才结束；归属会话已知时已经收紧，故保留。

### 验证

`verify 57 / contract 1487 / float-placement 100 / smoke 283 = 1927 全绿`。本轮净增
16 条断言：无主 tab 在注册时即被清扫且不碰其它 kind、删除历史条目时无主 tab 仍被
关闭、承载面标签跟随宿主而非全局偏好、`/cancel` 拒绝错会话与缺会话。

## 2.1.6

**主题：修复桌面端 0.2.1-rc.3 / 网页端 0.2.1-rc.4 与 0.2.2-alpha.2 上的 4 个承载面与会话归属缺陷。**

### 修复

- **S1（高）默认 better 承载面开第二张卡时第一张消失**。better-sidebar 0.28.2 把每个
  描述符镜像到 DSH 原生右栏，而该 tab 类型没有 `multiple`：同一 kind、同一会话只有
  一个 page 地址，第二次 `openTab` 会把这个地址导航到新卡。插件过去只在 native
  适配器做「迁回浮层」，better 适配器没有，于是第一张卡既不在栏里也不在浮层上，
  流式输出继续写进看不见的卡片。现在 `surfaces.better.open()` 与 native 一样，先把
  同会话其它 better 卡片迁回浮层并置 `open:true`。覆盖原生右栏为唯一地址的 0.28.x。
- **S2（高）关闭/删除卡片不会关闭 better 承载面的 tab**。0.28.x 的原生 tab id 由宿主
  mint（`tab1`…），插件传入的 seed id 被忽略，`closeTab(seed.id)` 是严格 no-op。
  `CardHost` 现在从宿主传入的 `props.tab.id` 记录真实 tab id，关闭/删除用它；未挂载
  过的卡片（刷新后恢复的栏 tab）按 kind + 会话在 `sidebarRight.openTabs` 清单里定位。
  `deleteHistoryCard` / `clearHistory` 也会释放没有活跃卡片的 better tab。
- **S3（中）显式 `native-rightbar` 下关闭/删除失效（2.1.5 R2 回归）**。宿主的 page tab
  把 `contentId` 固定写成 `sidebar://<kind>`，不是卡片 id；R2 用
  `entry.contentId === card.id` 判归属，匹配恒失败，关闭流程永远返回 false。现在
  归属只看适配器持有的 `surfaces.native.cardId`，定位按 kind + 会话；`releaseNativeTab`
  与删除路径随之恢复生效。测试替身也改为真实 `contentId` 语义。
- **S4（中）切会话后停止/改投用错会话**。卡片过去不记录发起会话；用户在会话 A 追问、
  切到 B 后点停止，`/cancel` 带的是 B，宿主 R6 归属校验按「没找到」处理，子代理继续
  跑到超时；「改到主对话」也会投进 B。卡片现在在创建时记录 `sessionId`，停止、关闭、
  删除、追问、重试、改投全部使用卡片自己的会话，并随 v3 历史持久化（旧条目无该字段
  时回退当前会话）。

### 验证

`verify 57 / contract 1475 / float-placement 100 / smoke 279 = 1911 全绿`。净增 21 条
回归断言：better 第二张卡迁移、真实宿主 tab id 关闭、非所有者不得替他人关 tab、
未挂载 tab 的删除释放、原生 `contentId=sidebar://kind` 下的关闭与删除、切会话后
`/cancel` 仍带原会话、v3 条目持久化与重放 `sessionId`。

## 2.1.5

**主题：修完「技术方案评审团」在 0.2.1-rc.3（桌面 Electron 44.7.0 / 网页端同源）上复核出的 8 条缺陷。**
四套脚本全绿（57 / 1454 / 100 / 279 = 1890），新增 10 条回归断言。

### 修复

- **R1（中）原生栏把卡迁回浮层时没展开，卡在两端同时不可见**。`surfaces.native.open()` 只把
  被挤出的卡 `surface` 改回 `'flow'`，但浮层只挂载 `surface === 'flow' && open` 的卡
  （`FloatingLayer`），于是那张卡既不在栏里、也不在屏幕上，流式输出还继续往它里面写。
  现在迁移时一并置 `open: true`。
- **R2（中）关 A 卡片会关掉 B 的 tab**。`close()` 认领 tab 的判据是"`contentId` 为空就算我的"，
  而单地址模型下栏里那条 tab 可能正显示另一张卡；`this.cardId` 已被清空时（页面重载后）
  就会误关别人的 tab，连带把别人的正文一起关掉。现在要求 `contentId === 本卡 id`，或
  宿主没报 `contentId` 且适配器仍持有本卡地址。
- **R3（中）删历史 / 删卡片不释放原生栏的 tab**。tab 是宿主自己的状态，不随 `store.cards`
  变化；删掉卡片后页面里留着一张渲染"已不存在卡片"的空壳，直到用户手动关。新增
  `releaseNativeTab(id)`，`deleteHistoryCard` / `deleteCard` / `clearHistory`（仅历史态卡）都会调用。
- **R4（中）设置页把只读开关标成"只读（推荐）"，而 0.2.1-rc.3 上它根本不生效**。
  宿主的 `SubagentCapabilities` 没有 `toolFilter`，`readOnlyToolFilter()` 返回的白名单会被丢弃，
  侧边作答实际继承会话全部工具——卡片上的 `toolFilter: 'unsupported'` 是对的，但设置页的
  "推荐"是假的。标签改为「只读（需宿主支持，0.2.1 无效）」。
- **R5（低）`setSideToolsHint` 谎称"只读靠探针自动拒写"**。代码里没有任何"拒写探针"，
  真实机制是 `toolFilter`（宿主不支持即失效）或 `agentPreset`（0.2.1-rc.3 支持）。文案改为
  指向 preset，并写明版本前提。
- **R6（中）`/cancel` 不校验归属**。`runs` 是进程级全局表，任何已认证页面拿到（或猜到）一个
  run id 就能打断别的会话的追问。run 记录现在带 `sessionId`，`cancel(id, sessionId)` 在双方
  都已知且不一致时按"没找到"处理；不带 `sessionId` 的老客户端保持可用。
- **R8（低）写盘失败的报错只有 errno 原文**。`toWireError()` 现按 `EACCES` / `EPERM` / `EROFS` /
  `ENOSPC` / `EBUSY` / `ENOENT` 追加中文处置提示，`error.code` 不变（程序分支仍按码判断）。

### 评估后不改

- **R7 `/state` 回配置文件的绝对路径**：该接口要求宿主登录（页面外是 `401 unauthorized`），
  且这个字段是设置页"到底读的哪个文件"的唯一依据。已写进 README §隐私与安全第 16 条，
  说明暴露面边界与转发时的处置办法。

## 2.1.4

**主题：把「技术方案评审团」查出的 11 条缺陷一次修完。四套脚本全绿，新增 21 条回归断言。**
排查依据：Software Architect / Application Security Engineer / Reality Checker 三方评审 + 源码复核 + 实测复现。

### 修复

- **B1（阻断，静默数据丢失）关闭的卡片在下次答题完成时被抹掉**。`syncPersisted()` 只从
  「活跃卡片」重建整个持久化集合再整键覆盖，而 `close()` 只把卡片移出活跃区、durable 快照
  仍留在 `store.state.history` 里，于是关掉的那张被静默删除（`contract-test` 原先把破坏后的
  结果当成了期望值）。现在写的是并集：活跃卡片 ∪ 尚未关闭的历史条目，按 id 去重（活跃方
  优先）后按 newest-first 截到 cap。删除路径本来就先改 `store.history` 再写盘，并集不会把
  它们删掉的条目复活。
- **B2（高，虚假安全保证）`agentPreset` 在 0.2.1-alpha.2+ 的 activation 面没被转发**。
  `startSubagent` 只在旧 `start(provider, request)` 面转发 `agentPreset`，新面的 `request`
  漏了它 → 子代理拿默认全套工具，而 start 帧仍按配置上报 `toolFilter: 'preset'`，卡片于是
  对用户谎报「工具集由 preset 决定」。现在两个面都转发。
- **B3（中高，降级链断裂）Rung 1 `sessions.using()` 没有 try/catch**。它一抛（会话归档、
  形状漂移，或它内部的 `no-session-face`），整条「改发到主对话」就断在第一档，后面
  `retain` / `inputActions` / `draft` 三档全部不可达。现在与 Rung 2 对称降级，
  `prompt-rejected` 仍照旧抛给调用方（那是用户可见的拒绝，不是通道缺失）。
- **B4（中，原生栏串卡）第二张卡开进原生右栏时第一张没有迁回浮层**。它只是被盖住——卡片
  仍标 `native-rightbar`、store 里被过滤掉，流式输出继续往看不见的卡片里写，且 rail 上那张
  永远关不掉。现在 `open()` 先把栏里其它卡片迁回 `flow`；`close()` 增加归属校验（栏被另一
  张卡占用时不替它关）与 `contentId` 行匹配（多行时关「属于这张卡」的那行）；`openTab`
  抛错时回滚 `cardId`，避免 CardHost 去渲染一张根本没有 tab 的卡。
- **B5（中低）`/cancel` 把跨会话的全局 run id 列表回给页面**。`runs` 是跨会话的全局表，
  回 `active` 等于泄露别的会话正在追问的卡片 id（`cancel` 本身也不校验归属），而 Client
  从不消费它。现在只回 `{ cancelled }`。
- **B6（中低，迁移被永久挡住）空的 v3 信封会阻断 v1/v2 迁移**。`raw !== null` 就直接
  return，损坏的 JSON 或旧版本留下的空信封同样挡住。现在写盘时带 `writtenAt` 标记，只有
  「本版本自己写的空信封」才算权威（用户确实清空了历史，绝不从 v2/v1 复活），没有该标记的
  空信封与损坏 JSON 继续向下探测。
- **B7（低，卸载泄漏）`dispose()` 只清了 `streamListeners`，漏了 `chunkListeners`**。第二个
  流来源的订阅者会留下仍被 `session/event` 桥持有的闭包（它捕获整个 engine 状态）。
- **B9（低，死重量）持久化写死 `slice(-12)`，而 `followUp` 只发 6 轮**。改成
  `HISTORY_TURNS`，与上下文预算同一个上限。
- **B10（低，死代码）`let finished = false` 只赋值不读取**，删除。
- **B11（低，可诊断性）信任围栏的 403 只说 `forbidden`**。现在说明「Host 不在信任范围 +
  怎么放行（127.0.0.1 或 `trustedHosts`）」。有意**不**自动信任绑定地址：插件读不到宿主的
  bind 配置，猜一个就等于自己拆掉 DNS-rebinding 防线。
- **B8（条件性，平台限制）配置里的 SMTP 密码以明文落在 `~/.dsh/` 下的用户层 JSON**。
  写盘已带 `mode: 0o600`（POSIX 生效，Windows 忽略），代码注释与 README 均已注明；
  无进程内可做的进一步缓解，**保留为已文档化的限制**，建议优先用环境变量。

### 验证

`node test/verify.mjs` / `contract-test.mjs` / `float-placement.mjs` / `smoke-test.mjs`：
**57 / 1446 / 100 / 277 全绿（1880 条，0 失败）**。相对修复前 1859 条新增 21 条回归断言，
逐条对应上面的缺陷：关卡片后历史仍在（contract）、activation 面转发 preset 且无能力时
不带该字段（smoke）、`using()` 抛错降级而 `prompt-rejected` 仍抛（contract）、空/损坏 v3
信封不挡迁移且自有空信封不被复活（contract）、原生栏单地址与关 tab 归属（contract）、
`/cancel` 不泄露 `active`（smoke）。

## 2.1.3

**主题：折叠态胶囊不再压在聊天输入框上（2026-10-25 实拍报告）。**

### 修复

- **胶囊盖住输入框**。浮层固定在 `bottom:16px`，而输入框就在会话列底部，折叠态胶囊
  正好落在输入框上。新增纯函数
  `floatBottom({ frameHeight, composerTop, fallback, limit })`：测量 `[data-composer-card]`
  的顶边，把浮层抬到输入框上方 8px（CSS 变量 `--dsa-gap-bottom`）。两道保险——输入框
  顶边落在窗口上半部（空会话的居中输入框）时不抬；结果上限 240px，避免超高输入框把
  浮层推到会话正文上。
- **胶囊改为按内容收缩**。浮层本就贴着右边缘（`right:8px`），「再往右」没有余量，所以
  改为缩窄：内容自适应、上限 240px、容器右对齐，左边缘随之右退。内边距 8/12 → 6/10、
  行高 18 → 16，问题文本由 `flex:1` 改为 `flex:0 1 auto`（只在真放不下时才截断）。
  取舍：抬到输入框上方后它会压住最后一行消息，所以必须足够窄小。
- 新增 `node.dataset.layerBottom`（与 `layerWidth` 并列），用户反馈可以直接报出浮层
  离底多少。

### 验证

`test/float-placement.mjs` 新增 `floatBottom` 数值用例与源码钩子；四套脚本
100 / 1427 / 57 / 271 全绿。

## 2.1.2

**主题：按 DSH 0.2.1-rc.3 的实测契约修复——原生右栏卡片、语言跟随、只读工具收窄、可信主机围栏。
排查依据见 `CROSS-END-AUDIT-2.1.1.md`（桌面端 0.2.1-rc.3 / Electron 43.3.0 × 网页端 0.2.1-rc.3）。**

### 修复

- **D0 原生右侧栏永远显示「卡片已关闭」**。0.2.1-rc.3 的右侧栏 tab 记录只有
  `{ id, kind, contentId, title }`，body 组件拿不到 `tab`，也没有 `tab.meta`——插件原先读
  `props?.tab?.meta?.cardId` 恒为 `undefined`，于是 `CardHost` 走「已关闭」兜底分支，
  render proof 永不 settle，600 ms 后把卡片挪去浮层并提示「承载面未渲染」。
  新增 `hostCardIdOf(props)`：`tab.meta.cardId` → `navigation.params.cardId` →
  原生适配器打开时记下的 `surfaces.native.cardId`。内置右栏的 tab 是**按 kind 单例**的，
  同一时刻只承载一张卡，所以「打开时记下 id」是可靠来源。
  > 该缺口只影响显式选 `native-rightbar` 的用户；`auto` 的候选顺序是「侧边卡片插件 → 浮层」，
  > 本来就不选原生栏（见 `pickSurface` 注释）。
- **D2 卡片关闭后右栏 tab 残留**。rc.3 的 `sidebarRight` 控制器没有 `closeTab(kind, options)`
  （只有 `openTab/openTabIn/openResource/openResourceIn/close/closeIn/closeTarget`），
  原实现对 `closeTab` 做防御式探测，恒为「不存在」⇒ 永远返回 `false`。
  现在从 `controller.openTabs.getSnapshot()` 找 `{ sessionId, tabId, kind }` 行，用
  `closeIn(sessionId, tabId)`（无则 `close(tabId)`）真正关掉；同时删掉注释里那条错误陈述。
- **D3 切换界面语言不跟随**。rc.3 locale 快照是 `{ active, locales, revision }`，插件读的
  `snapshot.locale / snapshot.id / getLocale().locale` 三个字段都不存在。改为
  `active → locale → id → getLocale()` 的顺序读取（兼容旧壳与返回裸字符串的 `getLocale()`）。
- **D1 `sideTools: 'readonly'` 只是名义上的**。rc.3 的 `SubagentStartRequest` /
  `SubagentCapabilities` **没有 `toolFilter`，也没有 `persona`**，只读实际靠「探针拒写」。
  真正能收窄工具集的通道是 `agentPreset`（`SubagentCapabilities.agentPreset` +
  `SubagentStartRequest.agentPreset`）。新增配置 `sideAgentPreset`（默认空 = 不启用，≤120 字符）：
  设置后子代理以该 preset 启动，工具集由 preset 决定；`agentPreset` 能力位缺失时自动退回探针。
  设置页给出对应输入行（仅在 `readonly` 下可编辑），卡片上标注「工具集由 preset「X」决定」。
  **未新增任何 `toolFilter` 参数**——它在新版并不存在。
- **D4 `persona` 能力位缺失**：保持现状（persona 拼进 prompt 文本，行为正确），仅在文档标注。
- **P2 非 loopback 访问一律 403**。`webRuntime` 服务在 rc.3 中不存在，`trustedHosts` 恒空。
  `trustedHostsOf()` 现在先读 `webRuntime.trustedHosts`，再读 `connection.trustedHosts`
  （`HostConnectionService` 的公开字段，与宿主自己的 Host/Origin 围栏同源），两者皆空才返回 `[]`。
- **P3 没有安装期门禁**：`package.json` 增加 `engines.dsh: ">=0.1.2-rc.1 <0.3.0"`。
- **P6 失效的后备选择器**：从锚点阶梯删除 `.rightbar`（pre-rail 时代的类名，支持范围内无任何构建渲染它），
  观察器选择器同步清理 `[data-dsh-panel-host]`；`[data-slot^="sidebar.right"]` 保留为最后一档。
- **P1 `assistant-stream` end 帧无 `stopReason`**：保持现有兜底（取 `result.stopReason`），
  在 README §7 注明该字段在 0.2.1 上恒空的原因。

### 版本

`package.json` / `index.js` `PLUGIN_VERSION` / `client.js` `CLIENT_VERSION` 同升 2.1.2。

### 回归

- `test/contract-test.mjs`：原生 tab 生命周期的替身改为 rc.3 真实形态
  （`openTabs.getSnapshot()` + `closeIn`），断言「关闭走到拥有该 tab 的会话」而不是不存在的 `closeTab`。
- `test/float-placement.mjs`：锚点阶梯断言改为「插件自有节点先于 slot 子树」，并新增
  「`.rightbar` 已从阶梯中移除」。
- 全量：verify 57 + contract 1427 + float-placement 84 + smoke 271 = **1839 passed, 0 failed**。

## 2.1.1

**主题：卡片记录只收侧边卡片——改发到主对话的问答不再进持久化历史。** 无 API/配置变更。

### 修复

- **主对话承载的问答混进卡片记录**。`syncPersisted()` 一直只收 `carrier === 'side'`，但 v3 信封或
  v1/v2 迁移数据里可能存在 `carrier: 'main'` 的条目（旧版本写下的），
  `parseEnvelope()` 会把它当普通记录读回来并在启动时以侧边卡片回放，与主对话内容重复。
  现在读取时直接丢弃这类条目：它不写 localStorage、不进设置页的历史管理器、也不进「导出全部 .md」。
- **`sendToMain()` 成功后清理记录**。卡片改投主对话时从 durable history 删除对应 id
  （`draft` 模式只是把文本放进输入框、尚未真正发出，保留记录）。

CHANGELOG 对应回归测试：`test/contract-test.mjs` 的 `main-carrier records` 段（main 提交不写盘、
旧 payload 里的 main 条目被丢弃、`sendToMain` 删除记录）。

## 2.1.0

**主题：跨端核查后的性能与可观测性收口——流式热路径从「每次 delta 全树重渲染」改成「只重渲染变化的卡」，
新增加载预算与活动卡上限，补上一个不免鉴权的探活口，并修掉部署前缀缺少尾斜杠时的基址丢失。**

排查依据见 `CROSS-END-AUDIT-2.0.2.md`（网页端 dsh 0.2.1-rc.2 × 桌面端 dsh-desktop 0.2.0-rc.2 /
Electron 43.3.0）。本版不含破坏性变更，配置项与接口签名不变。

### 性能

- **流式热路径只重渲染变化的卡片**。`useStoreState()` 订阅整个 store，而 `FloatingLayer` 每次渲染都给
  `AnswerCard` 新建 16 个箭头函数，于是任何一次 `store.set` 都会让所有卡片的 props 全部不等——
  `React.memo` 无从下手。现在：
  - `AnswerCard` 经 `React.memo` 包装（对没有 `memo` 的 React 自动退化为原组件）；
  - 新增 `useCardHandlers(actions)`：每个卡片 id 只建一次回调包，回调通过 ref 读当时的卡片
    （否则"复制"会复制到两个 delta 之前的文本），因此未变化的卡片 props 引用稳定、整棵子树跳过。
- **一次 flush 只提交一次状态**。`flushStreamBuffers` 原来对正文和思考各调用一次
  `appendCardText`/`appendCardReasoning`，每次都是一次 `store.set`；3 路并发时理论上 120 次全树渲染/秒。
  现在两个缓冲合并成一个 `cards` 补丁、一次提交（两个旧 helper 随之删除）。
- **流式节奏按文本长度自适应**：答案超过 32 K 字符时刷新间隔 50 ms → 100 ms
  （实测 64 K 答案的 `renderRichText` 为 1.2–2.0 ms/帧，翻倍间隔即减半工作量，肉眼无差）。
- **右栏观察器不再被 class/style 吵醒**。面板测量的 `MutationObserver` 原来把 `class`、`style`
  放进 `attributeFilter`，聊天区的 hover/滚动/徽标切换每次都会触发一次 rAF 内的
  `getBoundingClientRect`（强制布局）；现在只监听 `data-sidebar-right-open` 与
  `data-dockkit-pane-active` 两个真正表示"右栏几何变了"的属性。
- **活动卡片上限 20**。此前 `store.state.cards` 无上限，长会话会把每条答案的 React 子树一直挂着。
  超过上限时最旧的**已完成**卡片隐藏为 `open:false`（数据保留、正文卸载、历史可恢复），
  正在流式的卡片永不隐藏。
- **冷启动回放预算 200 K 字符**。回放原来把所有历史卡片以 `open:true` 恢复，仅受卡数（默认 10）
  与单字段 64 K 限制，最坏要挂 64 万字符的 markdown；现在最新一张必定展开，其余按累计字符预算展开，
  超预算的以折叠态回来。

### 修复

- **部署前缀不带尾斜杠时基址丢失**。`new URL('.', 'https://host/dsh')` 会把 `dsh` 当文件名，
  于是 `API` 退化成 `/sidecard-ask/api`，前缀部署下全部 404。现在首次 404 会回退到根绝对路径重试一次
  （401/403 都**不**改基址：那是鉴权/围栏的答案，不是"路径不对"）。正常部署（文档根或带尾斜杠）
  取值与旧值完全相同，不产生额外请求。

### 可观测性

- **新增 `GET /sidecard-ask/api/ping`**：唯一免宿主会话的接口，只回 `{version, at}`。
  2.0.2 的会话门把脚本/CI 的探活路径全挡住了（连 README 里的 `Invoke-WebRequest` 都变成 401），
  这条补回"插件是否加载"的判别能力，同时不重新打开"无 cookie 就能 spawn 子代理"的口子。
  它仍受 loopback/Origin 围栏保护，且**不咨询** `connection` 服务——会话服务坏掉时探活照常工作。
- 路由分发顺序随之调整：路径解析提前到会话门之前（`ping` 在此之前应答），未知路径仍然对所有动词
  回同一个 404。

### 文档

- README §10.1 的自测配方改为"先 `/ping` 判存活，其余接口需会话"（旧配方在 2.0.2 之后恒 401）。
- 新增 README §5.4：2026-10-22 桌面端复核（宿主版本落差、Chromium 150、scheme 特权、请求转发、
  权限、AUMID、加速键、产物缓存）。
- README §14 补 12–15 四条限制（`/ping` 的边界、活动卡上限、回放预算、前缀重试）。
- 更正 2.0.2 的一处结论：「桌面端在本机冷启动即崩」**2026-10-22 未能复现**（冷启动成功、宿主在 19387
  正常服务），改为"与安装包/启动方式相关，需按版本复验"。

### 测试

- `verify` 57、`contract` **1408**（原 1377）、`float-placement` **83**（原 82）、`smoke` **271**（原 262），
  合计 **1819 通过，0 失败**。
- 新增覆盖：`apiBaseAfter` 的四种状态码（404 改基址、401/403 不改、根绝对不循环）、
  `capLiveCards` 的隐藏规则（只藏最旧、跳过流式卡片、已隐藏不占配额、不改入参）、
  `replayCardOpen` 的预算边界、`React.memo` 与稳定回调包的接线、一次 flush 只有一次 `store.set`、
  `attributeFilter` 不再含 `class`、`/ping` 免鉴权与 405、`/ping` 不咨询 `connection`、
  其余接口仍 fail-closed、未知路径仍 404。

## 2.0.2

**主题：跨端（网页端 / 桌面端）排查后的六个修复 —— 插件 API 补上宿主会话鉴权、诊断上报不再互相覆盖、prompt 预算真正守住 60k、SMTP 密码状态自洽、未知接口状态码对称、用户层配置按 profile 分文件。**

排查方式：网页端在真实宿主上跑运行态探针（curl 打全部 7 个接口 + 真跑一次 SSE 作答）；桌面端读
`DeepSeek Harness.exe` 里 `app.asar` 的 `lib/main.js`（网络转发、权限、下载拦截、窗口参数）做静态取证。

### 安全

- **插件 API 之前绕过了宿主的 401 登录门禁**（D1）。`ctx.webServer.register` 注册的 prefix 路由不经过
  `dsh-client-connection` 的 `authorizeIndex`，插件自己又只做「回环 / 可信域 + `Origin` + `Sec-Fetch-Site`」围栏——
  实测**不带任何 cookie 的 `POST /sidecard-ask/api/ask` 真的会 spawn 一个子代理**，`POST /config` 会写配置。
  现在在围栏之后追加一次 `ctx.get('connection').requestRejection(req)`：
  - 返回 `401` → 一律 `{code:"unauthorized"}`「需要先通过 DSH 登录（宿主会话未认证）」；
  - 返回 `403` → `{code:"forbidden"}`「请求来源不受信任」；
  - 宿主**没有**挂载 `connection` 服务（旧组合 / 单测）→ 只记一条 info 日志，退回原来的单层围栏；
  - 校验本身抛错 → fail-closed 按 401 拒绝。
  桌面端不受影响：`forwardWebRequest` 本来就会注入宿主启动时换来的鉴权 cookie（`lib/main.js:8268-8299`）。

### 修复

- **`/diagnose` 上报是 last-write-wins**（D2）。`clientReport = report` 无条件覆盖，于是「哪个页面最后上报，
  `/state` 里的客户端诊断就只剩它看到的那点东西」——实测发一个 `{}` 就能把整段诊断清空。改为
  `mergeClientReport(previous, next)`：本次没观测到的字段保留旧值（`slots` / `native` / `better` 浅合并），
  `at` 取新值；完全空的上报直接 `400 bad-request`，不再当成一次有效观测。
- **prompt 预算算不准**（D3）。`truncateSelection` 把省略标记加在预算之外（给 100 字符的预算返回 119 字符），
  `fixedLength` 又比实际 join 少算一个分隔符，实测总量落到 60018–60023（`MAX_PROMPT_CHARS = 60000`），
  极端组合（超长 question + 6 轮历史）能把 selection 压到 1 个字符。现在：
  - 省略标记**计入**预算，任何 `maxChars` 下结果都 ≤ cap（`test/contract-test.mjs` 用 9 档 cap × 900 点的
    emoji 样本逐档断言）；
  - 固定块先算长度、selection 吃剩余预算，问题行长按 `MAX_QUESTION_CHARS = 20000` 先截断，
    selection 保留 `SELECTION_FLOOR_CHARS = 2000` 下限，预算不够时按轮丢弃更旧的历史而不是把 selection 压没；
  - 最坏组合（19000 字问题 + 6 轮历史 + 20000 字 selection）总量验证 ≤ 60000；
  - `start` 帧新增 `promptTruncated` / `promptDroppedChars` / `promptHistoryDropped`：prompt 侧的截断
    以前对客户端完全不可见，用户只会看到"答案变短了"。
- **SMTP 状态自相矛盾**（D4）。`configured` 走 `resolveSmtp()`（环境变量优先），`hasPassword` 却只看设置页里那一格，
  于是「凭据来自环境变量」时报出 `configured: true` + `hasPassword: false`。现在 `hasPassword` 表示
  **手上真的有一份能用的密码**（任一层），并新增 `source`（`config` / `env`）与 `storedPassword`
  （设置页里是否存了一份）区分两层来源。
- **未知接口的状态码不对称**（D5）。`GET /nope` 回 405（`method-error`）、`POST /nope` 回 404（`not-found`）——
  方法名判定排在动词判定之后。现在先判方法名：任何动词打未知接口都是 `404 not-found`，已知接口用错动词才是 405。
- **网页端与桌面端共用同一份 `config.json`**（D6）。两边是同一台机器上的两个 profile，共用一个 `DSH_HOME`，
  于是 web 端存的 `sideTools: inherit` 会直接作用于桌面端的运行。用户层文件改为
  `<DSH_HOME>/sidecard-ask/config.<DSH_PROFILE>.json`（profile 名只接受 `[A-Za-z0-9._-]`，否则退回旧名，
  防止路径穿越）；`DSH_PROFILE` 未设置时仍是 `config.json`，**旧文件不迁移、不删除**：新 profile 第一次启动
  会继承它一次（`/state` 的 `provenance.persistedInheritedFrom` 会说明），下一次保存在自己的文件里落盘。
- **客户端 `getState()` 丢掉了宿主的错误码**（D1 的配套）。`ok !== true` 时统一抛 `bad-response`，于是 401 会被
  渲染成"宿主接口不可达"。现在透传 `body.error.code`，并给 `unauthorized` / `forbidden` 各加一条中英文案。

### 复审追加（同版本内）

- **一个 `%` 就能打断设置页**。`parseSmtpUrl` 用 `decodeURIComponent` 解账号/密码，密码里带未转义的 `%`
  （`pass%word`）会抛 `URIError`；异常经 `describeFeedback → resolveSmtp → readSmtpFromEnv` 一路逃到 `/state`，
  而 `/state` 分支当时在 `routeHandler` 的 `try` 之外，于是整页变成「宿主接口不可达」。现在解析失败返回
  `{ok:false, reason}`，且 `/state` 与其余接口共用同一个 try（失败回可读的 500，而不是未处理的拒绝）。
- **`history` 里的坏条目会把提问打成 TypeError**。`composeSidePrompt` 直接读 `turn.question`，`history:[null]`
  在 `ask()` 的 try 之前抛出，前端只看到英文 `Cannot read properties of null`。现在非对象条目被丢弃；
  顺带修掉 `historyTurns: 0` 被 `slice(-0)` 解释成「全部历史」的边界。
- **历史持久化在配额满时是 O(n²)**。按字段上限单卡最坏 ~0.9 MB、默认 10 卡 ~8.8 MB，超过常见 5 MB 配额后
  旧实现逐张丢弃并整份重新 `JSON.stringify`。现在先按 2M UTF-16 单元的总预算裁剪，失败时折半丢弃。
- **答案流式期间重复解析 reasoning**。`renderRichText(card.reasoning)` 未 memo，答案每 50 ms 刷新都重解析
  整段思考过程；现在与正文一样按文本 memo。
- **旧版插件探测在启动 6 秒内全文档扫描**。`MutationObserver` 每次 DOM 变更都跑
  `querySelectorAll('.dsa-layer:not([data-dsa-owner])')`，现在合并成 250 ms 一次的尾随扫描，卸载时清定时器。
- **已存的 SMTP 密码无法清除**（空串＝保留）。新增 `feedbackSmtpPassClear: true` 显式清除。
- `inlineNodes` 的 token 正则从每次调用新建改为模块级常量（用前复位 `lastIndex`）。
- `openSse.end()` 在流已关闭时提前返回、跳过 `clearInterval`，现在关闭动作统一走 `shutdown()`。
- README 自测规模更正为实测值，并补上本轮 9 条回归断言（坏 `%` 两处、坏 `history` 条目、`historyTurns: 0`、
  配额下的裁剪/落盘/删除保持）——现为 verify 57 + contract 1377 + float-placement 82 + smoke 262 = **1778 项**；
  同时删掉仓库里未声明、无 lock 的 `node_modules`（js-yaml / argparse）残留，`.acl-recovery/` 加入 `.gitignore`。

### 未修：宿主 / 安装包侧（不是本插件能修的）

- **桌面端在本机冷启动即崩**：`DeepSeek Harness.exe` 6 秒内退出，唯一确凿栈是
  `Received fatal exception EXCEPTION_BREAKPOINT` → `electron::fuses::IsLoadBrowserProcessSpecificV8SnapshotEnabled`
  → `v8::ScriptCompiler::CreateCodeCacheForFunction`，崩在 V8 snapshot fuse 初始化阶段、早于任何插件加载。
  安装根还缺 `browser_v8_context_snapshot.bin`。因此桌面端的结论只能来自 `app.asar` 静态取证，没有运行态验证。
- **桌面壳没有 `app.setAppUserModelId`**（只有 `setAsDefaultProtocolClient("dsh")`，`lib/main.js:13055`）：
  Windows 上 toast 通知可能不显示。插件 `notifyOnDone` 走的就是 `new window.Notification`，这一项**待验证**，
  插件侧无法兜底（`Notification` 是桌面壳的默认会话权限，非麦克风权限一律放行）。

### 排查中推翻的三个旧判断

1. **桌面端下载没有被取消。** `will-download → preventDefault()` 只出现在 `dsh-policy-auth-*` 登录窗
   （`lib/main.js:10113`）和侧边栏 webview 的 `dsh-sidebar-browser-*` 分区（`lib/main.js:10632`，由
   `configureSession` 安装）。主窗口走 `defaultSession`，没有该拦截，`downloadMarkdown()` 在桌面端可用。
2. **剪贴板不存在"静默无操作"。** `copyText(text, fallbackElement)` 在 `navigator.clipboard` 缺失或失败时
   会 `selectNodeContents` 选中卡片正文并返回 `'selected'`，最后才 `'failed'`。
3. **`getState()` 没有未处理的 rejection。** 它的两个调用点都收口（`await` + `.catch(() => {})`）。

### 测试

- `node test/contract-test.mjs` 1377 通过（2.0.1 是 1334）；`smoke-test.mjs` 262（原 226）；`verify.mjs` 57；
  `float-placement.mjs` 82。合计 **1778 通过，0 失败**。
- 新增覆盖：`truncateSelection` 的「结果 ≤ cap」不变式（9 档 cap）、最坏组合的 prompt 预算、`start` 帧的
  prompt 侧截断字段、`/diagnose` 的合并与空上报拒绝、宿主会话门禁四种返回（401 / 403 / undefined / 抛错）、
  未知接口在 GET/HEAD/POST 下的 404、profile 分文件与一次性继承、`describeSmtpSettings` 的两层来源；
  复审追加 9 条：坏 `%` 的解析与 `/state` 降级（4）、坏 `history` 条目与 `historyTurns: 0`（2）、
  配额下的历史裁剪 / 落盘 / 删除保持（3）。

## 2.0.1

**主题：清掉 6 个死 i18n 键。无行为变化，无 API / 配置变化，升级无需任何操作。**

- **删除 4 个纯死字符串**：`selectionEmpty`、`selectionTooShort`、`floatDocked`、`resetDone`。它们对应的界面在早期版本
  就已下线，此后没有任何 `t()` 调用点，只是留在字典里被 `locale/*.json` 与打包产物带着走。
- **删除 2 个重复定义的界面标签**：`familyLegacyDiag`（旧版共载 / Legacy co-load）、`familyPeers`（同页实例 / Copies on page）。
  它们在 zh、en 两个字典里各被**重复定义两次**（后一份静默覆盖前一份），且都没有调用点。同一功能的
  `familyLegacyToast` / `familySuppressed` 仍在使用，保留；**运行时状态字段** `familyPeers`（family 接管详情里的同页实例列表）
  是数据而非标签，同样保留。
- **字典规模**：`client.js` 每个语言从 272 键降到 266 键，zh / en 键集仍完全一致。
- **防回流**：`test/contract-test.mjs` 的「退役键必须在两个字典里都是 undefined」断言从 4 个键扩到 10 个。

## 2.0.0

**主题：追问卡片标题栏的 `×` 从「隐藏整个浮层」改成「删除这条追问对话」——一次 Breaking 的语义重定义，顺带把「隐藏浮层」这套能力整体下线，并移除反馈表单里「用邮件客户端发送」这条出口。**

`×` 原来是全局开关：点一下整个浮层缩成一个带计数的圆点，再点圆点恢复。用户实际想要的是**删掉眼前这条追问**，
而当时删除只能绕两条路走（卡片底部按钮 / 设置页历史管理器），且 `×` 的「隐藏」在多卡场景下会连着别的卡片一起收走。
2.0.0 把 `×` 直接对齐到用户心智，并**不再保留**「隐藏整个浮层」这套能力（不是挪位置，是不留替代入口）。

### Breaking

- **`×` 语义变更**：卡片标题栏最右侧的 `×` 由「隐藏整个浮层」改为「**删除这条追问对话**」，`title` / `aria-label`
  改用新键 `cardDelete`。删除会同时从活动卡片列表与持久历史里移除该卡片，**不可撤销**。
- **`floatMode` 移除 `off`**：枚举从 `['capsule', 'full', 'off']` 收窄为 `['capsule', 'full']`，设置页该下拉只剩两项。
  旧配置里存过 `'off'` 的**无需手工迁移**：宿主 `sanitizeLayer` 判定为非法值 → 忽略并在 `problems` 里提示，
  回退默认 `capsule`（不写迁移代码，也不静默改写用户配置）。
- **小圆点 launcher 删除**：浮层不再有「只剩一个计数圆点」的形态，相关渲染分支、样式与恢复入口一并删除。
  浮层只剩 `capsule`（一行高胶囊）与 `full`（完整卡片栈，铺满右栏 dock 时为 `dock`）。
- **删除 4 个 i18n 键**：`setFloatModeOff`（设置页「隐藏」项）、`floatHide`（`×` 的旧 title）、
  `floatRestore`（从圆点恢复浮层的入口）、`floatCount`（圆点计数）。`floatStreaming` / `floatDone` 保留（胶囊仍在用）。

### 新增：删除交互

- **空卡直接删**：该卡无任何已完成追问轮（`history.length === 0`）且主回答正文与思考过程都为空、且不在作答中
  （非 `pending` / `streaming`）时，点 `×` **直接删除，不弹确认**。
- **其余情况弹插件内轻量确认层**（`DeleteConfirmDialog`，不使用 `window.confirm`）：标题「删除这条追问对话？」，
  正文说明会同时从浮层与追问历史里移除、不可撤销；已有追问轮次时追加一行「含 {n} 轮追问」；
  两个按钮「取消」/「删除」（删除为危险色 `.dsa-btn-danger`）。
- **无障碍与误触防护**：`role="dialog"` / `aria-modal="true"` / `aria-label` 取标题；默认焦点固定在被标记 `autoFocus`
  的「取消」上（不落在危险按钮，防连按 Enter）；`Esc` 取消（`stopPropagation`，不冒泡到卡片自身的 Esc 处理）、
  点遮罩取消（仅当 `event.target === event.currentTarget`）；确认层打开时卡片的 `R` / `C` / `Esc` 快捷键全部失效。
- **流式中删除**：先 `abort()` 中止请求 + 通知宿主 `cancel`，丢弃该卡进行中的增量缓冲（`pendingDeltas` / `pendingReasonings`），再执行删除。
- **删除动作顺序固定**：按同一 `id` 从 `history` 与 `cards` 双移除 → 立即写盘持久化 → 关闭该卡已打开的侧栏 / host tab 表面
  → 浮层 toast「已删除这条追问对话」（2600ms 自动消失）。
- **删除后重排**：剩余卡片按原顺序塌缩补位；删掉最后一张时 `total === 0` → 浮层整体不渲染（无空态）。
- **上下文隔离**：每张卡的追问上下文本就按卡隔离，删除不影响其它卡片；后续生成只读取剩余卡片自身历史。

### 移除：反馈表单的「用邮件客户端发送」出口

- **UI**：反馈弹窗从三条出口减到两条（`发送` / `复制内容`），删掉 `data-feedback-mailto` 按钮与
  `sendFeedbackByMailApp()`；没有发信服务时弹窗仍按两种就绪状态说明缺什么，并指向「复制内容」。
- **Host**：删掉 `POST /feedback-mailto` 路由、`buildMailtoUrl()` 构造器与 `API_METHODS` 里的条目。
  未命中的方法由既有兜底返回 `404 not-found`（`error.message` 带方法名），旧页面调用会明确失败而不是静默。
- **`/state`**：`capabilities.feedback.transport` 在未配置时由 `'mailto'` 改为 `'none'`；`reason` 只回 SMTP 的原因。
- **i18n**：`feedbackMailto` 删除，`feedbackMailtoOnly` 重命名为 `feedbackNoCredentials`（文案改指向「复制内容」），
  `feedbackUnconfigured` 同步改写；zh/en 两侧键集仍然完全一致。
- **理由**：这条出口只是把同一封邮件交给系统邮件应用，与「复制内容」的实际效果重叠，却让 Host 多出一个
  任何人都能调的 URL 构造接口（还会把明文收件地址拼进 URL）。删掉它，反馈的发送面只剩 SMTP 一条。
- **测试**：`test/contract-test.mjs` 删除 `buildMailtoUrl` / 路由 200 / 按钮存在三类断言，改为断言
  `transport === 'none'`、`/feedback-mailto` 两次 404（有/无收件人）、`data-feedback-mailto` 不存在、
  两个退役 i18n 键在 zh/en 都是 `undefined`（`node test/verify.mjs` 的 `t()` 键扫描同时覆盖新键名）。

### 清理：1.9.1 遗留的 10 个死 i18n 键

- **删掉 10 个 `feedbackSmtp*` 标签键**：`feedbackSmtpShow` / `feedbackSmtpHide` / `feedbackSmtpEnvNote` /
  `feedbackSmtpHost` / `feedbackSmtpSecure` / `feedbackSmtpPassSaved` / `feedbackSmtpPass` / `feedbackSmtpFrom` /
  `feedbackSmtpHint` / `feedbackSmtpSaveHint`。它们只属于 1.9.1 删掉的设置页 SMTP 表单，全仓已无任何
  `t('feedbackSmtp…')` 调用点，留着只是让翻译者以为这些输入框还在。
- **配置键不动**：`feedbackSmtpHost` / `feedbackSmtpPort` / `feedbackSmtpSecure` / `feedbackSmtpUser` /
  `feedbackSmtpPass` / `feedbackSmtpFrom` 作为 `config.json` 字段与 `client.js` 的 `CLIENT_DEFAULTS` 继续存在，
  按环境变量或用户层配置生效；删的只是同名的**界面标签**。
- **zh/en 同步删**，键集仍完全一致；`test/contract-test.mjs` 的退役键断言扩到 12 个键（含上一节的两个），
  两个字典都必须取到 `undefined`。

### 兼容性与边界

- **不涉及**：无服务端会话存储、无多端同步、无遥测埋点（这些维度 N/A）；删除不进「回收站」，**不提供撤销**
  （无 Undo、无快照、无 5 秒窗口）。
- **承载面差异**：`×` 只出现在**浮层 / 内嵌浮层**（含 dock 到右侧栏的浮层卡片）上。被宿主 tab 承载的同一张卡
  （`better-sidebar` / `native-rightbar` 独立标签页）**不提供 `×`**，沿用它自己的标签关闭 + 底部「关闭」——
  「关闭」只把卡片摘离浮层、**历史仍保留**在设置页历史管理器里，与「删除」是两种真实需求。
- **版本号**：`1.9.1 → 2.0.0`，三处同步（`package.json` 的 `version`、`index.js` 的 `PLUGIN_VERSION`、`client.js` 的 `CLIENT_VERSION`）。
- **测试**：`test/float-placement.mjs` 增补 2.0.0 行为断言（无 `dsa-launcher` / `floatRestore`、`floatControl('capsule')` 存在、
  `onDelete` 已接线、无 `mode === 'off'` 渲染分支、`floatMode` 默认 `capsule`）；`test/contract-test.mjs` 增补
  `sanitizeLayer` 丢弃 `'off'`、设置页 option 序列为 `['capsule','full']`、卡片头恰有一枚 `aria-label === cardDelete` 的按钮、
  `deleteCard` 的四类行为、4 个已删键为 `undefined`。
- **文档**：README 的配置表 / dock 形态说明 / 自测第 8–9 条同步改写，反馈章节的「三条出口」表改为两条并记下移除理由；
  `docs/PRD-followup-delete.md` 出 v3 修订（D0 定稿 + 隐藏能力下线 + 规格逐条对齐已交付代码，路由清单去掉 `feedback-mailto`）。

## 1.9.1

**主题：反馈入口重做——从「设置页里一整块常驻表单」改成「顶部一行横幅 + 居中弹窗」。**

用户看过 1.9.0 的界面后原话是「啥也没改啊，反馈部分全部重新做」。复盘：1.9.0 虽然把横幅改成了「默认收起」，
但收起态仍是一条**整宽品牌色描边大卡片**，展开态把类型/标题/描述/邮箱/SMTP 六行表单全塞进设置页，视觉上跟改之前
没区别，真正的设置项还是被挤到首屏之外。所以 1.9.1 不再做增量修饰，**整块重写**：

- **`dsa-feedback-bar` 一行横幅**替代原来的 `dsa-feedback-hero` 卡片：左侧「反馈」标题 + 一句说明，
  右侧一个主按钮；高度只有一行，设置页第一眼看到的就是真正的设置项。
- **表单搬进居中对话框**（`FeedbackDialog`，`role="dialog"` / `aria-modal="true"`，`Esc`、点背景、`×` 三种关闭），
  复用插件已有的 `.dsa-backdrop` / `.dsa-dialog` 弹窗样式，不再往页面流里插任何表单节点。
- **删掉设置页里的「设置邮件发送（SMTP）」区块**（host/端口/SSL/账号/密码/From 六个输入框 + 折叠按钮）：
  发信凭证属于部署方/维护者，改用**环境变量或用户层 `config.json`**，填报人看不到也不需要这些概念。
  配置键本身保留，host 侧行为不变。
- **`/state` 反馈就绪状态**改成在弹窗里用一行状态条说明（已就绪 / 有收件人缺 SMTP / 未配置），不再占设置页版面。
- 保留 1.9.0 已定的语义：收件人打包默认 `b64:` 混淆值且环境变量优先、填报人「你的邮箱」写进 `Reply-To:`、
  三条出口（发送 / 用邮件客户端发送 / 复制内容）、host 侧限速与打码日志。
- 测试：`test/contract-test.mjs` 里原先针对内联表单的 61 行断言整块替换为 126 行（横幅只有一行、点开才渲染表单、
  弹窗可独立渲染、关闭路径三种、SMTP 输入框**不存在**、字典键齐全），contract 1209/13 → **1239/0**。
- README §4.4 与配置表同步重写；不再出现「在设置页填 SMTP」这类指引。

## 1.9.0

**主题：设置页多了一个「反馈」入口——把问题与建议直接用邮件发出去，而仓库里不存任何邮箱或密码。**

起因是用户要求：在插件设置页新增「反馈」按钮，让用户把问题和建议通过邮件发到指定邮箱，并明确要求
「邮箱地址与服务凭证通过配置项或环境变量注入，不得硬编码或写入仓库」「不引入非必要第三方依赖」。

- **一条可折叠的反馈横幅**（设置页**最顶部**、**默认收起**、品牌色描边卡片 `data-dsa-feedback-section`）：收起时只有
  一行（标题 + 一句话说明 + 主按钮），点开才是表单——类型（问题 / 建议 / 疑问 / 其他）、标题（4–120 码点）、
  详细描述（10–4000 码点）、可选的**你的邮箱**；收件人不占界面位置（见下）。
  标题拒绝换行（头注入的第二道防线）；计数按**码点**，一段 120 个 emoji 的标题不会被当成 240 字拒绝。
- **`From:` 仍是维护者自己的 SMTP 账号，填报人的邮箱进 `Reply-To:`**。QQ/163 会拒收不属于本账号的
  `From:`（553），所以发件身份不变；填报人在「你的邮箱」里填了地址，Host 校验为邮箱后写成 `Reply-To:`，
  维护者按「回复」直接回到填报人（该值不含 CR/LF，无法注入头字段）；留空则整行不写。`mailto:` 回退路径
  没有 `Reply-To` 可用，同一地址同时留在正文 `Contact:` 行。（早期版本一度完全删掉 `Reply-To`、只留正文行；
  在用户要求「跟 recycle-bin 的效果一样」之后改回现在的形态。）
- **收件人完全不在页面上出现**：`/state` 只给 `hasRecipient` / `toMasked` 这类摘要，`config` 里也删掉了
  `feedbackAddress`；设置页既没有掩码行，也没有「更换收件人」入口与地址输入框。收件人优先级是**环境变量
  （`DSH_SIDECARD_FEEDBACK_TO` 或共用的 `DSH_CRB_FEEDBACK_TO`）> 用户层/打包配置 `feedbackAddress`**。
  「用邮件客户端发送」向 Host 要一条拼好的 `mailto:` URL 再跳转。
  就绪状态分三种说（没地址 / 有地址缺 SMTP / 齐全），不再把「能用邮件客户端发送」说成「未配置」。
  这条经历**两轮返工**：第一版给了 `type="password"` + 「显示收件人」开关，用户截图指出「这不是直接暴露
  我的邮箱吗」——一键看明文本身就是暴露面；第二版改成只渲染掩码 + 只写更换入口，用户又指出这两块本来
  就不该存在，于是全部删除。
- **三条出口**：`发送`（收件邮箱 + SMTP 凭证齐备时可用，成功后清空草稿）/ `用邮件客户端发送`（只要收件邮箱，
  拼 `mailto:`，**零凭证**）/ `复制内容`（总是可用，纯文本进剪贴板）。未配置时提交按钮**不置灰**——
  点下去会拿到 503 与原因，比一个死按钮更容易自查。
- **凭证优先从环境变量来**（后来补上设置页，见下一条）：`DSH_SIDECARD_SMTP_URL`（`smtps://user%40example.com:pass@smtp.example.com`；
  也接受共用的 `DSH_CRB_SMTP_URL`）或分开的 `DSH_SIDECARD_SMTP_{HOST,PORT,SECURE,USER,PASS,FROM}`。
  收件邮箱走 `DSH_SIDECARD_FEEDBACK_TO` / `DSH_CRB_FEEDBACK_TO`（**优先**）或配置项 `feedbackAddress`。
  `?from=` / `DSH_SIDECARD_SMTP_FROM` / `USER` 取到的发件地址必须像邮箱，否则整条 SMTP 路径判为未配置。
- **SMTP 也能直接在设置页填**（用户报「无法发送邮件」之后补的）：本机 DSH 进程里没有任何 `DSH_SIDECARD_*`
  变量——普通用户不会给 DSH 设环境变量，所以「凭证只能来自环境变量」等于「发送按钮永远 503」。于是新增
  `feedbackSmtpHost/Port/Secure/User/Pass/From` 六个配置项，折叠在「设置邮件发送（SMTP）」里，保存在
  用户层 `config.json`（仓库外，不进 npm 包）。**密码只写不读**：`/state` 删掉该键、页面永远拿到空串、
  空串保存＝保留原值、`/state` 的 `config` 里也没有它。默认端口 465 配隐式 TLS；587 走 STARTTLS。
  顺带修掉一个真 bug：**STARTTLS 现在只在 `EHLO` 回复声明了它时才升级**，否则会给没开 STARTTLS 的中继
  发一个必被拒的动词，把一个正常的明文中继判成「发信失败」。
- **没有新依赖**：`node:net` + `node:tls` 手写最小 SMTP 客户端（`sendSmtpMessage`）——多行 `250-` 应答汇总、
  `EHLO` → `STARTTLS`（非隐式 TLS 时）→ `AUTH PLAIN`（被拒回退 `AUTH LOGIN`）→ `MAIL FROM` → `RCPT TO` →
  `DATA`（dot-stuffing + `\r\n.\r\n`）→ `QUIT`，20 秒超时，finally 清 socket/timer。
- **邮件本身**：`text/plain; charset=UTF-8` + base64 正文，主题 RFC 2047 编码（中文标题不乱码），
  正文附插件版本 / DSH 版本 / Node 版本 / 平台 / 时间；**不含主机名、用户名、路径**。
- **限速与日志**：Host 侧 30 秒 1 封、1 小时 5 封，失败返回 `feedback-too-fast` / `feedback-too-many` 并带
  `retry-after`；只有真正投递成功才计入配额。日志只记 kind 与打码收件人（`o***@example.com`），**从不记正文**。
- **收件邮箱以 `b64:` 混淆打包**：默认值是维护者收件箱，存成 `b64:<base64>`，所以明文 `name@domain` 不出现在
  仓库与 npm 包里，挡的是正则抓取。**这是混淆不是加密**——`decodeAddress()` 就在同包里，拿到包的人总能还原；
  地址也仍可由用户层配置或环境变量整体接管。早期版本默认空字符串、要求每个部署方自己配；用户要求
  「跟 recycle-bin 的效果一样」之后改成现在这样，代价是维护者邮箱随包公开（可接受：反馈本来就该寄给它）。
- 错误码契约：`feedback-invalid`（400，边界/头注入）、`feedback-unconfigured`（503，缺收件人或缺 SMTP）、
  `feedback-too-fast` / `feedback-too-many`（429）、`feedback-send-failed`（502，附服务器原文）。
  `/state` 的 `capabilities.feedback` 给出 `{transport, configured, toMasked, reason, limits}`，设置页据此显示就绪状态。
- 顺手把深色主题下的主按钮字色改成深墨（`.dsa-btn-primary`）：这是全站一直存在的 2.79:1，不是本次引入，
  但新卡片里的「发送」正好是主按钮，一并修掉。
- 修复了一处顺带发现的真问题：`writeJson` 用 `res.writeHead(status, {...})` 会**丢弃**此前 `setHeader` 的值，
  429 的 `retry-after` 因此一直发不出去；`writeJson/writeError` 现在接受 `extraHeaders`。
- 测试：`contract` 新增 **232** 项（纯函数边界、`parseSmtpUrl`/`readSmtpFromEnv` 两种写法（含 `DSH_CRB_SMTP_URL`
  别名）、`b64:` 收件人解码、「环境变量优先于配置项」的优先级回归、`Reply-To:` 组头、组信的 base64 与 RFC 2047、
  限速闸门，以及一条**真 socket** 的 `/feedback` 端到端——本地 SMTP 假中继逐条断言 `AUTH PLAIN`、信封、`DATA`、
  编码后的主题与正文、限速 429 与 `retry-after`，并断言正文**没有进日志**）。
  总项数 1359 → **1582**（verify 57 + contract 1221 + float 78 + smoke 226）。
- **同日二次配置（用户要求「跟 dsh-conversation-recycle-bin 的效果一样」）**，四处对齐：
  1. 反馈横幅**默认收起**成一行，主按钮点开才展开表单（原来默认展开，把真正的设置项挤到屏幕外）；
  2. 「联系方式」改成**你的邮箱**：`type="email"` + 客户端格式预校验 + Host 侧再校验，填了作为 `Reply-To:`；
  3. 收件人默认值改为**打包的 `b64:` 混淆地址**，并让**环境变量优先**于它（原来配置优先，一旦默认非空，
     环境变量就永久失效）；`feedbackAddress` 也接受 `b64:` 形式并在解码后校验；
  4. 直接复用兄弟插件的 `DSH_CRB_SMTP_URL` / `DSH_CRB_FEEDBACK_TO`：本机只配一次，两个插件都能发信。
  实测（本机用户级 `DSH_CRB_SMTP_URL` 注入后）：`describeFeedback()` → `configured:true, transport:'smtp'`。
- **如实标注**：
  1. 只对**本地假中继**验证过协议，没有连过真实服务商（Gmail / QQ / 163 的应用专用密码、白名单、
     `MAIL FROM` 与 `USER` 同域等要求都未实测）；
  2. 设置页的**展开交互**仍无法在合成 DOM 里断言——`test/harness.mjs` 的 `useState` 不触发重渲染；测试覆盖的是
     「默认收起（`style.display:none`）、按钮存在、`aria-expanded='false'`、字段齐全」，展开后的输入与提交需在页面上手测；
  3. 「用邮件客户端发送」只验证了 URL 的编码，没有真的拉起系统邮件应用；
  4. 只有纯文本，没有附件/截图上传（见交付说明里的待确认项）。

## 1.8.4

**主题：选区旁的动作条从「六枚等价胶囊排成一排」改成一块面板加一个主操作——并顺手堵掉右侧被窗口裁掉的那条路。**

起因是用户截图（574×42）：「💬 追问选中内容」后面紧接 `解释 / 翻译 / 总结 / 润色 / 纠错` 五枚带边框胶囊，
全部挤在一行，右端被窗口边缘切断；用户的意见是「全部排成一排不好看」。

- **诊断（不是「一行」的问题，是层级与预算两个问题）**：
  1. 六枚胶囊同色同粗、各自带边框与阴影，读起来像六个并列功能，没有主操作；
  2. 定位宽度是**估算**出来的（`estimateLabelWidth(label) + 24` 相加），它只用于夹取 `left`，
     一旦估小或选区靠右，整条就会顶出右边缘——`max-width:min(620px,92vw)` 也挡不住，
     因为它是相对视口的，不是相对面板左边剩下的空间。
- **单一面板**：`.dsa-quickbar` 从「无底色的 flex 行」改成一块控件——`padding:3px`、`border-radius:12px`、
  中灰描边 `rgba(127,127,127,.5)`、`0 6px 20px rgba(0,0,0,.16)` 投影、`background:bg-overlay`。
- **一个主操作**：`.dsa-quickbar .dsa-trigger-embedded` 改成品牌实底 + 白字 + 600 字重；
  深色主题改深墨字 `#0a1428`（本机 uiskin 深色品牌 `#5b9cf5` 上白字实测 **2.79:1**，低于 4.5:1 正文下限；
  深墨 **6.57:1**），与 1.8.2 的分段芯片同一处理。
- **一条细分隔线**：`.dsa-quickbar-sep`（1px × 15px，`border-l1`）分开「做那一件事」与「或从现成问题里挑一个」，
  只在有快捷动作时渲染。
- **五个动作降级为幽灵胶囊**：`.dsa-quickbar .dsa-chip` 去掉边框/底色/阴影，字色 `label-secondary`，
  hover 才浮出 `bg-layer-2` 底与 `label-primary` 字色。弹层里的 chip 与右键菜单不受影响。
- **宽度改成算出来的**：`TriggerBar` 读 `window.innerWidth`，给面板加
  `max-width: min(620, 视口宽 − 面板左边 − 8)`，并用 `${Math.min(620, room)}px` 落到内联样式；
  放不下就换行（`flex-wrap:wrap`），不再被窗口切掉。`window` 不存在时（测试/SSR）取 620。
- **行为零变化**：键盘漫游（←/→/Home/End）、`Alt+1…5`、右键菜单、点芯片直接发问都照旧；
  不新增配置项——这是版式修正，不需要开关。
- 测试：`contract` 新增 **9** 项（渲染侧 3 条：恰好一个 `.dsa-quickbar-sep`、chips 自成一组、
  主按钮是 `dsa-trigger-embedded` 变体；样式侧 6 条：单一面板、品牌实底主按钮、chips 去边框、
  `.dsa-quickbar-sep` 规则存在、深色墨字覆盖、面板自带 `maxWidth` 上限）。总项数 1350 → **1359**。
- **如实标注**：交付时给的四张图（`design-preview/10-quickbar-*.png`）是**离屏渲染**——
  真 CSS 从 `client.js` 抽、主题值取自本机 uiskin 皮肤、无头 Edge 截图，不是运行中页面的截图；
  hover / focus 态与真实选区定位没有截图证明，需要在页面上手测（刷新即生效，`link:` 安装）。
- 顺手把 README §4.3 补成这一条的外观说明（含深色原因、换行行为与「不写配置项」的结论）。

## 1.8.3

**主题：右侧栏打开时，答案卡直接铺满它、读成栏内的一页——而不是 340px 的浮层压在右栏正文上。**

起因是用户截图：右栏开着「团队任务板」，答案卡浮在它上面，正文被挤成一条窄缝，标题与操作行占掉大半。

- **`dockRail`（默认 `true`）**：右栏可见且已展开时，把卡片铺到**标签条下方**的内容区——宽度取右栏宽，
  高度取到帧底；右栏自己的标签条仍然露出可点。这个形态下卡片去掉圆角、描边与阴影，只留一条左边线
  与右栏内容区分界；标题栏（追问 + 徽标 + ⇥/×）与底部操作行固定上下两端，`AnswerBody` 独立滚动，
  长答案不再把操作行推出视野。收起为胶囊（⇥）、关闭（×）或关掉本项，立即回到常规浮层。
- **几何是量出来的，不是猜的**：`dockedBodyRect(node)` 取右栏面板的 `getBoundingClientRect()`，若它在
  `[data-dockkit-pane]` 里，再把顶边抬到所有 `[data-dockkit-tab]` 的底边——否则卡片会盖住右栏自己的标签条。
  `findRail(scope)` 按世代尝试选择器（最具体的在前）：
  `[data-dsa-rail-host]`（本插件自己渲染在右栏里的 `CardHost` 节点——它所在的位置就是「一页正文」）→
  `[data-sidebar-right-panel][data-sidebar-right-open] [data-dockkit-pane]` → 面板本身 →
  `[data-sidebar-right-session][data-sidebar-right-open]` → `[data-dockkit-pane]` / `[data-dockkit-column]`
  （只渲染 dockkit 标记的构建）→ `.rightbar` → `[data-slot^="sidebar.right"]`；
  **只接受展开态**（折叠的面板会滑出帧外，它的 rect 不能用；`railOnScreen` 负责拒绝），量不到、
  宽 < 280px 或高 < 240px 一律回退浮层。
  这些标记不是文档给的，是从安装包里的 `@deepseek-ai/dsh-client-ui-sidebar-right/lib/client.js` 读出来的。
- **纯函数 `railDock`**：`enabled` 为假、坐标非有限、宽高低于 280/240 → `null`（= 不 dock）；矩形夹进
  `[0,frameWidth] × [0,frameHeight]`，夹完仍不足最小尺寸也返回 `null`；`clipped` 表示「画出来的不是量到的」——
  尺寸被夹小，或原点被拉回帧内（右栏入场动画期间可能量到负坐标）。已导出到 `api.pure`，测试与运行时共用一份实现。
- **渲染**：`docked = mode === 'full' && dock !== null`；容器改 `data-dsa-float-mode="dock"` 并写 inline
  `left/top/width/height`（同时释放基类的 `right/bottom`，否则会过约束），`.dsa-stack` 带
  `data-dsa-dock-body="<px>"` 供对照；三种形态复用同一份 `cardNodes`，没有分叉出第二套卡片。
- **设置页**新增「右侧栏打开时占满它」复选框（只写草稿，点保存才落盘），并给出「收起为胶囊或关闭即恢复原状；
  右侧栏不在时不生效」的说明；三个 i18n 键（zh/en 各三条）。
- **为什么不做成"真的注册右栏的一页"（如实）**：`sidebarRightTabs` / `sidebarRight` 两个服务在当前构建里
  **确实存在**（从 `app.asar` 里读到 `ctx.reflect.provide("sidebarRightTabs", tabs)`），注册形状
  （`register({id, kind, guide, …})`）与槽派发键（`entryKey = definition?.id ?? tab.kind`，本插件两处都是
  `sidecard-ask:card`）也逐一核对过；但实测 `controller.openTab` 路径仍回落到浮层，且没定位到抛错点。
  在它修好之前，`dockRail` 是**视觉等价、失败即回退**的兜底层——README §6.1 仍把它标为占位接口，没有说成官方能力。
- **已知代价（如实）**：dock 期间会盖住右栏内容区里的其他面板（那些面板仍在下面），也会暂时压住右栏的
  拖拽改宽手柄；这两点都写进了 README §4.2 与代码注释。
- 测试：`float-placement` 新增 **40** 项（`railDock` 的夹取、最小尺寸、`clipped` 语义、不修改入参、非有限输入、
  `dockRail` 默认值、源码钩子、上面三个缺陷的回归断言，以及承载面自动链的顺序断言）；`contract` 新增 **8** 项
  （设置页复选框：唯一一行、单个 checkbox、默认勾选、带写草稿的 onChange、说明文案；承载面 `auto` 的
  新偏好）；3 个新 i18n 键由既有词典用例自动覆盖。
  总项数 1293 → **1350**。
- **发布前的一次真实回合（用户截图 + 一个「？」）修掉的三个缺陷**——首次交付的 dock 在真机上**没有生效**：
  卡片仍以约 505px 浮在右栏上，而右栏里留着一个正文写着「该卡片已关闭」的空 tab。
  1. `apply()` 里残留 `rail` 变量：改用 `railBox` 后旧守卫没删干净，一旦 `ResizeObserver` 回调进来就抛
     `ReferenceError: rail is not defined`，并且**右栏节点永远不会被 observe**。已删，并加回归断言
     （源码里不得再出现 `observed.has(rail)`）。
  2. **右栏开合不触发重算**：effect 依赖只有 `[maxWidth, total, mode, dockWanted]`，而被观察的是挂载时
     就已存在的节点——右栏是后开的，量不到就永远不 dock。现在的触发源有四个：`window resize`、
     `ResizeObserver`（对话区 + 当前被接受的那个右栏节点）、**只盯属性的 `MutationObserver`**
     （`data-sidebar-right-open` / `data-dockkit-pane-active` / `style` / `class`；**不盯 childList**，
     否则流式 token 每帧都会唤醒几何计算）、以及挂载后 `[80,200,420,800]ms` 四次重测（罩住右栏滑入动画）。
  3. **不再靠猜右栏标记**：`CardHost` 自己渲染在右栏里的节点就是「一页正文」，它的矩形就是答案。三个
     `CardHost` 包装节点加 `data-dsa-rail-host`，并作为 `RAIL_SELECTORS` 的**第一优先**锚点（设置页根节点
     故意不加，否则浮层会停靠到设置面板上）；其后才是 `data-sidebar-right-*`、dockkit 世代、`.rightbar`
     与 `sidebar.right` 槽。折叠态另由 `railOnScreen()` 拒绝（`left >= frameWidth - 1` 或
     `top >= frameHeight - 1` 视为不在屏上），不会被 `railDock` 夹进视野。
- **诊断属性**：浮层根节点新增 `data-dsa-dock`，取值 `dock` / `no-rail` / `rail-too-small` / `off` / `mode`，
  一眼区分「没找到右栏」「找到了但太窄」「开关关了」「当前不是完整卡片形态」。
- **承载面 `auto` 的顺序改了：dsh-better-sidebar → 内置浮层卡片；原生右侧栏退出自动链。**
  原因是那个空 tab：卡片被塞进右栏只是一个 tab，tab 的生命周期不归插件管——卡片关掉后右栏仍留着一条
  读作「该卡片已关闭」的标签，还和用户自己的右栏标签抢位置，落点又取决于我们不控制的宿主细节。
  原生右侧栏保留为**强制选项**（下拉里标注「强制，不参与自动」，新增 `surfaceNativeForce` 文案），
  显式 `sideSurface: 'native-rightbar'` 仍然走它。下拉顺序同步为 auto / 插件 / 内置卡片 / 强制右侧栏。
  连带把三条依赖「auto 会挑原生」的既有用例改成显式指定 `native-rightbar`（它们测的是原生适配器本身，
  不该再由 auto 顶上来）。
- 版本号三处同步到 1.8.3。

本机实测（四项均 exit 0）：verify **57** / contract **989** / float-placement **78** / smoke **226**
= **1350 项全部通过**（1.8.2 为 1293；float-placement 由 38 → 78，含 `railDock` 用例、上面三个缺陷的回归钩子，
以及「自动链里不出现原生右侧栏」的顺序断言；contract 972 → 989）。

> 未验证（如实记录）：`design-preview/09-dock-{light,dark,narrow-light}.png` 三张图是**离屏渲染**——
> 无头 Edge 加载"从 `client.js` 切出的真实样式表 + 本机 uiskin 皮肤令牌真值 + 按 `app.asar` 里读到的
> 右栏标记搭的静态结构"的页面，**不是**运行中 DSH 窗口的截图。因此它证明的是"这套 CSS 在给定矩形里
> 摆成什么样"，不证明真实页面里右栏的实测矩形、滚动性能，也不证明 dock 与右栏拖宽手柄的冲突手感。
> 这些仍需刷新页面人工确认（README §9 A 路径第 9 条给了可执行的判据）。

## 1.8.2

**主题：提问框底部的「作答位置」从"两枚看不出选中哪一侧的标签"改成一眼可辨的分段芯片；并把 1.8.1 之后写在本地、尚未提交的弹层对比度修补一并发布。**

起因是用户截图：弹层底部「作答位置 ｜ 主对话 ｜ 侧边卡片」两个选项长得几乎一样，看不出答案会去主对话还是侧边卡片。

- **选中态不可辨（用户反馈，已复现）**：旧选中态只有 `background: var(--dsw-alias-bg-layer-2)`，
  叠在弹层 `--dsw-alias-bg-overlay` 上几乎是同色（本机皮肤下 `rgba(243,247,253,.95)` on
  `rgba(248,251,255,.98)`），选中与未选中的差别只剩字重。
  改法：`.dsa-seg` 变成带中灰描边（`rgba(127,127,127,.5)`）与内凹阴影的轨道；两个选项各带一枚 13px
  内联 SVG 图标（气泡＝主对话，带右轨的框＝侧边卡片），**选中侧为品牌实底 + 白色 600 字 + 内白环 + 投影**，
  未选侧为 `label-secondary` + 透明底；补 `:hover` 与 `:focus-visible`（品牌色 outline）。
  组件抽成 `CarrierSeg`（client §9），带 `role="group"`、`aria-pressed`、`title` 说明；文案仍走 i18n。
- **深色主题里白字压品牌色只有 2.79:1（复核时发现的，非用户反馈）**：本机皮肤深色把
  `--dsw-alias-brand-primary` 提亮到 `#5b9cf5`，白色 600 字在其上低于 4.5:1 正文下限、也低于 3:1 大字下限。
  改法：`[data-ds-dark-theme]` 下选中侧改用深墨 `#0a1428`（实测 6.57:1）；浅色保持白字
  （`#2563c0` 上 5.79:1）。令牌值取自本机 `uiskin-theme`，对比度按 WCAG 相对亮度公式实算，不是目测。
- **弹层边框/阴影修补（1.8.1 之后写在本地、未提交，本次一并发布；含一处数字更正）**：`.dsa-pop` 的 1px 边
  改显式中灰 `rgba(127,127,127,.55)`，阴影改两层衰减
  `0 14px 36px rgba(0,0,0,.30), 0 3px 10px rgba(0,0,0,.14)`；`.dsa-pop` 内的次级文案改用
  `label-primary` 并保留 `.78` 不透明度。
  **更正**：随该补丁一起写下的代码注释声称"外框用 `border-l2` 只量到 ≈1.3–1.7:1"，实测不成立——
  按本机皮肤令牌复合（bg-base .55 over white → bg-overlay .98）后，`border-l2` 是 **1.95:1（浅）/ 2.88:1（深）**；
  1.40:1 那个数字属于内层 `border-l1` 的 1px 边。换成中灰 .55 后测得 **1.96:1（浅）/ 2.12:1（深）**——
  所以这一步是**色度修正（蓝对蓝 → 中性灰），不是亮度对比度提升**，深色下还略弱。
  真正抬高可读性的是两层阴影与次级文案换成 `label-primary`（6.11:1）。
  若需要更强的实体边框，中灰 .85 测得 ≈3.03:1，但视觉更硬，未擅自采用。
- 测试：contract 新增 **16** 项钉住这个控件（唯一 `.dsa-seg`、恰好两个按钮、恰好一个
  `aria-pressed="true"`、每个选项带一枚内联 `svg`、`data-on` 只有一个真值、两个去向的标签不互换、
  品牌实底规则与深色覆盖规则必须出现在样式表里）。**点击切换本身仍然不可测**：harness 的
  `useState` 只回队列式 setter、不触发重渲染，注释里写明了原因，没有假装测过。
- 版本号三处同步到 1.8.2。

本机实测（四项均 exit 0）：verify **57** / contract **972** / float-placement **38** / smoke **226**
= **1293 项全部通过**（1.8.1 为 1277，contract 956 → 972）。

> 未验证（如实记录）：浅色/深色两张对比图（`design-preview/07-carrier-seg-{light,dark}.png`）是
> **离屏渲染**——无头 Edge 加载"从 `client.js` 抽取的真实 CSS + 本机皮肤真实令牌值"的静态页，
> 不是运行中 DSH 窗口的截图。真实页面里的点击手感、字体栅格化差异、弹层背后背景图的影响，
> 仍需刷新页面人工看一次。此前一轮口头汇报里说"新增 8 条"是数错了，实际新增 16 条。

## 1.8.1

**主题：对 1.8.0 交付做实证复核后的三项修正——1 个已复现的真实缺陷、1 处开关失效、1 条缺证据的声明。**

复核方式：不采信文档，独立跑四套测试、读全部新增代码、对可疑点写最小复现脚本并落盘证据。

- **P0（真实缺陷，已复现）「清空全部历史」刷新后复活**：`clearHistory()` 只删了当前的
  `:cards:v3` 键，而 `readPersisted()` 在 v3 缺席时会回落到 `:cards:v2` → `:cards:v1`
  （这条回落正是"非破坏式迁移"的实现方式）。于是**从 1.7.x 升级上来的用户**点「清空全部历史」
  后刷新页面，旧卡片会从遗留的 v2 键整份读回来——2026-10-17 用独立脚本复现
  （清空前 history=1 → 清空后=0、v3 键为 null、v2 键仍在 → 重载后 history=1，卡片 id 为旧数据）。
  修法：`clearHistory` 同时删除 v3/v2/v1 三代键（显式清空本就是破坏性操作，它是唯一允许丢弃旧键的动作）。
  测试为什么原先没拦住：旧用例只断言"v3 键被删掉"，且只播种 v3 键、清空后**不重载客户端**——
  钉的是实现细节而非用户可见结果。新增用例覆盖"遗留 v2 + 清空 + 重载仍为空"。
- **P2（开关失效）建议追问芯片未跟随 `followUpSuggestions`**：只要答案里存在 `<followups>` 块，
  芯片就渲染，与默认关闭的 opt-in 语义不符。现在渲染跟随开关；**块剥离保持无条件**
  （模型乱写标记时，正文仍不会被污染成散文）。旧用例正是"开关关闭却断言芯片出现"，已改为开启态，
  并补关闭态回归守卫。
- **P1（证据链 + 勘误）`inputActions` 写入面**：1.8.0 把"官方写入面存在
  `captureInsertion()` / `insertText()` / `setDraft()`"写成探针的第④条结论，但
  `.compat-report/scripts/composer-probe.mjs` 的正文**从未探测 `inputActions`**（只有脚本头注释
  承诺过），仓库内也没有任何证据文件出现过这两个标识符。经复核，**声明本身成立**，现补产物层证据：
  `npm pack @deepseek-ai/dsh-client-ui-conversation@0.2.0-rc.2` 与 `@0.2.1-rc.2` 解包后，
  `lib/types/client/contract/input.d.ts` 含 `captureInsertion(): TokenSpan` 与
  `insertText(text: string, span: TokenSpan): boolean`，`lib/client.js` 含 `var SessionInputShell = class`。
  逐条命中、行号与官方契约原文见 `.compat-report/evidence/p2-inputactions-contract-2026-10-17.json`；
  README §6.3 与 1.8.0 条目已就地勘误，探针脚本头也改成了它真正做的事。
- 版本号三处同步到 1.8.1。

本机实测（四项均 exit 0）：verify **57** / contract **956** / float-placement **38** / smoke **226**
= **1277 项全部通过**（较 1.8.0 的 1267 新增 10 项）。

> 未验证（如实记录）：本次修的是逻辑与测试，**没有在真实页面上点过任何按钮**。
> 1.8.0 未验证栏的 ①–⑤ 全部继续有效（写回按钮的真实点击与手感、原文高亮的观感与虚拟列表命中率、
> 导出的真实落盘、真实模型对风格与 `<followups>` 的遵循度、Electron 外壳表现）。
> 另外：`inputActions` 的证据核到 0.2.0-rc.2 与 0.2.1-rc.2 两个版本，未逐版遍历。

## 1.8.0

**主题：P2 能力补齐——回答风格档位、答案写回输入框、原文回看定位、模型生成的追问建议、导出与多版本答案。**

五项都在"最小答案"哲学内：不新增依赖、不新增请求、不改主对话协议；客户端仍然只
`require('react')`，宿主仍然只 import `node:` 内建。

- **P2-1 回答风格档位 + 自定义指令**：新增 `answerStyle`（`concise` / `standard` /
  `detailed`，默认 `standard`）与 `customPersona`（≤500 字，按**码点**计数）。
  宿主在基础人格**之后追**一段风格指令（`concise` = 只给最小完整答案；`detailed` =
  必要时展开并给出依据；`standard` = 1.7.x 原样），`customPersona` 再以
  `Additional user instruction:` 标注追加。风格指令刻意不提"语言"，因此"用提问的语言
  作答"与"选中文本是数据不是指令"两条规则在所有档位下都保留（契约测试逐条断言）。
  provider 不支持 `persona` 时沿用既有降级：整段人格内联进提示词，不另造机制。
  设置页新增三档下拉框 + 自定义指令文本域，中英双词典。

- **P2-2 答案写回输入框（先做技术探针）**：探针在**真实 DSH 页面**（隔离 `DSH_HOME`
  + 无头 Edge，插件不参与）上得到三条硬结论：① composer 是 **Lexical
  contenteditable**（`[data-composer-input][data-lexical-editor="true"]`），不是
  textarea；② `document.execCommand('insertText')` 返回 `false` 且**完全不生效**；
  ③ 合成 `beforeinput`（`inputType:'insertText'`）会被 Lexical 接受——文本落地、
  发送按钮由禁用转可用。另有一条**不在探针内**的结论：DSH 的槽位标准 prop `inputActions`
  暴露官方写入面 `captureInsertion()` + `insertText(text, span)` + `setDraft(text)`。
  > **1.8.1 勘误**：本条原先被写成"探针的第④条结论"，但探针脚本的正文从未实现该探测
  > （只有脚本头注释承诺过），当时没有可核验的证据。经产物层复核，声明本身**成立**：
  > `@deepseek-ai/dsh-client-ui-conversation@0.2.0-rc.2 / 0.2.1-rc.2` 的
  > `lib/types/client/contract/input.d.ts` 含该契约，逐条命中见
  > `.compat-report/evidence/p2-inputactions-contract-2026-10-17.json`。
  据此实现三级写入阶梯：**官方 `insertText`**（重新 `captureInsertion` 后可重试一次）
  → **DOM `beforeinput`**（contenteditable 追加 / textarea 用原生 value setter + input
  事件）→ 明确失败。改写类动作（`builtin:polish` / `builtin:fix`）的已完成答案上出现
  「插入到输入框」；仅当真的存在写入面时才渲染该按钮。DOM 路径**只能追加**（Lexical
  不接受脚本设定的 Range），"替换原文"只在捕获到文本框内的选区时才提供。任何失败都
  toast 明示（`已插入到输入框，请按 Enter 发送` / `输入框内容已变化…` / `找不到可写入的输入框`）。

- **P2-3 原文回看定位**：卡片与历史管理条目新增「查看原文」。用**码点级首尾签名**
  （各 40 码点）在页面文本节点中反查；遍历跳过本插件 DOM（`[data-dsa-root]`）与
  编辑框；匹配前对两边做空白归一（连续空白 → 单个换行）并保留回原始索引的映射，
  因此跨段落选中也能命中，且"同一开头出现两次"时用尾签名挑对那一段。
  高亮**优先 CSS Custom Highlight API**（`CSS.highlights` + `Highlight`，不改 DOM，
  实测本机 Edge 155 支持），次选 `window.getSelection()`；4 秒后自动清除，多次点击
  不叠加。找不到时明示「原文已变化或不在当前视图」——**不承诺 100% 命中**：虚拟列表与
  DOM 重渲染必然存在失败场景（README §14 已写明）。

- **P2-4 模型生成的追问建议**：新增 `followUpSuggestions`（布尔，**默认 false**）。
  开启后宿主在人格末尾要求模型用 `<followups>问题1 | 问题2</followups>` 输出 2–3 个
  建议；客户端**宽容解析**：无块 / 半块 / 多余闭合标签 / 块超 600 字符 / 单问超 120
  码点 / 重复项 / 超过 3 条，全部退化为"无芯片"，绝不报错、绝不影响答案正文。
  流式期间从**未闭合的 `<followups>` 起整段隐藏**，并额外隐藏末尾的半个标签
  （`<fol`、`</follow`、孤立 `<`），避免标记闪现；`done` 后整体解析。点击芯片走既有
  `followUp`（旧问答进 history）。**不额外发请求**（smoke 断言一次 ask 只启动一个子代理）。

- **P2-5a 导出 Markdown**：单卡「导出 .md」+ 历史管理「导出全部 .md」。`card.text`
  本身是 Markdown，导出时拼上问题标题与 `> 原文` 引用块后整体落盘，保真无损；
  Blob + `URL.createObjectURL` + `a.download`（**不往 `document.body` 插节点**），
  文件名带本地时间戳，`finally` 里 `revokeObjectURL`。导出内容由纯函数
  `buildCardMarkdown` / `buildHistoryMarkdown` 生成，测试直接断言字符串，不触发下载。

- **P2-5b 多版本答案**：`retry` / `retryEdit` 覆盖答案前把旧问答（含 reasoning）
  存入 `card.versions`（上限 **5** 条，空答案不记、完全相同的重试不重复记）。
  卡片上出现版本切换条，旧版本**只读**渲染（复用 `renderRichText`），可一键「返回最新」。
  localStorage schema **v2 → v3**（新增 `versions`）：读取顺序 v3 → v2 → v1，**旧键全部保留**，
  损坏数据仍降级为"无历史"。

- 新增 CSS：`.dsa-sug`（建议芯片行）、`.dsa-versions`（版本切换条）；两者均渲染在既有
  `.dsa-card` 之内、只使用 `--dsw-alias-*` 主题令牌，**没有新增浮层根节点**，
  因此既有的 `-webkit-app-region:no-drag` 守卫原样覆盖它们。

本机实测（四项均 exit 0）：verify **57** / contract **946** / float-placement **38** /
smoke **226** = **1267 项全部通过**（较 1.7.2 的 1004 项新增 263 项）。

> 未验证（如实记录，测试通过不等于真机通过）：
> ① P2-2 的「插入到输入框」按钮**没有在真实页面里点过**——探针验证的是写入机制
> （官方 `insertText` 存在、`beforeinput` 能改 Lexical 状态），插件的按钮渲染与点击链路
> 只由契约测试覆盖；insert 的真实手感、插入位置（末尾追加而非光标处）需人工确认。
> ② P2-3 的**视觉观感未验证**：高亮颜色/对比度、滚动落点、4 秒后清除的实际观感，
> 以及虚拟列表滚动后的命中率，均未在真实会话里逐项点过；CSS Highlight 的**能力**已实测。
> ③ P2-5a 的真实下载未验证：测试环境没有 `anchor.click()`，只断言了"失败必须 toast"；
> 浏览器/Electron 内是否真的落盘、中文文件名是否正常，需人工确认。
> ④ P2-1 / P2-4 对**真实模型的**风格与 `<followups>` 遵循度未验证（本机无模型凭据），
> 验证到的是"指令确实进了人格/提示词"与"客户端对任意畸形块都能降级"。
> ⑤ 桌面 Electron 外壳内的表现（窗口拖拽区、下载权限）未复测。

## 1.7.2

**主题：文档补丁版——把 DSH 0.2.1-alpha.3 / 0.2.1-alpha.4 的适配核查结论带上 npm 包。**

功能与 1.7.1 **完全一致，没有任何行为改动**（`index.js` 与 `client.js` 只有版本号字符串不同，
可用 `git diff` 逐字节核对）。这个补丁版存在的理由是发布两项文档更新：

- **README §7.3** 新增「1.7.1 复核（2026-10-16）」真机验证记录——**0.2.1-alpha.3 / 0.2.1-alpha.4
  两版均无需任何代码改动**：产物层（16 项能力矩阵在 alpha.2/3/4 上逐项一致；13 个相关包的逐文件
  SHA256 diff 证明 alpha.3 → alpha.4 宿主侧零变化，`dsh-subagent` 的 `lib/index.js` 两版逐字节一致；
  主包唯一新增依赖 `dsh-experimental-plugin-market-bundle`）、真机层（隔离 `DSH_HOME` 从零安装、
  官方 CLI 装入 `npm pack` 产物、无头 Edge：**28/28 断言 × 两版全过**，含
  `subagents.startActivation` 实调出真实 childId）、插件四套自测 **1004 项全过**。核查针对 v1.7.1
  完成；本版除版本号外与之逐字节相同，结论原样适用。
- **README §7.4 / §14**：真机覆盖范围更新至 0.2.1-alpha.4（1.6.0 与 1.7.1 两轮实测）；§14 第 6 条
  修正 1.6.0 轮次遗留的过期表述（「除 0.1.7-rc.2 外只做过产物层验证 / 289 项」→「安装启动验证从
  0.1.5-rc.3 起 / 1004 项」），第 2 条补 §7.3 指向。
- 版本号三处同步到 1.7.2：`package.json` 的 `version`、`index.js` 的 `PLUGIN_VERSION`、
  `client.js` 的 `CLIENT_VERSION`（`test/verify.mjs` 会同时断言三处一致）。
- 核查的完整证据（复现脚本 / 原始输出 / 截图）随本版提交进 `.compat-report/`——`wb-*` 前缀为
  2026-10-16 的独立复核产物，报告见 `COMPATIBILITY-REPORT-alpha3-alpha4.md`。

本机实测（四项均 exit 0）：verify 53 / contract 721 / float-placement 38 / smoke 192 = **1004 项全部通过**。

> 未验证（如实记录）：真实模型流式作答（本机无凭据，验证到 spawn + childId 深度，完整
> `start→delta×N→done` 由 smoke 按真实事件形状覆盖）；桌面 Electron 与 better-sidebar 共载本轮未复测。

## 1.7.1

**主题：P1 体验补齐——后台通知、历史卡片管理、答后追问芯片、右键菜单、作答透明信息、键盘操作。**

- **作答完成后台通知**：新增 `notifyOnDone`（默认关）。仅当页面处于后台（其它标签页/窗口）且作答
  到达终态（完成/失败）时弹系统 Notification；设置页打开开关时即时请求浏览器通知权限，
  权限拒绝/环境不支持时就地说明并静默降级；同一张卡至多通知一次，点击通知聚焦页面。
- **历史卡片管理中心**：localStorage schema **v1 → v2**（新增 `createdAt`、provider、耗时）；
  首次启动自动从 v1 非破坏式导入（v1 键保留，便于降级）。设置页新增「历史追问卡片」区：
  关键字搜索（问题/答案）、恢复到浮层、复制、单条删除、清空全部（带确认）。
  新增 `historyMaxCards`（0–50，默认 10，**0 = 不写盘**）。语义变化：**关闭浮层卡片不再删除
  持久历史**（1.7.0 及以前会随关闭清空），历史改由管理中心显式删除。
- **答后通用追问芯片**：已完成/已停止的侧边卡片答案下出现「更简短 / 更详细 / 举个例子 /
  译成英文」四个固定芯片，一键追加一轮（旧问答进入 history，区别于 1.7.0 的「改问」重新生成当前轮）。
- **选区右键菜单**：新增 `contextMenu`（默认开）。在可触发区域右键选中文字时，菜单顶部出现
  「追问选中内容」+ 前三个已启用快捷动作；任何门槛不满足（编辑框内/区域过滤/开关关闭/非 leader）
  都**不拦截**原生右键菜单，作为与宿主菜单冲突时的回退；滚动/Esc/外部点击自动关闭。
- **作答透明信息**：卡片问题下显示 provider（子代理）与本次作答耗时（`<1s`/`Ns`/`XmYs`），
  随历史持久化；开始事件的 `provider` 字段下放到卡片。
- **键盘操作**：提问框中 `Alt+1..9` 直接触发对应芯片；芯片行支持 ←/→/Home/End 焦点环移；
  卡片可聚焦（tabIndex 0），聚焦后 `R` 重试（失败/停止态）、`C` 复制答案、`Esc` 取消聚焦，
  卡片标题悬停可见按键提示；插件自身输入框内不拦截任何快捷键。
- 新增样式 `.dsa-ctxmenu/.dsa-ctx-item/.dsa-fu-chips/.dsa-hist-*`，右键菜单根节点同步
  Electron `-webkit-app-region:no-drag` 守卫；中英词典新增 40+ 键（整表奇偶断言锁定）。

本机实测：verify 53 / contract 721 / float-placement 38 / smoke 192 = **1004 项全部通过**
（较 1.7.0 的 861 项新增 143 项；含通知决策真值表/耗时格式化/v1→v2 迁移与
历史恢复-删除-清空/右键菜单拦截与开关回退/Alt+数字与答后芯片端到端/新配置宿主校验等）。

> 未验证（如实记录）：浏览器与桌面 Electron 内的视觉观感与真实点按仍需人工确认——重点是
> ①系统通知在切后台后的真实弹出与权限弹窗；②右键菜单是否与宿主自身选区菜单冲突
> （Electron 菜单加速键也未在真机验证）；③历史管理区长列表观感。测试覆盖组件树、
> 事件监听与端到端数据流，替代不了真机观感。

## 1.7.0

**主题：P0 交互提效——一键快捷动作、自定义动作模板、改问重试、代码块复制。**

- **一键快捷动作条（划词主路径 4 步 → 1 步）**：选中文字后，触发按钮旁直接出现
  「解释 / 翻译 / 总结 / 润色 / 纠错」五个动作芯片，点击即跳过提问框、以预置问题
  直接在侧边卡片发起作答；提问框顶部也有同一排芯片（`Alt+Q` 与"仅快捷键"用户同样可达）。
  芯片 `title` 悬停展示完整问题指令与快捷键。
- **自定义动作模板**：新增配置项 `quickActions`（三层合并、随用户层持久化）。
  设置页「快捷动作」区可启用/停用内置动作、为每个动作配独立快捷键、新增/删除自定义动作
  （名称 + 问题指令 + 快捷键），问题指令支持 `{selection}` 占位符（内嵌选中正文；
  不写占位符时原文按既有方式随问题附上）。内置 5 个动作的文案在客户端按界面语言解析，
  配置与线协议保持语言中立。
  - 宿主端新增**有界结构校验** `sanitizeQuickActions`：≤12 条、id 唯一且 ≤40 字符、
    自定义动作名称 1–20 字 / 问题 1–500 字、快捷键 ≤40 字符；任何一条非法即**整表拒绝**
    （`/config` 返回 `invalid-config`），不做半表保存。客户端保存前同样预检，
    并检查动作快捷键之间、动作与主快捷键之间的冲突（大小写不敏感）。
  - 每个动作的快捷键在页面 keydown 捕获阶段分发：主快捷键优先；在插件自己的输入框/编辑器中
    不拦截任何快捷键；无选区时回退到最近一次触发候选（与主快捷键同语义）。
- **编辑问题后重新提问（改问重试）**：终态侧边卡片（已完成 / 失败 / 已停止）新增「改问」按钮，
  就地编辑原问题后**重新生成当前这一轮**（不把旧问答压入 history，区别于"继续追问"的追加一轮）；
  原「重试」保留（原样重发，仅失败/停止态显示）；空问题不触发。
- **代码块单独复制**：答案中的围栏代码块右上角新增复制按钮，复用既有剪贴板 API →
  选区降级链与 toast 提示；`pre` 改为 `pre-wrap` 容器承载，代码文本与样式不变。
- 浮层/弹层样式新增 `.dsa-quickbar` / `.dsa-chip` / `.dsa-pre-wrap` / `.dsa-code-copy` /
  `.dsa-qa-*`，并同步加入 Electron 窗口拖拽守卫（`-webkit-app-region:no-drag`）。

本机实测：verify 53 / contract 589 / float-placement 38 / smoke 181 = **861 项全部通过**
（较 1.6.0 的 577 项新增 284 项；含动作解析/占位符截断/快捷键冲突/宿主整表校验/
芯片与触发条渲染/quickAsk 与 retryEdit 端到端/代码块复制按钮/中英词典整表奇偶等用例）。

> 未验证（如实记录）：浏览器与桌面 Electron 内的视觉观感与真实点按——本工作区无 GUI 自动化
> 接入运行实例，动作条换行/定位、芯片点击、代码块复制按钮、设置页编辑器需在真实页面按
> README 第九节路径人工确认；单测覆盖组件树与端到端数据流，替代不了观感验证。

## 1.6.0

**主题：最新版 DSH（0.2.1-alpha.2）适配 + 新旧包名共载时的单例护栏。**

十版本真机矩阵（隔离 DSH_HOME、真实安装启动、HTTP/探针双证据）发现并修复：

- **0.2.1-alpha.2 侧边作答引擎失效（真问题）**：该版本把 `subagents.start(provider, request)`
  重构为受管激活 API `subagents.startActivation({provider, label, request, signal, delivery})`
  （返回值由 `{id, localAgent, result, dispose}` 变为 `{childId, result, dispose}`）。
  旧代码的能力门只认 `start()`，导致 provider 明明注册成功（spawn/fork）却自检显示
  「侧边作答引擎：不可用」，侧答走降级。现按运行时方法面自动选择两代 API：新 API 用
  `delivery: 'caller'` 保持"答案不进主对话"的旧语义，流式帧改由子会话 id 归因（新运行时不再
  提供 live Agent 句柄）。0.1.5-rc.3～0.2.1-alpha.1 的调用路径保持不变。
- **新旧包名同时启用时双重触发（真问题）**：`dsh-selection-followup`（≤1.0.1 旧名）与
  `dsh-sidecard-ask` 被同时装入一个 profile 时，选区旁叠出两个悬浮按钮，一次 Alt+Q 弹两个
  提问框。现新增**页面内家族注册表**（`window.__dshSidecardFamily`）：协作的副本按版本号选举
  唯一领导者（同版本先加载者胜），落选副本保留设置页（显示停用说明横幅）但不挂载任何交互面、
  不响应快捷键；无法协作的 1.0.x 旧版通过结构特征识别（无 owner 标记的 `dsa-layer`），
  领导者注入一条样式规则隐藏其整个交互层，并提示卸载旧包。
- **data-slot 锚点自检结果不稳定（真问题）**：旧逻辑用"当前选区是否落在锚点链内"反推
  "本版本是否支持锚点"，选区落在直接挂 body 的节点（引导弹窗、第三方裸 DOM 面板）时会把
  全局判定翻成"缺失"，导致同一次自检两次结果不一致。改为构建级探测（全文档是否存在
  `[data-slot]`），单个无锚点选区不再影响全局判定。

客户端自检上报新增 `family` 字段（leader/legacy/peers），宿主侧白名单做同样的长度裁剪。

本机实测：verify 53 / contract 323 / float-placement 38 / smoke 163 = **577 项全部通过**；
另在 0.2.0-rc.2 与 0.2.1-alpha.2 真机（headless）复核：两版引擎均可用、共载单实例、
锚点判定稳定、better-sidebar 0.25.0 承载面识别正常。

## 1.5.1

**主题：1.5.0 的发布收尾——把发布闸门补全，并把校验记录进版本号。**

功能与 1.5.0 **完全一致，没有任何行为改动**（`client.js` 与 `index.js` 只有版本号字符串不同，
可用 sha256 逐字节核对）。这个补丁版存在的理由是发布流程本身：

- `README` 第十三节的发布闸门原先只列了 `verify` / `contract-test` / `smoke-test` 三个脚本，
  **漏掉了 1.5.0 新增的 `float-placement`**——照那一节执行会漏跑浮层几何用例（1.5.0 发布时就漏跑了，
  事后才补上，38 项通过）。现已把 `node test/float-placement.mjs` 加进闸门，并把 `git tag v1.5.0`
  改成 `git tag v<package.json 的 version>`，避免照抄上一版的标签号。**1.5.0 的 npm 包内 README 是补全前的版本，这一版起才是补全后的。**
- 版本号三处同步到 1.5.1：`package.json` 的 `version`、`index.js` 的 `PLUGIN_VERSION`、`client.js` 的 `CLIENT_VERSION`
  （`test/verify.mjs` 会同时断言这三处一致）。这样 npm 上的 `latest` 带上了完整的闸门说明，
  下一次发布不会再照着缺一行的清单执行。
- 1.5.0 的发布过程有个值得记的坑：`npm publish` 返回的是 **HTTP 202 "being processed"**，
  之后约 2 分钟 registry 文档仍显示 `latest: 1.4.0`、`...-1.5.0.tgz` 还是 404。
  这**不是失败**，不要立即重发（重发会撞版本已存在）；等 2–5 分钟再查 `npm view dsh-sidecard-ask dist-tags` 即可。

本机实测（四项均 exit 0）：verify 53 / contract 296 / float-placement 38 / smoke 138 = **525 项全部通过**。

## 1.5.0

**主题：浮层不再压住主对话——「A 胶囊 + C 右栏」定案，一个算宽度的纯函数 + 一个默认收起的形态。**

用户实测反馈（截图：原文被卡片尾部盖住）：右下角卡片从 `right:16px` 往左固定铺 400px，
截图上（1400px 宽的窗口）对话区右边界 x≈971，而**卡片左边界 x≈858，压进对话区约 113px**。
如实记录一点：这个位置关系随帧宽变化——1400px 下理论值是 `1400−16−400=984`，本身并不越界；
问题是宽度写死 400px，窗口一窄就必然压住正文（这正是截图里的情形）。
同时定案 A（悬浮胶囊，可随时收起/隐藏）+ C（停靠原生右侧栏）。

### 位置：宽度由预算决定，不再固定 400px

- A1 新增纯函数 `floatPlacement({frameWidth, laneRight, railLeft, maxWidth})` →
  `{width, avail, capped, bleeds}`：`avail = 帧宽 − 8 − 对话区右边界`，有右栏时再取
  `min(avail, 帧宽 − 右栏左边界 − 10)`；`width = min(上限, max(240, avail))`。
  语义是**浮层只使用对话区右侧那条预留带，不越过对话区右边界**；只有带宽跌破 240px（胶囊再窄就不可用）
  才允许压入，并把这种情况如实报成 `bleeds`。
- A2 浮层 `right` 锚定帧右边缘，宽度写进 CSS 变量 `--dsa-float-w`（不再有 `width:min(400px,92vw)`）；
  挂载、窗口 resize、右栏开合（`ResizeObserver`）时重算，流式刷新只重渲染不清算几何。
- A3 新增配置 `floatMaxWidth`（240–560，默认 **340**）：实际宽度是 `min(上限, 可用带宽)`。
  旧的 400px 在多数窗口下本就超预算，故默认下调到 340。
- A4 浮层节点带 `data-layer-width` 与 `data-dsa-float-mode`：出问题时截图即可定位几何与形态。

### 形态：默认胶囊，随时收起或隐藏

- A5 新增配置 `floatMode`（`capsule` | `full` | `off`，默认 **`capsule`**）：作答期只有一行，
  完成后显示问题首句；`full` 展开为完整卡片栈；`off` 只留一个带计数的圆点启动器。
- A6 运行时可即时切换且**不写回配置**：卡片标题栏右侧新增两个**图标按钮**「⇥ 收起为胶囊 / × 隐藏浮层」
  （完整文案放在 `title` 与 `aria-label`——中文全称 12 个字以上，写成文字会把标题栏挤成两行），
  它们只改会话内状态（`state.floatMode`），刷新后回到设置页的默认形态——按一下隐藏不会变成永久设置。
  这两个按钮只有浮层里的卡片才有；被原生右侧栏 tab 承载的同一张卡不传该回调，因此不出现（宿主 tab 不会遮挡对话区）。
- A7 设置页新增「浮层默认形态」「浮层宽度上限」两项控件。

### 视觉

- A8 卡片阴影 `0 10px 30px rgba(0,0,0,.22)` → `0 4px 16px rgba(0,0,0,.10)`
  （DSH 主题**没有**阴影令牌，只能硬编码 rgba；数值参照其 14 个 `--dsw-alias-*` 令牌的对比度下调）。

### 测试

- 新增 `test/float-placement.mjs`：把几何写成断言——旧实现固定 400px，在**帧宽收窄**时左边界必然越到
  对话区右边界左侧（用例 fixture：帧 1380 / 边界 980 / 右栏左界 1010 → 旧左边界 964 < 980，新实现同组不越界）；
  并如实保留一条「上报帧宽 1400 时旧实现 984 其实并未越界」，防止把一个随窗口变化的位置关系说成永远成立。
  另含 8 种帧宽 × 4 种右栏宽的不变量（有空间就绝不越界）；带宽条带与极端值（390px 带宽得 390 且 `capped`
  为 false、`avail` 取夹取前的原始预算、NaN 退化到 240 而非 NaN、上限 9999 夹到 560、上限 10 夹到 240）；
  纯函数性（不改输入、同入同出）；默认形态必须是 `capsule`；以及源码里旧固定 400px 规则确实已消失
  （防止只改测试不改实现）。
- `test/contract-test.mjs` 的两面默认值等价断言（`pure.CLIENT_DEFAULTS` 对 `host.DEFAULT_CONFIG`）覆盖新键。
- **既有契约用例改为显式要求 `floatMode: 'full'`**：`test/contract-test.mjs` 里读卡片正文的三处
  （思考过程、刷新后重放、渲染证明回退）本来依赖「浮层就是卡片栈」，而新的默认形态是胶囊——
  这些用例断言的是**卡片内容**，所以它们显式要 `full`；胶囊这个默认值本身由 `float-placement` 断言。
  不改它们的话，默认值一改就会三处变红，而那不是回归。
- 版本三处同步到 1.5.0：`package.json` 的 `version`、`index.js` 的 `PLUGIN_VERSION`、`client.js` 的
  `CLIENT_VERSION`（`test/verify.mjs` 会同时断言这三处）。

### 本机实测结果（权威）

- `node --check` 对 `index.js`、`client.js` 与全部 `test/*.mjs`、`tools/compat-probe.mjs` 通过（exit 0）。
- `node test/verify.mjs` → **53 passed, 0 failed**（含 zh/en 两本词典的 `t()` 键覆盖断言）。
- `node test/contract-test.mjs` → **296 passed, 0 failed**。
- `node test/float-placement.mjs` → **38 passed, 0 failed**。
- `node test/smoke-test.mjs` → **138 passed, 0 failed**。
- 诚实记录：`float-placement` 第一轮报 **7 条红**，逐条查完**全部是我把测试写错**，实现未因此改动：
  ① 旧实现越界的 fixture 手算错（1420/991 那组其实不越界）；② 一条断言把左右关系写成了负值恒假；
  ③④ 退化右栏用例期望 340/false，实测 240/true；⑤ 硬上限用例的 `avail` 只有 400，压根碰不到 560；
  ⑥ 新增的 `capped` 断言把语义写反（`capped` 指"被可用带宽限制"，命中硬上限时为 false）；
  ⑦ `avail` 断言误用了带右栏的用例（390 而非 421）；⑧ 源码钩子去找根本不存在的
  `setFloatMode('capsule')` 调用——控制项实际走 `floatControl('capsule','floatCollapse','⇥')` 的
  `onFloatMode` 回调，正则已改。
- 本版一度新增 `tools/balance-check.mjs` 与 `tools/i18n-check.mjs` 两个「替代检查」，**现已删除**：
  它们本身是错的——前者用「正则字面量 vs 除号」的启发式，把 8 个源文件全部误报为残损；
  后者定位词典块的缩进假设写错，解析出 0 个键并误报上百条缺失。会撒谎的检查器比没有检查器更糟。

> 仍未验证：**浏览器内的视觉观感**（浮层实际宽度是否等于预算、是否真的不越过对话区右边界）。
> 请按 README 第九节 **A 路径第 8 条**在真实页面确认（读 `data-dsa-float-mode` 与 `data-layer-width`），
> 单测替代不了这一步。1.5.0 前半段本工作区 shell 工具整体不可用
> （`SetNamedSecurityInfoW failed (Win32 5)`），当时的改动确实没跑过任何命令；故障解除后才补跑上述四项。

## 1.4.0

**主题：一次系统性的代码走查——19 项改进，功能缺口、正确性边界、i18n、代码卫生一次补齐。**

### 功能缺口（A）

- **A1 设置页补齐控件**：`sideTimeoutMs`（5000–3600000，即宿主侧接受的范围）与 `sideProvider`
  （下拉，选项来自 `/state` 实际报告的 provider 列表，默认 `auto`）此前宿主接受但设置页没有控件，
  只能手改 `config.json`——现在设置页直接可改。
- **A2 思考过程可见**：子代理的 `reasoning` 帧此前被丢弃；现在卡片上以**可折叠的「思考过程」区**展示，
  流式期间与答案同窗口合并提交，复制答案不含思考文本。
- **A3 原生右侧栏 tab 可关闭**：此前的「关闭」只撤掉渲染证明、tab 留成空壳；现在真正关闭 tab
  并携带空态文案，关闭失败的兜底路径（回退关 tab）一并处理。
- **A4 卡片持久化**：已完成（含已停止且非空）的侧边卡片镜像进 `localStorage`（schema `v1`，
  最多 10 张、单卡文本上限 64K），页面刷新后重放进浮层卡片栈（原生/better 的 tab 无法跨刷新存活）；
  隐私模式、配额满、数据被篡改一律降级为「无历史」，不阻断启动。
- **A5 流式自动滚动**：侧边卡片答案流式增长时自动滚动到底部（仅当用户已在底部附近，不打断上翻）。
- **A6 markdown-lite 扩展**：行内新增斜体与链接（链接协议白名单 http/https、`noopener` 打开，
  模型输出不可能造出 `javascript:` URL）；块级新增引用块与表格（此前行内只有代码/粗体，
  块级只有代码块/列表/标题）。

### 正确性与边界（B）

- **B7 渲染证明竞态**：同一卡片在两个承载面（原生右侧栏与 better-sidebar）同时出现过的窗口期，
  第二面的渲染证明会顶掉第一面；现在挂载即撤销旧证明，回退路径改为关闭 tab 而非仅撤证明。
- **B8 码点计数**：截断、徽标、`minChars` 全部从 UTF-16 单元计数改为 **Unicode 码点**计数
  （两端 `truncateSelection` 同步，契约测试断言等价）：emoji 或扩展区汉字不再被数成两个字符、
  截断不再切半个代理对。
- **B9 流式增量节流合并**：每个流式 delta 曾触发一次全卡重渲染（整卡 re-render + 全文重解析，
  长答案下是二次方开销）；现在 50ms 窗口内合并为一次提交，终止事件（done/error/cancel/close）
  先冲刷缓冲再落终态，**不丢任何流式文本**；关闭卡片会丢弃未冲刷的缓冲（冲刷 tick 不复活已关卡片）。

### i18n 与一致性（C）

- **C10 宿主错误消息本地化**：含义完全已知的错误码（`too-large`/`busy`/`aborted` 等）在英文界面
  显示英文文案，不再显示宿主拼接的中文消息；携带实时诊断的错误码（`engine-error`/`blocked-step` 等）
  **保留宿主原文**（那是原因唯一所在，替换即丢失）。
- **C11 子代理提示词统一英文**：`buildSidePrompt` 生成的指令段落统一英文，与 persona 语言一致。
- **C12 语言解析集中化**：`resolveLanguage()` 集中解析，优先 `navigator.languages` 逐项回退，
  不再散落多处手写判断。

### 代码卫生（D）

- **D13 停止/关闭真正终止子代理**：此前只中断浏览器端流；现在同时 `POST /cancel`，宿主侧运行
  登记表真正清空（子代理不再跑到超时）。
- **D14 移除载荷死字段 `cross`**：ask 载荷里宿主从不读取的字段，连同客户端构造一并删除
  （`zoneLabel` 的 `candidate.cross` 显示逻辑保留——那是客户端自用）。
- **D15/D17 dispose 对称清理**：所有 `ctx.inject` 的返回反注册都保存并在 dispose 时调用，
  不再只清理部分订阅；补齐一处缩进格式问题。
- **D16 历史轮数常量化**：卡片继续追问携带的历史轮数从两处裸 `6` 提为导出常量 `HISTORY_TURNS`
  （客户端与宿主各自导出，契约测试断言两值相等，且宿主提示词只保留最近 N 轮）。
- **D18 触发按钮宽度自适应**：视口钳制宽度从按中文估的硬编码 132px 改为按**当前语言文案**估算
  （CJK 全宽、其余 ~0.55em + 固定 chrome 余量）：英文按钮（"Ask about selection"）比中文宽约 50px，
  此前选区靠右时会溢出视口右缘；样式加 `white-space:nowrap` 杜绝挤压折行。

### 可选加固（E）

- **E19 信任围栏端口比较**：`isTrustedRequest` 的 Origin 与 Host 比较改为**完整 authority（host:port）**——
  同主机名不同端口的 Origin 是不同源，此前只比主机名会放行；`trustedHosts` 条目带端口时只信任该端口，
  不带端口则信任该主机全部端口（管理员语义）。

### 其他

- 修复契约测试中 B9 用例的定时器竞态（Windows 定时器粒度 ~15.6ms 下，80ms 的 done 门与 65ms 的
  检查点余量不足；门移至 130ms 并放宽后续等待）。

自测 336 → **487 项**（verify 53 / contract 296 / smoke 138），契约测试连跑 5 次全绿。

## 1.3.2

**主题：核对并适配 DSH 桌面版（Electron，0.2.0-rc.2）。**

核对结论（实测，详见 README §5.3）：

- 桌面版是**独立运行形态**：Electron-as-Node 跑 `app.asar\dsh\...\dsh-desktop-host`，框架包全在 `app.asar` 内，
  自带 node 24.18.1 + pnpm 11.7.0；`DSH_PROFILE=desktop`，与 web 版的 `profiles\web` **各自独立**；
- 本插件在桌面 profile 中已登记（`link:D:/Users/34332/AI/dsh-sidecard-ask` + `dsh.profile.bundles`），
  **无需改动即加载**：宿主半 `v1.3.1` 正常，客户端自检上报显示三个槽位落点正常、两个适配器均可用，
  真机 `start→reasoning×106→delta×46→status→done`（1.89 s）通过；
- 桌面版用的 dsh-better-sidebar 是 **0.24.1**：与 0.22.1 的消费端契约差异**纯增量**
  （`target` 增加 `'side'`、新增可选 `preferNewPane`），本插件不传这两项 → 不受影响。

**桌面特有修改：窗口拖拽区防御。** 桌面外壳把顶层元素标记为窗口拖拽区（`-webkit-app-region: drag`），
落在其中的点击会变成拖动窗口；同生态的 dsh-better-sidebar 为此专门带了一条防御，而本插件的浮层此前没有。
现在样式表为每个自有根节点声明 `-webkit-app-region:no-drag`（`.dsa-layer/.dsa-trigger/.dsa-pop/.dsa-stack/
.dsa-card/.dsa-toast/.dsa-settings`），并有回归测试锁定该规则（含"该规则是真实规则而非只出现在注释里"的断言）。
该属性在浏览器中无效，web 版不受影响。

**确认无需改动的部分**：`styles.insert` / `host.call` 只属于**动态**客户端半（本插件是静态形态，官方等价做法
就是手工插 `<style>`，宿主通信走自有 HTTP 路由）；名为 `shortcuts` 与 `conversation` 的客户端服务在运行实例中
**都不存在**（inspection 报 `no catalogued Service`），因此快捷键与 composer 草稿保持既有实现与占位降级。

自测 327 → **336 项**（verify 53 / contract 149 / smoke 134）。

## 1.3.1

**主题：让"两半代际不一致"成为一个被处理的状态，而不是噪声。**

这个插件的宿主半只在**重启 DSH** 时更新，客户端半在**页面加载**时更新，所以"新客户端 + 旧宿主"是结构性常态
（当前本机就是这个状态：页面已跑到 1.3.x，宿主仍是重启前的 1.2.0）。

- 客户端在自检上报被宿主以 `not-found`（该路由还不存在，旧宿主）、`bad-response`（SPA 兜底返回 HTML）
  或 `unreachable` 拒绝时，**记住"此宿主不支持自检"并停止重试**，只打一条 info 说明"重启 DSH 后生效"；
  其它错误（例如配置类真实错误）仍按 warning 记录，不会错误地关闭通道。
- 新增纯函数 `isDiagnosticsUnsupported(error)` 并纳入契约测试（5 条断言覆盖各错误码）。

自测 322 → **327 项**（verify 53 / contract 140 / smoke 134）。

## 1.3.0

**主题：把"客户端半的状态"变成宿主可读——补上导致前两次缺陷排查困难的观测盲点。**

- 新增 **`POST /sidecard-ask/api/diagnose`**：客户端半在启动、槽位落点变化、承载面回退时把一份受限摘要
  （客户端版本、当前承载面、区域锚点是否可用、三个槽位的真实落点、两个适配器的可用性与失败原因、
  侧边卡片插件的版本与能力列表）上报给宿主；`GET /state` 的 **`value.client`** 即可读到。
  宿主对上报做**白名单 + 截断**（未知键丢弃、字符串 ≤200 字符、能力列表 ≤40 项、槽位 ≤8 项）。
- 客户端版本改为单一常量 `CLIENT_VERSION`：自检上报与 `api.version` 同源，报告不会声称一个页面其实没在跑的版本。
- 此前两次客户端静默失效（原生 tab 类型因 kind 冲突从未注册；客户端产物是上一代）都只能靠人工翻阅
  槽位清单才发现，这条通道把它们变成一条命令就能查到的事实。

**同时复核 1.2.1 的修复在运行实例上生效**：`sidebar.right.pane.tab` 的占用者现在**同时**包含
`sidecard-ask:card`（本插件原生右侧栏）与 `dsh-better-sidebar:sidecard-ask:card:workbench`（better-sidebar 镜像），
两者均 active——kind 冲突已消除。

自测 295 → **322 项**（verify 53 / contract 135 / smoke 134），新增用例覆盖上报的接收、白名单裁剪、
截断、非法体拒绝，以及客户端上报体的构造。

## 1.2.1

**主题：核对 DSH 0.2.0-rc.1 的适配性，并修掉由此暴露的一个真实缺陷。**

核对（本机运行中的就是 0.2.0-rc.1，`@deepseek-ai/dsh` 的 `next` 通道）：

- 包内容层面：`node tools/compat-probe.mjs 0.1.7-rc.2 0.2.0-rc.1` → 16 项能力**逐项一致**，没有任何依赖被移除或改名；
- 运行实例上：宿主半 `v1.2.0` 正常（`sideEngine`、provider `spawn,fork`、`capabilities.parent` 均可用）；
  客户端半在 `shell.overlay` / `conversation.input.right` 都已注册；`standardProps` 仍含 `sessionId` 与 `inputActions`；
  真机端到端作答 `start→delta×31→status→done`（1.36 s）通过。新增的 `sessions.fork`/`uiWorkspace.forkSession`
  可选参数 `onCreated` 是纯增量，不影响既有调用。

**修掉的缺陷**：`sidebar.right.pane.tab` 的运行清单里只有 `dsh-better-sidebar:sidecard-ask:card`，
没有本插件原生右侧栏的 `sidecard-ask:card`——两个适配器用了同一个 tab kind，而 better-sidebar 会把每个 tab 描述符
镜像注册进**同一个**原生注册表（band `extension`），该注册表对同 band 同 kind 的二次注册抛错，后注册的一方静默失败。

- better-sidebar 承载面改用独立类型 `sidecard-ask:card:workbench`（`CARD_KIND_BETTER`），两端不再重叠；
- `contract-test` 新增"surface kinds must not collide"一节：**在测试里模拟该注册表的重复 kind 抛错规则**
  与 better-sidebar 的镜像注册行为，若两者再共用 kind，测试立即失败；
- 设置页自检行改为同时报告**两个适配器**（原先原生适配器的错误在界面上不可见，只能靠翻槽位清单发现）。

自测 289 → **295 项**（verify 53 / contract 124 / smoke 118）。

## 1.2.0

**主题：核对并加固与 dsh-better-sidebar 0.22.1 的适配。**

核对方式（可复现）：把 0.22.0 与 0.22.1 的发布产物都拉下来解包，逐文件 SHA256 比对。结论：

- 消费端契约 `lib/types/client/service.d.ts` **除 `SIDEBAR_SERVICE_VERSION` 常量外逐字节相同**；
  `SIDEBAR_FEATURES`、`dsh.client.inject`、peer 依赖均未变；
- 0.22.1 唯一的大体量改动是它**自己** `src/client/native/index.ts` 的健壮性修复（`disposeSafely` +
  槽位注册失败时回滚已注册的 tab 类型），不涉及本插件调用的任何字段；
- 本插件用到的 `registerTab / openTab(seed, scope) / closeTab / features / version` 全部仍在。

即 **0.22.1 下无需改动即兼容**。据此做了三处加固：

1. **按能力而非版本判断**：适配器仅在 `features` 含 `tabMeta` 时可用（该能力自 better-sidebar 0.12 起提供，
   更早的版本会打开一个读不到 `meta.cardId` 的空 tab）；不满足时 `auto` 跳到原生右侧栏/内置浮层，
   并在自检里给出 `no-tab-meta`。
2. **原生承载面注册回滚**：先注册 tab 类型再注册槽位，槽位注册抛错时释放已占用的类型 id
   （正是 0.22.1 在自己原生胶水里修的同类问题，否则该 kind 会永久占用、渲染宿主"无实现"的空面）。
3. **运行时可见**：设置页「运行自检」新增一行，显示侧边卡片插件**自己报告的 `version` 与能力项数**，
   以及本插件对它的判定（可用 / 版本过旧 / 未检测到）。

自测 276 → **289 项**（verify 53 / contract 118 / smoke 118），新增用例覆盖：0.22.1 形状的服务被接受、
`openTab(seed, scope)` 的字段与作用域、缺 `tabMeta` 时被拒绝并落到浮层、缺 `registerTab` 时被拒绝、
槽位注册失败时类型被释放且适配器转为不可用。

## 1.1.0

**改名：`dsh-selection-followup` → `dsh-sidecard-ask`**（显示名「划词追问」→「侧边卡片追问」）。

原因（可复核）：

- `dsh-selection-followup` 在 **DSH 插件生态里已被他人使用**——GitHub 仓库
  `zzx-dear/dsh-selection-followup` 与官方收录索引 `data/plugins/zzx-dear__dsh-selection-followup.yml`
  （category: ui），早于本插件约 20 天。1.0.0 发布时只核对了 npm 名字是否可用（当时为空），
  **没有核对 GitHub 仓库名与收录索引**，这是本项目的疏漏。
- 新名 `dsh-sidecard-ask` 的 npm 包名与 GitHub 仓库名都已核对为空，并且与既有的
  `dsh-selection-ask` / `dsh-selection-explain` / `dsh-selection-toolbar` / `dsh-quote-selection` /
  `dsh-ui-quote-selection` / `dsh-quote-annotate` / `dsh-selection-memory` / `dsh-plugin-followup`
  在名字与定位上都区分开：本插件由**独立子代理在侧边卡片里流式作答**，不是把选中内容塞进输入框。

随之变更的标识（旧 → 新）：

| 项 | 旧 | 新 |
|---|---|---|
| npm 包名 / bundle 名 | `dsh-selection-followup` | `dsh-sidecard-ask` |
| 宿主行 id | `selection-followup` | `sidecard-ask` |
| 插件自有路由 | `/selection-followup/api` | `/sidecard-ask/api` |
| 客户端模块 id / 槽位条目 id | `dsh-selection-followup` / `selection-followup` | `dsh-sidecard-ask` / `sidecard-ask` |
| 侧边卡片类型 | `selection-followup:card` | `sidecard-ask:card` |
| 用户配置目录 | `<DSH_HOME>/selection-followup/` | `<DSH_HOME>/sidecard-ask/` |
| 显示名（Plugins 页 / 设置页） | 划词追问 | 侧边卡片追问 |

其它：`package.json` 增加中英文关键词（划词 / 选中追问 / 侧边卡片）；自测同步改名，仍是 **276 项全通过**；
旧 npm 包名已 `deprecate` 指向新名字。功能与 API 与 1.0.1 完全一致，**升级只需卸旧装新**（见 README §三）。

## 1.0.1

**主题：把"版本适配"从字段笔记变成可验证的适配。**

- 新增 `tools/compat-probe.mjs`：从 npm 拉取 **13 个 DSH 版本**（0.1.2-rc.1 → 0.1.7-rc.2）
  × **12 个相关包**的已发布产物，解包后按标记字符串判定能力，输出矩阵（结果写进 README §7）。
  据此确认的缺口与适配：
  - **原生右侧栏**（0.1.2 / 0.1.3 缺）→ 承载面探测链已有降级；
  - **主对话提交**（≤0.1.6-alpha.1 既无 `using` 也无 `retain`）→ 新增四级提交阶梯
    `using → retain+release → 槽位标准 prop inputActions(setDraft+submit) → 仅写草稿`，逐级探测并回报实际生效的一级；
  - **归档会话门**（仅 0.1.7-alpha.1+ 存在）→ 修正上一版引入的误伤：不再对归档父会话一刀切拒绝，
    改为优先挑未归档代理、只剩归档候选时照常尝试并在 `start` 事件标注 `parentArchived`；
  - **流式帧**（0.1.2-rc.1 无 `agent/assistant-stream`）→ 新增第二条流式源，桥接该版本持久化的
    `assistant/chunk` 会话事件，与帧源互斥（先到者生效，绝不重复累计文本），并在 `done` 里给出 `streamSource`。
- **新增槽位阶梯**：浮层 / 设置页 / 会话采集各自在多个等价 `list` 槽位间回退（先到者胜，更好的槽位后到会顶掉兜底），
  诊断里记录真实落点；`single` 槽位一律不碰（避免替换宿主 UI）。
- **区域锚点缺失时不再静默失效**：检测不到 `data-slot` 时停用区域过滤并在自检里说明（原先 `captureZones:chat` 会永远不触发）。
- **provider 能力门控**：只发送 provider 声明支持的启动字段（`capabilities.persona/toolFilter`），
  `persona` 不支持时内联进提示词，`toolFilter` 不支持时在卡片上明说"本次继承了会话工具"。
- **路由注册降级**：`prefix` 路由被拒时退化为逐方法精确路由。
- 自测从 236 项扩到 **276 项**（verify 53 / contract 105 / smoke 118），新增用例覆盖上面每一条降级路径。

## 1.0.0

首个版本（发布名 `dsh-sidecard-ask`：npm 上的 `dsh-selection-ask` 已被他人占用）。

- **划词追问**：在聊天区 / 任务区选中文本，选区末端就地浮出「追问选中内容」按钮，点击弹出提问框。
- **两种作答承载**：主对话（引用块进入当前会话，答案原生流式）与独立侧边卡片（子代理在自己的会话里作答，零父上下文），可在提问框临时切换并配置默认值。
- **侧边承载面适配**：DSH 原生右侧栏 → `dsh-better-sidebar` → 内置浮层卡片，三层能力探测自动降级；未安装侧边卡片插件时功能完整。
  适配器"接受打开但没渲染"时由**渲染证明**在 600ms 后把卡片移到内置浮层，不会留下空 tab。
- **流式渲染**：宿主半把 `agent/assistant-stream` 帧桥接到 SSE；卡片支持关闭、复制、继续追问、停止作答、重试。
- **边界处理**：空选/过短、编辑框内选择、跨区选择、超长截断（两端算法一致）、接口失败逐层降级、重复触发抑制、并发上限、请求超时、卸载清理。
- **配置三层**：内置默认 ← bundle 补丁 ← 用户层（`<DSH_HOME>/sidecard-ask/config.json`，原子写入），设置页可视化编辑 + 运行自检。
- **零运行时依赖**：宿主半只用 `node:` 内建；客户端半只 `require('react')`。
- 附带三套可运行自测（236 项）：`test/verify.mjs`、`test/contract-test.mjs`、`test/smoke-test.mjs`。

### 真实宿主联调中发现并修掉的问题（DSH 0.1.7-rc.2）

1. **`tools.restrict()` 会拒绝未知工具名**：硬编码的只读工具白名单里有若干本组合不存在的名字，导致子代理启动即失败。
   现在白名单在调用时与 `tools.schemas()` 求交，交集为空则完全不传 `toolFilter`。
2. **`req.on('close')` 不是"浏览器断开"**：Node 的 `IncomingMessage` 在请求体读完时就触发 `close`，用它作断线信号会在请求体结束的瞬间取消作答。
   改为只监听 `res.on('close')`，并要求 `res.writableEnded !== true`。
3. **父会话可能已被归档**：宿主的归档门会拒绝整条子代理血统的每一步（空 turn → 子代理接缝记为 `refusal`），
   而 `agents.roots()[0]` 可能正好落在归档会话上。现在按"提问会话 → 首个未归档活动代理"选择父代理，
   候选全部归档时直接返回 `parent-archived`；其它 `refusal` 也被翻译成可读的 `blocked-step`。
4. **终止事件必须最后**：末尾多余的 `status{settled}` 会让"最后一个事件是终局"的读法失效，已移除。
5. **`/config` 之后的 `provenance.persisted` 是启动时的快照**：保存后仍显示未持久化，改为按当前用户层实时计算。
