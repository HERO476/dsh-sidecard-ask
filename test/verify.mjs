/**
 * verify.mjs — static integrity of the shipped package.
 *
 * Checks the manifest, the bundle patch, both halves' public surface, the
 * locale files and the promise that the plugin declares no runtime
 * dependency. Run: `node test/verify.mjs`.
 */

import { readFileSync, existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { ROOT, PACKAGE_JSON, HOST_ENTRY, CLIENT_ENTRY, createReporter, loadClientModule, hostModuleUrl } from './harness.mjs'

// 3.0.3 (reality-check P1-2): a green suite has to say WHICH tree it describes.
// During the 3.0.2 review one command reported 1574 and then 1583 passing
// assertions against two different working trees, both "0 failed" — true and
// unattributable at once. Printing the commit and the dirty count costs nothing
// and makes the report answerable.
try {
  const git = args => execFileSync('git', args, { encoding: 'utf8', cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  const head = git(['rev-parse', '--short', 'HEAD'])
  const dirty = git(['status', '--porcelain']).split('\n').filter(Boolean).length
  console.log(`tree: ${head}${dirty === 0 ? ' (clean)' : ` (dirty — ${dirty} file(s) not committed)`}`)
} catch {
  console.log('tree: unknown (git unavailable)')
}

const report = createReporter('verify')
const manifest = JSON.parse(readFileSync(PACKAGE_JSON, 'utf8'))
const hostSource = readFileSync(HOST_ENTRY, 'utf8')
const clientSource = readFileSync(CLIENT_ENTRY, 'utf8')

console.log('manifest')
report.equal(manifest.name, 'dsh-sidecard-ask', 'package name is the plugin id')
report.ok(/^\d+\.\d+\.\d+$/.test(manifest.version), 'version is a plain semver')
report.equal(manifest.type, 'module', 'package is ESM')
report.ok(manifest.dependencies === undefined, 'no runtime dependencies declared')
report.ok(manifest.peerDependencies === undefined, 'no peer dependencies declared')
report.equal(manifest.exports['.'], './index.js', 'root export is the host half')
report.equal(manifest.exports['./client'], './client.js', 'client export is the browser half')
report.equal(manifest.dsh.bundle.patch, './cordis.patch.yml', 'bundle patch declared')
report.equal(manifest.dsh.client.platform, 'web', 'client half targets the web platform')
// 3.0.2: NOT a stage-one (`immediately`) row. 0.2.3-alpha.3 rejects that
// combination when the optional script isolation is enabled for the package
// (`client-modules: ... cannot isolate scripts of a stage-one row`), aborting
// client composition. The flag only controls prefetch timing — every row is
// still created during boot — so dropping it keeps the UI behaviour and makes
// the package isolation-compatible.
report.ok(manifest.dsh.client.immediately !== true, 'client half is not a stage-one row (script-isolation compatible)')
report.ok(Array.isArray(manifest.dsh.client.inject), 'client inject list present')
report.equal(manifest.icon, './icon.svg', 'manifest icon declared')
report.ok(typeof manifest.meta?.title === 'string' && manifest.meta.title !== '', 'display title present')
report.ok(typeof manifest.meta?.description === 'string' && manifest.meta.description !== '', 'display description present')
report.ok(
  typeof manifest.repository?.url === 'string' && typeof manifest.homepage === 'string' && typeof manifest.bugs?.url === 'string',
  'repository/homepage/bugs present (npm page metadata)',
)

console.log('\nshipped files')
for (const entry of manifest.files) {
  const literal = entry.includes('*') ? entry.slice(0, entry.indexOf('*')) : entry
  report.ok(existsSync(join(ROOT, literal)), `files[] entry exists: ${entry}`)
}
report.ok(existsSync(join(ROOT, 'index.js')) && statSync(join(ROOT, 'index.js')).size > 0, 'host half is non-empty')
report.ok(existsSync(join(ROOT, 'client.js')) && statSync(join(ROOT, 'client.js')).size > 0, 'client half is non-empty')

console.log('\nbundle patch')
const patch = readFileSync(join(ROOT, 'cordis.patch.yml'), 'utf8')
report.ok(/^\s*-\s*insert:/m.test(patch), 'patch inserts a row')
report.ok(/id:\s*sidecard-ask\b/.test(patch), 'patch row id is sidecard-ask')
report.ok(/name:\s*dsh-sidecard-ask\b/.test(patch), 'patch row name is the package name')
report.ok(/trigger:\s*selection/.test(patch), 'patch carries the documented defaults')
report.ok(/maxChars:\s*\d+/.test(patch), 'patch carries maxChars')

console.log('\nhost half')
const host = await import(hostModuleUrl('verify'))
report.equal(typeof host.apply, 'function', 'host exports apply(ctx, config)')
report.ok(Array.isArray(host.inject) && host.inject.includes('webServer'), "host injects 'webServer' (mount-order safe)")
report.equal(host.name, manifest.name, 'host name matches the package name')
report.equal(host.PLUGIN_VERSION, manifest.version, 'host PLUGIN_VERSION matches package.json')
report.equal(host.ROUTE_PREFIX, '/sidecard-ask/api', 'host route prefix is stable')
report.ok(host.Config === undefined, 'host deliberately exports no Config schema (no schema dependency)')

// `engines.dsh` must not advertise a generation whose subagent API this code
// cannot speak. 2.2.2 declared `>=0.1.2-rc.1 <0.3.0`, which covered BOTH the
// registry that still had `list()` and 0.2.2-rc.3 that removed it and flattened
// `SubagentActivationSpec` — so the install gate blessed a plugin that answered
// `no-side-engine` on its own target host. The range is now the generations the
// code actually handles.
//
// 2.3.2: the upper bound gained `-0`. The host evaluates `engines.dsh` with
// `semver.satisfies(version, range, { includePrerelease: true })`, and under
// that flag a plain `<0.3.0` ALSO admits `0.3.0-beta.1` / `0.3.0-rc.1` — which
// are exactly the untested generation the bound exists to exclude. `<0.3.0-0`
// is the semver spelling of "no 0.3.0 prerelease either", while still admitting
// every 0.2.x.
// 2.3.4 (architecture review A7): the range now also parses under PLAIN semver.
// `>=0.2.1-rc.5 <0.3.0-0` admits 0.2.2-rc.3 only with `{includePrerelease:true}`
// — which the host uses — but a standard consumer (pnpm's engines check, a
// marketplace validator, CI) reads it as "incompatible" for 0.2.2-rc.3/rc.5,
// which are exactly the builds this machine runs (dsh-desktop and dsh are both
// 0.2.2-rc.5). The second alternative carries a prerelease lower bound, which is
// what makes a prerelease version eligible under the default rules. Measured with
// semver 7.8.6 against both flags:
//   0.2.1-rc.5 / 0.2.2-rc.3 / 0.2.2-rc.5 / 0.2.2  → true  (both flags)
//   0.3.0-0 / 0.3.0-rc.1                          → false (both flags)
//
// 3.0.3 (reality-check P1-1): the range had no `0.2.3-*` alternative, so every
// consumer that evaluates `engines` with the DEFAULT semver rules — pnpm's own
// check, a market validator, a CI gate — read the plugin's declared support for
// 0.2.3-alpha.2/alpha.3 as `false`, i.e. exactly the hosts 3.0.1/3.0.2 were
// fixed FOR were declared unsupported. The host itself is fine either way (it
// passes `includePrerelease: true`), which is precisely why nothing caught it.
//
// 3.0.5: a fourth alternative covers the 0.3.0 generation. DSH 0.3.0-rc.1
// (desktop 2026-12-12) enforces the range with `{includePrerelease: true}`, so
// the three `<0.3.0-0` bounds above dropped the whole bundle with
// `incompatible-version` — the plugin did not mount, let alone run, on the host
// this machine upgraded to. `>=0.3.0-0 <0.4.0-0` is the deliberate new minor
// line; `-0` keeps the floor at the lowest possible 0.3.0 prerelease.
//   0.2.1-rc.5 / 0.2.2 / 0.2.3-alpha.2 / 0.3.0-rc.1  → true  (both flags)
//   0.4.0-rc.1 / 0.4.0                               → false at this point (before 3.0.9)
//
// 3.0.9: a fifth alternative covers the 0.4.0 generation. DSH 0.4.0-rc.1
// (desktop 2026-12-27) again skipped the whole bundle because the 0.3.0 line
// ended at `<0.4.0-0`; that bound excludes every 0.4.0 prerelease. The new
// `>=0.4.0-0 <0.5.0-0` line admits 0.4.0-rc.1 and every 0.4.x while keeping
// 0.5.0 prereleases out.
//   0.2.1-rc.5 / 0.2.2 / 0.2.3-alpha.2 / 0.3.0-rc.1 / 0.4.0-rc.1 / rc.2 → true (both flags)
//   0.5.0-0 / 0.5.0-rc.1                                         → false (both flags)
report.equal(
  manifest.engines?.dsh,
  '>=0.2.1-rc.5 <0.3.0-0 || >=0.2.2-0 <0.3.0-0 || >=0.2.3-0 <0.3.0-0 || >=0.3.0-0 <0.4.0-0 || >=0.4.0-0 <0.5.0-0',
  'engines.dsh starts at the oldest generation this code speaks',
)
report.equal(
  manifest.engines?.dsh?.endsWith('-0'),
  true,
  'engines.dsh ends on a `-0` bound, so no unlisted prerelease generation is admitted',
)
report.ok(
  manifest.engines?.dsh?.includes('>=0.2.2-0'),
  'engines.dsh names a prerelease lower bound so plain semver also admits 0.2.2-rc.*',
)
// A substring pin cannot evaluate semver, but it can stop the `0.2.3` alternative
// from being dropped again by an edit that only looks at the older two.
for (const floor of ['>=0.2.1-rc.5', '>=0.2.2-0', '>=0.2.3-0', '>=0.3.0-0', '>=0.4.0-0']) {
  report.ok(
    manifest.engines?.dsh?.includes(floor),
    `engines.dsh keeps the ${floor} floor (0.2.3-alpha.* must parse under PLAIN semver too)`,
  )
}

// 3.0.5: the range is only half the guard. `tools/compat-probe.mjs` is what turns
// "we claim 0.3.0 support" into a measured row; while it stopped at
// `0.2.3-alpha.3` the matrix stayed green and the bundle was still skipped by the
// host this machine runs. Pin every generation `engines.dsh` claims into the
// matrix here, so the two cannot drift apart silently again.
const probeSource = readFileSync(join(ROOT, 'tools', 'compat-probe.mjs'), 'utf8')
const probeMatrix = probeSource.slice(
  probeSource.indexOf('const VERSIONS'),
  probeSource.indexOf('const ADVISORY_VERSIONS'),
)
for (const generation of ['0.2.1-rc.5', '0.2.2-rc.5', '0.2.3-alpha.3', '0.3.0-rc.1', '0.3.0-rc.5', '0.4.0-rc.1', '0.4.0-rc.2']) {
  report.ok(
    probeMatrix.includes(`'${generation}'`),
    `compat matrix probes ${generation} (engines.dsh admits that generation)`,
  )
}

// 2.3.3 — a throwing route handler must never reach the wire as the host's bare
// 400. `dsh-host-webserver` answers `400` with an EMPTY body when a handler
// rejects (`handle(req, res).catch(...) { res.writeHead(400); res.end() }`), so
// `/diag` shipped broken with no code, no message and nothing to search for.
// Every registration therefore binds the guarded wrapper, and a future edit that
// binds the raw handler fails here instead of in the field.
report.ok(hostSource.includes('const guardedHandler = async'), 'the route handler is wrapped for uncaught throws')
report.equal(
  hostSource.split('handler: guardedHandler').length - 1,
  2,
  'both registration shapes (prefix and per-method) bind the guarded handler',
)
report.equal(
  hostSource.includes('handler: routeHandler'),
  false,
  'no registration binds the unguarded handler',
)
report.ok(
  hostSource.includes("writeError(res, 500, 'internal'"),
  'the wrapper answers 500 with a JSON body instead of letting the host answer 400',
)

// Structural guards for the two contract breaks that caused it. These read the
// shipped source, so a future refactor that reinstates the retired shape fails
// here rather than in the field.
report.ok(hostSource.includes('function activationSpecShape(service)'), 'the activation spec shape is chosen at runtime')
report.ok(
  hostSource.includes("typeof service?.list === 'function' ? 'nested' : 'flat'"),
  '`list()` presence is the generation marker for the spec shape',
)
report.ok(
  hostSource.includes('service.getProvider(name)'),
  'provider enumeration falls back to getProvider when list() is gone',
)
report.ok(
  !hostSource.includes('persona: fields.persona') && !hostSource.includes('toolFilter: fields.toolFilter'),
  'no persona/toolFilter start field is sent (no published capability advertises them)',
)
const hostImports = [...hostSource.matchAll(/from\s+'([^']+)'/g)].map(match => match[1])
report.ok(
  hostImports.every(specifier => specifier.startsWith('node:')),
  'host imports only node: builtins',
  `imports: ${hostImports.join(', ')}`,
)

// `profileSource()` is what stops "per-profile config" from being an unqualified
// claim: the web host publishes no `profileContext`, so it reports `shared` and
// the settings page can say so instead of pretending the isolation is universal.
{
  const savedProfile = process.env.DSH_PROFILE
  delete process.env.DSH_PROFILE
  report.equal(host.profileSource('desktop'), 'profile-context', 'a captured profile name reports profile-context')
  report.equal(host.profileSource(''), 'shared', 'no service and no env reports the shared file')
  process.env.DSH_PROFILE = 'web'
  report.equal(host.profileSource(''), 'env', 'a CLI child reports the env source')
  if (savedProfile === undefined) delete process.env.DSH_PROFILE
  else process.env.DSH_PROFILE = savedProfile
}

console.log('\nbundle patch ↔ DEFAULT_CONFIG parity')
// The bundle patch is a *defaults* layer: it is merged over the code defaults,
// so any key it names OVERRIDES `DEFAULT_CONFIG`. 2.1.10 shipped
// `sideTools: readonly` here while index.js already said `inherit`, and 1981
// green assertions never noticed — the regex checks above only ask whether a
// line exists, never what it says. Pin every shipped default to the code
// default; a deliberate divergence must be listed in PATCH_DEFAULT_EXCEPTIONS
// with a reason, and the exception list itself is checked for staleness.
const PATCH_DEFAULT_EXCEPTIONS = {}
const patchDefaults = (() => {
  const lines = patch.split('\n')
  const start = lines.findIndex(line => /^\s*config:\s*$/.test(line))
  if (start === -1) return {}
  const configIndent = lines[start].match(/^\s*/)[0].length
  const parsed = {}
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === '') continue
    const indent = line.match(/^\s*/)[0].length
    if (indent <= configIndent) break // dedented: the config block ended
    const trimmed = line.trim()
    if (trimmed.startsWith('#')) continue
    const match = trimmed.match(/^([A-Za-z][A-Za-z0-9]*):\s*(.*)$/)
    if (match === null) continue
    const raw = match[2].trim()
    let value = raw
    if (raw === 'true') value = true
    else if (raw === 'false') value = false
    else if (/^-?\d+(\.\d+)?$/.test(raw)) value = Number(raw)
    else value = raw.replace(/^['"]|['"]$/g, '')
    parsed[match[1]] = value
  }
  return parsed
})()
const patchKeys = Object.keys(patchDefaults)
report.ok(patchKeys.length >= 8, 'patch defaults parse out of the YAML config block', `parsed: ${patchKeys.join(', ')}`)
const unknownPatchKeys = patchKeys.filter(key => !Object.prototype.hasOwnProperty.call(host.DEFAULT_CONFIG, key))
report.equal(unknownPatchKeys, [], 'every key in the bundle patch is a real DEFAULT_CONFIG key')
const staleExceptions = Object.keys(PATCH_DEFAULT_EXCEPTIONS).filter(
  key => !Object.prototype.hasOwnProperty.call(patchDefaults, key),
)
report.equal(staleExceptions, [], 'no PATCH_DEFAULT_EXCEPTIONS entry is stale (the key left the patch)')
const divergentDefaults = patchKeys
  .filter(key => Object.prototype.hasOwnProperty.call(host.DEFAULT_CONFIG, key))
  .filter(key => !Object.prototype.hasOwnProperty.call(PATCH_DEFAULT_EXCEPTIONS, key))
  .filter(key => JSON.stringify(patchDefaults[key]) !== JSON.stringify(host.DEFAULT_CONFIG[key]))
  .map(key => `${key}: patch=${JSON.stringify(patchDefaults[key])} code=${JSON.stringify(host.DEFAULT_CONFIG[key])}`)
report.equal(divergentDefaults, [], 'the bundle patch never silently overrides a code default')

console.log('\nclient half')
const loaded = loadClientModule()
report.equal(loaded.registration.id, 'dsh-sidecard-ask', 'client registers the package id')
report.ok(Array.isArray(loaded.module.inject) && loaded.module.inject.includes('slots'), "client injects 'slots'")
report.equal(typeof loaded.module.apply, 'function', 'client exports apply(ctx)')
report.equal(loaded.module.api.version, manifest.version, 'client api.version matches package.json')
const clientRequires = [...new Set([...clientSource.matchAll(/require\(['"]([^'"]+)['"]\)/g)].map(match => match[1]))]
// 2.3.2: `react-dom` joins the list — optionally, and only for `createPortal`.
// The overlay layer is a set of `position: fixed` boxes; in `shell.overlay` its
// container is the full viewport, but every fallback slot sits inside the
// composer's `position: absolute` box, where a fixed child is clipped or laid
// out against the wrong containing block. The require is wrapped in try/catch,
// so a host that seeds only `react` keeps the pre-2.3.2 in-slot behaviour
// instead of failing to load.
report.equal(clientRequires, ['react', 'react-dom'], 'client requires react, plus react-dom for the optional portal')
report.ok(!clientSource.includes('dsh-client-ui-primitives'), 'client does not import harness client packages')
report.ok(/window\.__ModuleLoader__\.load\(/.test(clientSource), 'client uses the documented module-loader format')
// 2.3.4 (architecture review A9): the invariant used to read "never touches
// document.body", which the 2.3.2 portal path silently broke — the regex only
// looked for direct `append/insert/prepend` calls, so a layer mounted through
// `createPortal` passed while violating the intent. State the real invariant:
// there is exactly ONE body-level mount, it is a portal, its container is
// `document.body`, it is gated on the slot shape, and the mounted layer carries
// `data-dsa-root` (the marker every click-through / self-hit test keys on).
report.ok(!/document\.body\.(append|insert|prepend)/.test(clientSource), 'client never appends DOM into document.body by hand')
const portalCalls = [...clientSource.matchAll(/createPortal\(([^)]*)\)/g)].map(match => match[1])
report.equal(portalCalls.length, 1, 'the layer reaches document.body through exactly one createPortal call')
report.ok(portalCalls[0]?.includes('document.body') === true, 'that one portal targets document.body', `call: ${portalCalls[0] ?? 'none'}`)
report.ok(
  clientSource.includes('portalToBody === true && createPortal !== null'),
  'the portal is gated on the slot shape (composer slots), not taken unconditionally',
)
report.ok(!/createRoot\(/.test(clientSource), 'client never mounts a second React application')
report.ok(
  !/dangerouslySetInnerHTML\s*:/.test(clientSource) && !/\.innerHTML\s*=/.test(clientSource),
  'client never injects HTML',
)

console.log('\nlocale dictionaries')
for (const file of ['zh.json', 'en.json']) {
  const path = join(ROOT, 'locale', file)
  const parsed = JSON.parse(readFileSync(path, 'utf8'))
  report.ok(Object.keys(parsed).length >= 8, `${file} parses and carries keys`)
}
const dictionary = loaded.module.api.pure.dict
// The shipped locale files are a curated SUBSET of the embedded dictionary.
// They may be incomplete, but they must never contradict it: a stale string in
// a published file is what a consumer integrating `./locale/*.json` would show.
for (const [file, lang] of [['zh.json', 'zh'], ['en.json', 'en']]) {
  const parsed = JSON.parse(readFileSync(join(ROOT, 'locale', file), 'utf8'))
  const mismatched = Object.entries(parsed)
    .filter(([key, value]) => dictionary[lang][key] !== value)
    .map(([key]) => key)
  report.ok(mismatched.length === 0, `${file} agrees with the embedded ${lang} dictionary`, `mismatched: ${mismatched.join(', ')}`)
}
// 1.8.0's new UI strings must be reachable through the published locale files
// too, not only through the inlined dictionary.
const P2_LOCALE_KEYS = [
  'setAnswerStyle', 'setCustomPersona', 'setFollowUps', 'locate', 'locateNotFound',
  'exportMd', 'exportAllMd', 'insertToComposer', 'insertDone', 'versionsLabel', 'suggestionsLabel',
]
for (const file of ['zh.json', 'en.json']) {
  const parsed = JSON.parse(readFileSync(join(ROOT, 'locale', file), 'utf8'))
  const missing = P2_LOCALE_KEYS.filter(key => typeof parsed[key] !== 'string' || parsed[key] === '')
  report.ok(missing.length === 0, `${file} carries the 1.8.0 UI strings`, `missing: ${missing.join(', ')}`)
}
const usedKeys = new Set([...clientSource.matchAll(/\bt\('([A-Za-z][A-Za-z0-9]*)'/g)].map(match => match[1]))
const missingZh = [...usedKeys].filter(key => dictionary.zh[key] === undefined)
const missingEn = [...usedKeys].filter(key => dictionary.en[key] === undefined)
report.ok(missingZh.length === 0, 'every t() key exists in the zh dictionary', `missing: ${missingZh.join(', ')}`)
report.ok(missingEn.length === 0, 'every t() key exists in the en dictionary', `missing: ${missingEn.join(', ')}`)

console.log('\nunknown-API placeholders')
const readme = readFileSync(join(ROOT, 'README.md'), 'utf8')
report.ok(readme.includes('未知 DSH API'), 'README documents the unknown-API section')
report.ok(readme.includes('替换方式'), 'README documents how to replace a placeholder')

// NODE-HOST-CONTRACT.md pins named symbols to exact source lines — the one
// thing a non-Node host implementer cannot guess. Code moves, and those
// anchors rot silently: 2.1.9 shifted 23 of them without a single test going
// red. Guard the citations the doc itself declares as `symbol`（`file.js:NNN`）;
// anchor-first citations are out of scope here because their symbol is not
// mechanically extractable.
// 2.3.4 (reality check F2): the blind spot that shipped 2.3.2's broken `/diag`.
// `API_METHODS` lists the routes the host serves; nothing guaranteed that a NEW
// method had even one assertion, so an endpoint could answer 400 on every call
// while the whole suite stayed green — `git show v2.3.2:test/smoke-test.mjs`
// contains ZERO occurrences of '/diag'. One text check per method closes the
// class: a method added to the table without a smoke assertion fails here.
console.log('\napi method coverage')
const methodListMatch = hostSource.match(/const API_METHODS = \[([^\]]*)\]/)
const apiMethods = methodListMatch === null
  ? []
  : [...methodListMatch[1].matchAll(/'([^']+)'/g)].map(match => match[1])
const smokeSource = readFileSync(join(ROOT, 'test', 'smoke-test.mjs'), 'utf8')
report.ok(apiMethods.length >= 9, 'the API method table is present', `found ${apiMethods.length}`)
const uncoveredMethods = apiMethods.filter(method => !smokeSource.includes(`'/${method}'`))
report.ok(
  uncoveredMethods.length === 0,
  'every API method has at least one smoke assertion',
  `uncovered: ${uncoveredMethods.join(', ')}`,
)

console.log('\ncontract doc anchors')
const contractDoc = readFileSync(join(ROOT, 'NODE-HOST-CONTRACT.md'), 'utf8')
const docSources = { 'index.js': hostSource.split('\n'), 'client.js': clientSource.split('\n') }
// Two citation shapes the doc actually uses: `symbol(args)`（`file.js:NNN`） and
// `file.js:NNN` `symbol`. Prose-only citations have no extractable symbol and
// are out of scope.
const DOC_ANCHOR_FORMS = [
  { pattern: /`([A-Za-z_$][\w$.]*)(?:\([^`()]*\))?`[，,、]?\s*[（(]?`(index|client)\.js:(\d+)/g, pick: m => ({ symbol: m[1], file: `${m[2]}.js`, line: Number(m[3]) }) },
  { pattern: /`(index|client)\.js:(\d+)`\s+`([A-Za-z_$][\w$.]*)/g, pick: m => ({ symbol: m[3], file: `${m[1]}.js`, line: Number(m[2]) }) },
]
const anchored = DOC_ANCHOR_FORMS.flatMap(form => [...contractDoc.matchAll(form.pattern)].map(form.pick))
report.ok(anchored.length >= 12, 'contract doc pins named symbols to source lines', `found ${anchored.length}`)
const vanished = anchored.filter(anchor => docSources[anchor.file][anchor.line - 1] === undefined)
report.ok(
  vanished.length === 0,
  'every pinned line still exists in the shipped source',
  `gone: ${vanished.map(a => `${a.symbol} ${a.file}:${a.line}`).join(', ')}`,
)
const drifted = anchored.filter(anchor => {
  // a declaration may sit under a JSDoc header or a multi-line signature
  const window = docSources[anchor.file].slice(Math.max(0, anchor.line - 3), anchor.line + 2).join('\n')
  return !window.includes(anchor.symbol)
})
report.ok(
  drifted.length === 0,
  'every pinned line still names its symbol',
  `drifted: ${drifted.map(a => `${a.symbol} @ ${a.file}:${a.line}`).join(', ')}`,
)

// 2.1.13: the two forms above need an adjacent symbol, so a PROSE citation
// ("`writeJson` sets three headers（`index.js:1526`）" is covered, but a bare
// "见 `index.js:2928`" is not) had no guard at all. A symbol cannot be extracted
// from prose, but the one failure mode a big refactor leaves behind is still
// provable: a citation pointing past the end of the file. That is the check
// worth having — it catches "the function was deleted" without demanding the
// prose be rewritten into a machine-parseable shape.
const proseCitations = [...contractDoc.matchAll(/`(index|client)\.js:(\d+)`/g)]
  .map(match => ({ file: `${match[1]}.js`, line: Number(match[2]) }))
const pastEnd = proseCitations.filter(anchor => docSources[anchor.file][anchor.line - 1] === undefined)
report.ok(
  pastEnd.length === 0,
  'no citation (symbol-bearing or prose) points past the end of its file',
  `past end: ${pastEnd.map(a => `${a.file}:${a.line}`).join(', ')}`,
)

report.summary()
