/**
 * compat-probe.mjs — build the DSH version-compatibility matrix from the
 * PUBLISHED artifacts, not from notes.
 *
 * For every target DSH version the probe downloads the small set of shipped
 * packages that actually carry each API the plugin depends on (`npm pack` into
 * a cache dir), reads the tarball in memory (gzip + a minimal tar reader, no
 * extraction), and records whether each marker string is present.
 *
 * Usage:
 *   node tools/compat-probe.mjs                 # probe every version below
 *   node tools/compat-probe.mjs 0.1.7-rc.2      # probe selected versions
 *   node tools/compat-probe.mjs --json out.json # also write raw results
 *
 * The result is the evidence table in README §7. A marker that is missing in a
 * version is a real adaptation requirement, not a footnote: it is what the
 * plugin's capability probes must degrade on.
 */

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const CACHE = join(HERE, '.cache', 'tarballs')

/** Versions probed, oldest → newest (`@deepseek-ai/dsh` release line). */
const VERSIONS = [
  '0.1.2-rc.1',
  '0.1.3-alpha.2',
  '0.1.5-alpha.1',
  '0.1.5-alpha.2',
  '0.1.5-rc.1',
  '0.1.5-rc.2',
  '0.1.5-rc.3',
  '0.1.6-alpha.1',
  '0.1.6-alpha.2',
  '0.1.7-alpha.1',
  '0.1.7-alpha.2',
  '0.1.7-rc.1',
  '0.1.7-rc.2',
  // 2.1.15: the two hosts the plugin actually runs on today (2026-11-12).
  // `0.2.2-rc.1` is what the desktop shell 0.2.2-rc.1 bundles AND what npm
  // currently serves as `latest`; `0.2.1-rc.5` is the build the 2.1.12 audit was
  // written against, so probing both turns "did any API marker move?" into a
  // diff instead of an opinion.
  '0.2.1-rc.5',
  '0.2.2-rc.1',
  // 3.0.3 (architecture review A2): the matrix stopped at 0.2.2-rc.1, so it could
  // not see the two API changes 3.0.1 and 3.0.2 were written FOR — a gate that
  // cannot observe the generation it was fixed for blesses the next identical
  // regression. These three are the hosts the plugin actually runs on today.
  '0.2.2-rc.5',
  '0.2.3-alpha.2',
  '0.2.3-alpha.3',
  // 3.0.5: the desktop app this runs on upgraded to 0.3.0-rc.1 on 2026-12-12 and
  // the matrix could not see it — `engines.dsh` ended at `<0.3.0-0`, the host
  // skipped the bundle, and the probe kept printing a green table. The newest
  // generation now has a row, and it GATES: the 3.0.5 fix was verified against a
  // real `dsh web` 0.3.0-rc.1 (routes, slots, `/ask` subagent), so a failure here
  // is a regression, not an unproven host.
  '0.3.0-rc.1',
  // 3.0.9: 0.3.0-rc.5 was already inside the engine range but never probed,
  // and desktop 0.4.0-rc.1 again shipped a generation the matrix could not see.
  // Both were verified end-to-end on a real `dsh web` and now gate the build.
  '0.3.0-rc.5',
  '0.4.0-rc.1',
  // 3.1.0: npm latest moved to 0.4.0-rc.2. Keep the current release in the
  // gated matrix so an API drift in the latest host cannot hide behind the
  // older rc.1 evidence.
  '0.4.0-rc.2',
]

/**
 * Versions that appear in the matrix but do not gate the build (3.0.3).
 *
 * The plugin has no verified end-to-end run on the 0.2.3 alpha line — no real
 * `dsh-host-webserver` 0.2.3 package exists in any checkout here, and the
 * desktop shell on this machine bundles 0.2.2-rc.5. Reporting their capability
 * rows is useful (it is how the `tools.schemas()` removal was found); failing a
 * release gate on an unverified generation is not.
 */
const ADVISORY_VERSIONS = new Set(['0.2.3-alpha.2', '0.2.3-alpha.3'])

/**
 * One probe: a package plus the markers the plugin needs from it.
 * `markers` maps a plugin capability to the string that must appear in the
 * package's shipped JavaScript.
 */
