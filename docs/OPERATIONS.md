# 运维与验收边界（3.0.3）

本文记录**降级/回滚**、**凭据落盘边界**与**端到端验收**三件运维必须知道的事。
它们都不是代码 bug，但每一条都能让一次正常操作留下永久后果。

---

## 1. 回滚到 ≤ 2.3.2 的两个数据面副作用

### 1.1 私网 SMTP 中继会被**永久删除**

2.3.2 在**加载期**就把不合格的中继值从层里剔掉
（`sanitizeLayer` 里直接 `delete`），2.3.3 起改成“加载期保留、发送期拒绝”。
所以把版本退到 ≤ 2.3.2 后，只要用户**保存一次任意设置**，下一次写入就会把
`feedbackSmtpHost` 里那个私网地址彻底删掉——不是禁用，是从文件里消失。

**回滚前必做**：导出当前配置。

```bash
# Linux / macOS
cat "$DSH_HOME/sidecard-ask/config.${DSH_PROFILE:-default}.json"
# Windows PowerShell
Get-Content "$env:USERPROFILE\.dsh\sidecard-ask\config.<profile>.json"
```

### 1.2 `schemaVersion` 会变成“未知配置项”

2.3.1 及更早没有这个常量。回滚后第一次保存会走 `backupIfDroppingKeys`：
出现一条“保存会丢弃未知配置项（schemaVersion），已备份到 backup”的告警，
并留一份 `.bak-*` 副本。**配置数据不丢**，只是多一条告警 + 一个备份文件。

### 1.3 `/diag` 行为随版本变化

| 目标版本 | `GET /sidecard-ask/api/diag` |
|---|---|
| 2.3.3 | 200；字段 `at,authGate,config,fenceDelegation,readonly,route,version` |
| 2.3.5 | 200；按**socket 对端地址**判定：LAN peer 即使伪造 `Host: 127.0.0.1:<端口>` 也 403；本机访问自己的 LAN 绑定地址仍 200 |
| 2.3.4 | 200；新增 `routesRegistered`，但回环判定只看 **`Host` 头**——只对诚实客户端成立，LAN 机器加一行伪造 Host 即可读到（安全评审已复现；宿主 HTTP 层本身不校验 Host） |
| 2.3.2 | **恒定裸 400**（空 body、无 content-type）——这是那一版的发布事故 |
| ≤ 2.3.1 | 404（端点不存在） |

回滚到 2.3.2 之前，确认没有监控/脚本依赖 `/diag` 的 200。

### 1.4 三种部署形态下 `/diag` 的真实行为（2.3.5）

| 形态 | `/ping` | `/diag` |
|---|---|---|
| 本机直连（默认回环绑定） | 200 | 200 |
| 宿主绑 LAN 地址，**本机**访问（含桌面外壳的转发） | 200 | 200 —— 桌面主进程在同机发起转发，peer 是回环 |
| 宿主绑 LAN 地址，**同网段另一台机器**访问 | 200（围栏按 `bindAuthority` 信任） | **403** |

两个排障陷阱：

- 反代或 `trustedHosts` 部署下，`/diag` 的 403 通常由**信任围栏**先给出（`reason: "untrusted-host"`），不是回环拒绝。看到它不要去改 `trustedHosts`——改完仍会被回环判定拦下。**健康检查请用 `/ping`**，它免会话且不做回环限制。
- 2.3.4 按 `Host` 判定的写法下，"LAN peer 伪造回环 Host"是可绕过的；2.3.5 改成判 socket 对端地址后不再成立。如果你还在 2.3.4 及更早，把 `/diag` 当成"只对本机可信客户端开放"来理解，不要当成访问控制。

---

## 2. 凭据落盘的边界（SMTP 密码）

配置文件里保存着 SMTP 密码**明文**。代码做了两件事：

- `mkdirSync(dir, { mode: 0o700 })` 与 `writeFileSync(temp, { mode: 0o600 })`；
- 备份文件同样 `chmod 0o600`。

**在 Windows 上这两个 mode 位是空操作**。实际保护等于
`%USERPROFILE%\.dsh` 目录继承下来的 ACL。由此有两条实际风险：

1. 该目录若落在 OneDrive / 漫游配置里，凭据会离开本机；
2. `.bak-*` 备份同样含密码，清理时不要只删主文件。

**更安全的做法**：不要往配置文件里写密码，改用
`DSH_SIDECARD_SMTP_URL`（含账号密码的 URL 形式）由进程环境提供，
配置文件里只留主机/端口/发件人。

检查有效权限：

```powershell
icacls "$env:USERPROFILE\.dsh\sidecard-ask\config.json"
```

```bash
ls -l "$DSH_HOME/sidecard-ask/"            # 期望 -rw-------
```

### 2.3 写操作全部 403 `no-host-auth` 时怎么办（3.0.3 起）

`authGate: fence-only` 表示宿主**没有**暴露 `connection` 服务。这个形态下 `Origin`/`Host` 围栏
**不是鉴权**（两个头都由调用方写），所以 3.0.3 起 `/config`、`/ask`、`/cancel`、`/reset`、
`/diagnose`、`/feedback` 一律 403，设置页变成只读。2.2.x–3.0.2 在这种形态下是**放行**的——
也就是说你从旧版升上来，行为会从"能存"变成"存不了"。

诊断：`curl -s http://127.0.0.1:<port>/sidecard-ask/api/diag`，看 `authGate`（`fence-only`）、
`authField`（`kept`/`threw`/`unsupported`，**观测量**，别读成"宿主会执行它"）与
`fenceDelegation`（`credential-gated`/`route-policy`/`disabled`）。