const PROBES = [
  {
    package: '@deepseek-ai/dsh-client-modules',
    because: '浏览器半的模块协议（window.__ModuleLoader__.load + dsh.client 清单）',
    markers: {
      moduleLoader: '__ModuleLoader__',
      clientManifest: 'immediately',
      externalList: 'external',
    },
  },
  {
    package: '@deepseek-ai/dsh-client-ui-layout',
    because: '外壳帧：root / shell.overlay（浮层与触发按钮的挂载点）',
    markers: {
      slot_shell_overlay: 'shell.overlay',
      slot_root: '"root"',
      slot_rightbar: 'rightbar',
    },
  },
  {
    package: '@deepseek-ai/dsh-client-ui-conversation',
    because: '会话列：conversation.input.right（会话 id 采集）与输入框标记',
    markers: {
      slot_input_right: 'conversation.input.right',
      slot_composer_dock: 'conversation.composer.dock',
      slot_input_left: 'conversation.input.left',
      dataPhase: 'data-phase',
    },
  },
  {
    package: '@deepseek-ai/dsh-client-ui-renderer',
    because: '槽位渲染器：每个出口的 data-slot 锚点（区域归类依赖它）',
    markers: {
      dataSlotAnchor: 'data-slot',
      slotInject: 'inject',
    },
  },
  {
    package: '@deepseek-ai/dsh-client-ui-settings-general',
    because: '设置页挂载点 settings.section（配置界面）',
    markers: {
      slot_settings_section: 'settings.section',
    },
  },
  {
    package: '@deepseek-ai/dsh-client-ui-sidebar-right',
    because: '原生右侧栏（侧边卡片承载面之一）；0.1.5 起才有此包',
    markers: {
      slot_pane_tab: 'sidebar.right.pane.tab',
      service_sidebarRightTabs: 'sidebarRightTabs',
      mountedObservation: 'mounted',
    },
  },
  {
    package: '@deepseek-ai/dsh-api-session-controller',
    because: '客户端 ctx.sessions（主对话发送）与归档会话门',
    markers: {
      clientSessions: '"sessions"',
      sessionsUsing: 'using(target, options, operation)',
      sessionsRetain: 'retain(target, options)',
      sessionsScope: 'scope(',
      archivedSessionIds: 'archivedSessionIds',
      preStepGate: 'agent/pre-step',
    },
  },
  {
    package: '@deepseek-ai/dsh-agent-loop',
    because: '进程内流式帧 agent/assistant-stream（逐字渲染）',
    markers: {
      assistantStream: 'agent/assistant-stream',
      preStepWaterfall: 'agent/pre-step',
    },
  },
  {
    package: '@deepseek-ai/dsh-session',
    because: '会话事件表：0.1.2 只记持久化的 assistant/chunk，没有进程内帧',
    markers: {
      durableChunk: 'assistant/chunk',
      assistantMessage: 'assistant/message',
      assistantAttempt: 'assistant/attempt',
      sessionEvent: 'session/event',
    },
  },
  {
    package: '@deepseek-ai/dsh-subagent',
    because: '子代理服务（独立侧边卡片作答引擎）',
    markers: {
      subagentsService: 'subagents',
      startMethod: 'start(',
      // 2.3.5: the two methods that actually decide whether a side answer can be
      // started at all. `list(` was RETIRED in 0.2.2-rc.3 and the plugin probes
      // for it, so a matrix that only tracked `start(` blessed hosts it could
      // not drive — the exact 2.3.0 P0, invisible to this table.
      getProvider: 'getProvider',
      startActivation: 'startActivation',
      localAgent: 'localAgent',
      toolFilter: 'toolFilter',
      persona: 'persona',
      // 3.0.9: the only fact that makes the provider capability usable is that
      // a provider object actually advertises `toolFilter: true`. The old
      // `subagentCapabilities` marker matched the type name anywhere in the
      // package (including descriptor schema/recovery code) and reported ✅ on
      // 0.4.0-rc.1/rc.2 even though their spawn/fork providers advertise neither
      // `toolFilter` nor `persona`.
      providerToolFilter: 'toolFilter: true',
      providerPersona: 'persona: true',
      continuable: 'startContinuable',
      // 3.0.5: `CAPABILITIES` asked for this key but no PROBES entry ever wrote
      // it, so `subagentToolFilter` was false on EVERY version — a row that can
      // only say "no" is as useless as one that can only say "yes".
      subagentCapabilities: 'SubagentCapabilities',
    },
  },
  {
    package: '@deepseek-ai/dsh-host-webserver',
    because: '宿主 HTTP 路由（插件自有 JSON + SSE 接口）',
    markers: {
      registerRoute: 'register(',
      prefixKind: 'prefix',
      routeHandler: 'handler',
      // 3.0.5: same defect as `subagentCapabilities` above — `routeAuth` was
      // gated on a marker that did not exist, so it reported ❌ everywhere,
      // including on 0.3.0-rc.1 where the route gate demonstrably works
      // (`/state` 401 without a cookie, 200 with one). `authPolicy` is the
      // identifier the 0.2.3+ host uses; 0.2.2-rc.5 genuinely lacks it.
      authPolicy: 'authPolicy',
    },
  },
  {
    package: '@deepseek-ai/dsh-tools',
    because: 'tools.schemas()（只读白名单与真实工具表求交）',
    markers: {
      schemas: 'schemas(',
      restrict: 'restrict(',
    },
  },
  {
    package: '@deepseek-ai/dsh-workspace',
    because: 'workspaceRegistry.archivedSessionIds（跳过已归档父会话）',
    markers: {
      archivedSessionIds: 'archivedSessionIds',
      archiveSession: 'archiveSession',
    },
  },
]

// ── a minimal tar reader (enough for npm tarballs: ustar + pax long names) ──

/** Read a npm `.tgz` into `Map<path, Buffer>` without touching the disk. */
function readTarGz(path) {
  const raw = gunzipSync(readFileSync(path))
  const files = new Map()
  let offset = 0
  let longName
  while (offset + 512 <= raw.length) {
    const header = raw.subarray(offset, offset + 512)
    if (header.every(byte => byte === 0)) break
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '')
    const sizeText = header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim()
    const size = Number.parseInt(sizeText, 8) || 0
    const type = String.fromCharCode(header[156])
    const body = raw.subarray(offset + 512, offset + 512 + size)
    const full = longName ?? name
    longName = undefined
    if (type === 'L') longName = body.toString('utf8').replace(/\0.*$/, '')
    else if (type === '0' || type === '') files.set(full, Buffer.from(body))
    offset += 512 + Math.ceil(size / 512) * 512
  }
  return files
}

/** Per-package `npm pack` ceiling (3.0.3): a hung registry must fail loudly. */
const PACK_TIMEOUT_MS = 120_000

/**
 * Run `npm pack` for one exact version.
 *
 * `execFileSync('npm.cmd', …)` is rejected on Windows by recent Node versions
 * (a `.cmd` needs a shell), so the npm CLI script is invoked through the very
 * node binary running this probe — the layout every npm install of this
 * harness already uses.
 */
function runNpmPack(spec) {
  const npmCli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
  const args = ['pack', spec, '--pack-destination', CACHE]
  if (existsSync(npmCli)) {
    execFileSync(process.execPath, [npmCli, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      // 3.0.3: a full matrix run took >300 s, and `execFileSync` has no default
      // timeout — one hung registry call froze CI with no output at all.
      timeout: PACK_TIMEOUT_MS,
    })
    return
  }
  execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
    timeout: PACK_TIMEOUT_MS,
  })
}

/** Download one package version into the cache (idempotent). */
function ensureTarball(pkg, version) {
  if (!existsSync(CACHE)) mkdirSync(CACHE, { recursive: true })
  const slug = `${pkg.replace('@', '').replace('/', '__')}@${version}.tgz`
  const target = join(CACHE, slug)
  if (existsSync(target)) return { path: target, cached: true }
  // npm drops the scope's `@` and joins name/version with `-`.
  const npmName = `${pkg.replace('@', '').replace('/', '-')}-${version}.tgz`
  const npmPath = join(CACHE, npmName)
  if (existsSync(npmPath)) {
    writeFileSync(target, readFileSync(npmPath))
    return { path: target, cached: true }
  }
  try {
    runNpmPack(`${pkg}@${version}`)
  } catch (error) {
    const stderr = String(error.stderr ?? error.message).replace(/\s+/g, ' ').slice(0, 200)
    return { path: target, cached: false, error: stderr }
  }
  if (!existsSync(npmPath)) return { path: target, cached: false, error: `npm pack produced no ${npmName}` }
  writeFileSync(target, readFileSync(npmPath))
  return { path: target, cached: false }
}