两条出路，按可行性排：

1. **直接改配置文件**（本机进程内唯一的写路径）。位置是 `$DSH_HOME/sidecard-ask/config.<profile>.json`，
   `$DSH_HOME` 缺省为 `%USERPROFILE%\.dsh`（Windows）或 `~/.dsh`（POSIX）。改完**重启宿主**，
   插件没有文件监听。
2. **让宿主补上 `connection` 服务**。自定义 profile 若删掉了 `dsh-client-connection` 那一行就会落到
   这个形态；把它加回去即可恢复设置页。

只读的 `GET /state`、`/ping`、`/diag` 在这个形态下仍然可用，这也是为什么诊断本身还能做。

---

## 3. `engines.dsh` 的读法

```
>=0.2.1-rc.5 <0.3.0-0 || >=0.2.2-0 <0.3.0-0 || >=0.2.3-0 <0.3.0-0
```

两个备选是因为 semver 的预发布规则：

- 宿主自己用 `{ includePrerelease: true }` 判定，第一段就够；
- **标准 semver 消费方**（pnpm 的 engines 检查、市场校验、CI）默认不匹配
  预发布版本，除非 range 里有一个同 `major.minor.patch` 的预发布下界——
  这正是第二段 `>=0.2.2-0` 的作用。

实测（semver 7.8.6，两种 flag）：

| 版本 | 默认 | includePrerelease |
|---|---|---|
| 0.2.1-rc.5 | ✅ | ✅ |
| 0.2.2-rc.3 / rc.5 | ✅ | ✅ |
| 0.2.2 | ✅ | ✅ |
| 0.2.3-alpha.2 / alpha.3 | ✅（需第三段） | ✅ |
| 0.3.0-0 / 0.3.0-rc.1 | ❌ | ❌ |

3.0.3 补了第三段 `>=0.2.3-0`。在此之前，`0.2.3-alpha.*` 只在**宿主自己的**
判定下合格（宿主传 `includePrerelease: true`），而 pnpm 的 engines 检查、
市场校验这类**标准 semver 消费方**会判它们不兼容——恰好把 3.0.1 / 3.0.2
专门修过的那两代宿主挡在门外。

---

## 4.0 3.0.x 的承载面与回滚矩阵

3.0.0 起**没有内置浮层**。追问的落点只有两个：`dsh-better-sidebar` 的 tab、
或 DSH 原生右栏的 tab；两者都不可用时**改发主对话**并不再建卡。

| 回滚目标 | 宿主 0.2.2-rc.5 | 宿主 0.2.3-alpha.2 / alpha.3 |
|---|---|---|
| 3.0.2 → 3.0.1 | 可用 | **不可用**：3.0.1 仍带 `dsh.client.immediately: true`，与 alpha.3 的可选脚本隔离互斥，宿主直接抛错并中止客户端组合 |
| 3.0.2 → 3.0.0 | 可用 | **不可用**：3.0.0 无路由 `auth` 声明，0.2.3 的路由默认 `required`，`/ping`、`/diag` 一律 401——插件加载了但服务不可观测 |
| 3.0.2 → 2.3.x | 见 §1 | 见 §1（且 2.3.x 无右栏承载，卡片落点不同） |

回滚前先导出配置（§1.1）。3.0.x 序列内部回滚不需要迁移，配置键完全兼容。

---

## 4. 端到端验收（当前无自动化，必须人工）

CI 跑的是替身 harness，**不是**真宿主、真 Electron、真 WebView。以下四项必须人工过：

| # | 环境 | 步骤 | 期望 |
|---|---|---|---|
| E1 | 桌面（Electron 外壳） | 选中聊天文本 → 提问 | **有右栏**：卡片出现在右栏 tab 并流式作答；**两栏都不可用**：改发主对话并 toast 提示，`store.cards` 里不留 `surface === null && open === true` 的条目 |
| E2 | 桌面 | 设置页改 `maxChars` → 保存 → 重开设置页 | 值仍在（证明围栏委派写通） |
| E3 | 桌面 / 手机网页版 | 历史面板删一行 → **取消** | 记录必须还在 |
| E4 | 任意 WebView（`window.confirm` 不存在） | 点“清空全部” | 弹自家确认层，**不清空**；确认后才清 |
| E5 | 任意（3.0.3 新增） | `node tools/compat-probe.mjs 0.2.2-rc.5 --require` | exit 0；`routeAuth` / `toolRegistry` 以 ADVISORY 形式列出缺失而非阻塞 |
| E6 | 任意（3.0.3 新增） | 旧标签页（旧 `client.js`）配新宿主 | 保存被拒时能看到"该配置项已在 3.0.0 移除"的原因，而不是静默失败 |

补充已知边界：

- **历史记录是 per-origin 的**：`dsh-app://` 与 `http://127.0.0.1:<端口>` 是两份
  独立存储，桌面删一条，网页端仍在。这是既定设计（设置页文案已写明），
  不是“删除没生效”。
- **`dsh-app://` 直连端口不受支持**：桌面页必须走文档相对路径
  （`dsh-app://app/sidecard-ask/api/...`），由主进程的 `forwardWebRequest`
  去掉 Origin 并注入 cookie。带 `Origin: dsh-app://app` 直连 HTTP 端口的请求
  在 2.3.4 起被插件直接 403（`desktop-origin`）——宿主的信任检查本来也只认
  http/https，放行只会制造“桌面直连可用”的错觉。