/** Probe one package version: `{marker: boolean}` plus the files searched. */
function probePackage(pkg, version, markers) {
  const fetched = ensureTarball(pkg, version)
  if (fetched.error !== undefined || !existsSync(fetched.path)) {
    return { available: false, reason: 'package/version not published', markers: {}, bytes: 0 }
  }
  const files = readTarGz(fetched.path)
  const scripts = [...files.entries()].filter(([name]) => /\.(js|mjs|cjs|json)$/.test(name))
  const haystack = scripts.map(([, body]) => body.toString('utf8')).join('\n')
  const result = {}
  for (const [key, needle] of Object.entries(markers)) result[key] = haystack.includes(needle)
  return {
    available: true,
    markers: result,
    bytes: haystack.length,
    files: scripts.length,
  }
}

// ── main ────────────────────────────────────────────────────────────────────

const args = process.argv.slice(2)
const jsonFlag = args.indexOf('--json')
const jsonPath = jsonFlag === -1 ? undefined : args[jsonFlag + 1]
const requested = args.filter(arg => /^\d/.test(arg))
const versions = requested.length > 0 ? requested : VERSIONS

const matrix = {}
for (const version of versions) {
  matrix[version] = {}
  for (const probe of PROBES) {
    const result = probePackage(probe.package, version, probe.markers)
    matrix[version][probe.package] = result
    const label = result.available
      ? Object.entries(result.markers).map(([key, ok]) => `${ok ? '+' : '−'}${key}`).join(' ')
      : 'ABSENT'
    console.log(`${version.padEnd(15)} ${probe.package.padEnd(44)} ${label}`)
  }
  console.log('')
}

/** A capability is supported when every listed marker is present. */
const CAPABILITIES = [
  ['clientBundle', '@deepseek-ai/dsh-client-modules', ['moduleLoader']],
  ['overlaySlot', '@deepseek-ai/dsh-client-ui-layout', ['slot_shell_overlay']],
  ['composerSlot', '@deepseek-ai/dsh-client-ui-conversation', ['slot_input_right']],
  ['settingsPage', '@deepseek-ai/dsh-client-ui-settings-general', ['slot_settings_section']],
  ['zoneAnchor', '@deepseek-ai/dsh-client-ui-renderer', ['dataSlotAnchor']],
  ['nativeRightbar', '@deepseek-ai/dsh-client-ui-sidebar-right', ['slot_pane_tab', 'service_sidebarRightTabs']],
  ['submitUsing', '@deepseek-ai/dsh-api-session-controller', ['clientSessions', 'sessionsUsing']],
  ['submitRetain', '@deepseek-ai/dsh-api-session-controller', ['clientSessions', 'sessionsRetain']],
  ['archiveGate', '@deepseek-ai/dsh-api-session-controller', ['archivedSessionIds', 'preStepGate']],
  ['streamFrames', '@deepseek-ai/dsh-agent-loop', ['assistantStream']],
  ['durableChunks', '@deepseek-ai/dsh-session', ['durableChunk']],
  ['sideEngine', '@deepseek-ai/dsh-subagent', ['subagentsService', 'startMethod', 'getProvider', 'startActivation']],
  ['liveChild', '@deepseek-ai/dsh-subagent', ['localAgent']],
  // 3.0.9: `providerCaps` now asks whether the capability object/type exists;
  // whether a shipped provider actually advertises `toolFilter` is the next row.
  ['providerCaps', '@deepseek-ai/dsh-subagent', ['subagentCapabilities']],
  // 3.0.3 (reality-check P2-3): `providerCaps` used to be a STRING hit on
  // `toolFilter`/`persona` and answered ✅ on 0.2.3-alpha.3 even though they
  // survived only as cold recovery descriptor fields — neither was in
  // `SubagentCapabilities` nor in `SubagentStartRequest`.
  // 3.0.9: `subagentToolFilter` is measured against the provider capability
  // literal (`toolFilter: true`) instead of the type name, so it reports ❌ on
  // 0.3.0-rc.5 / 0.4.0-rc.1 / rc.2 where spawn/fork advertise only
  // `{agentOptions, agentPreset, depthLimit}`.
  ['subagentToolFilter', '@deepseek-ai/dsh-subagent', ['providerToolFilter']],
  ['toolRegistry', '@deepseek-ai/dsh-tools', ['schemas', 'restrict']],
  // 3.0.3: route-level admission. `authPolicy` is the identifier the 0.2.3 host
  // uses to decide a route's policy (`authPolicy = auth ?? 'required'`); a host
  // without it has no route gate at all.
  ['routeAuth', '@deepseek-ai/dsh-host-webserver', ['authPolicy']],
  ['pluginRoutes', '@deepseek-ai/dsh-host-webserver', ['registerRoute', 'prefixKind']],
]

// 3.0.5: a capability gated on a marker key that no PROBES entry ever writes can
// only ever read ❌. Two rows did exactly that (`routeAuth` on `authPolicy`,
// `subagentToolFilter` on `SubagentCapabilities`), so the table reported two
// "missing capabilities" on every host, forever — and a permanently red row is
// read as noise, which is how a real one gets ignored. Refuse to print a dead
// row instead of trusting the next edit to keep the two lists aligned.
const declaredMarkers = new Map(PROBES.map(probe => [probe.package, new Set(Object.keys(probe.markers))]))
for (const [label, pkg, keys] of CAPABILITIES) {
  for (const key of keys) {
    if (declaredMarkers.get(pkg)?.has(key) !== true) {
      throw new Error(`compat-probe: capability "${label}" reads marker "${key}", which ${pkg} does not declare in PROBES`)
    }
  }
}

console.log('\n=== capability matrix ===\n')
const header = ['capability', ...versions]
console.log(`| ${header.join(' | ')} |`)
console.log(`|${header.map(() => '---').join('|')}|`)
const caps = {}
for (const [label, pkg, keys] of CAPABILITIES) {
  const row = [label]
  caps[label] = {}
  for (const version of versions) {
    const entry = matrix[version][pkg]
    const ok = entry.available && keys.every(key => entry.markers[key] === true)
    caps[label][version] = ok
    row.push(ok ? '✅' : '❌')
  }
  console.log(`| ${row.join(' | ')} |`)
}

if (jsonPath !== undefined) {
  writeFileSync(jsonPath, JSON.stringify({ versions, matrix, capabilities: caps }, null, 2))
  console.log(`\nraw results → ${jsonPath}`)
}

/**
 * The gate (2.3.5).
 *
 * Before this the script could never fail: it printed a matrix and exited 0 no
 * matter what it found, so the CI `compat` job was green by construction and a
 * `❌` in the table meant nothing. The gate is opt-in (`--require`) because the
 * default run deliberately probes the whole 0.1.x → 0.2.x history, where old
 * builds legitimately lack `startActivation`; CI passes exactly the versions
 * `engines.dsh` admits and asks for the gate.
 *
 * Only capabilities the plugin cannot degrade without are required. `liveChild`
 * and `durableChunks` are ❌ on 0.2.2-rc.5 by design — the plugin falls back from
 * both — so requiring them would fail the job on a host that works.
 */
const REQUIRED_CAPABILITIES = ['clientBundle', 'overlaySlot', 'composerSlot', 'streamFrames', 'sideEngine', 'pluginRoutes']
/**
 * Capabilities whose absence does not block a host but does narrow the plugin
 * (3.0.3). `toolRegistry` is the read-only tool allow-list: without it a
 * `sideTools: readonly` run can only be honoured through a configured
 * `sideAgentPreset`, so a host missing it deserves a warning, not a build stop.
 */
const ADVISORY_CAPABILITIES = ['toolRegistry', 'routeAuth']
if (process.argv.includes('--require')) {
  // Advisory versions are reported but never gate: the plugin has no verified
  // end-to-end run on them (see ADVISORY_VERSIONS), and a gate that fails on an
  // unverified host teaches people to ignore the gate.
  const gated = versions.filter(version => !ADVISORY_VERSIONS.has(version))
  const missing = []
  for (const label of REQUIRED_CAPABILITIES) {
    const bad = gated.filter(version => caps[label]?.[version] !== true)
    if (bad.length > 0) missing.push(`${label} — missing on ${bad.join(', ')}`)
  }
  if (missing.length > 0) {
    console.error('\ncompat-probe: REQUIRED capability missing — this host cannot run the plugin:')
    for (const line of missing) console.error(`  ✖ ${line}`)
    process.exit(1)
  }
  const advisory = []
  for (const label of ADVISORY_CAPABILITIES) {
    const bad = versions.filter(version => caps[label]?.[version] !== true)
    if (bad.length > 0) advisory.push(`  ! ${label} — absent on ${bad.join(', ')}`)
  }
  if (advisory.length > 0) {
    console.warn('\ncompat-probe: ADVISORY capability absent — the plugin degrades, it does not break:')
    for (const line of advisory) console.warn(line)
  }
  console.log(`\ncompat-probe: ${REQUIRED_CAPABILITIES.length} required capabilities present on all ${gated.length} gated version(s)`
    + (versions.length > gated.length ? ` (+${versions.length - gated.length} advisory)` : ''))
}
