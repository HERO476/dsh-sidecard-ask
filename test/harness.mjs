/**
 * Test harness for dsh-sidecard-ask.
 *
 * There is no DSH runtime in this workspace, so the three test files build a
 * *minimal but honest* stand-in for the parts the plugin touches:
 *
 *   - a fake Cordis host context whose `webServer.register` captures routes,
 *     whose `get()` serves a mutable service bag, and whose `emit()` feeds the
 *     process-local `agent/assistant-stream` bridge;
 *   - a fake subagent provider that behaves like the in-process spawn
 *     provider (`localAgent` present, `result` promise, `dispose`);
 *   - a fake Node `req`/`res` pair that records status, headers, body and SSE
 *     frames;
 *   - a synthetic browser: `window`/`navigator`/`document`/`fetch` plus a tiny
 *     React shim with real single-pass hook semantics, so a registered
 *     component can actually be rendered and inspected.
 *
 * Nothing here imports the plugin's runtime dependencies, because the plugin
 * has none.
 */

import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
export const HOST_ENTRY = join(ROOT, 'index.js')
export const CLIENT_ENTRY = join(ROOT, 'client.js')
export const PACKAGE_JSON = join(ROOT, 'package.json')

/**
 * Temp directories created by the suites, removed when the process exits.
 *
 * Every suite boots the host against a throwaway `DSH_HOME`, and the ones that
 * exercise persistence create one per case. Without this the runs leave dozens
 * of `/tmp/sidecard-ask-*` trees behind (each suite runs in its own process, so
 * the hook is registered per process).
 */
const TEMP_DIRS = []
let tempHookInstalled = false

/**
 * `mkdtempSync` in `tmpdir()`, remembered for exit cleanup.
 * @param {string} prefix - directory name prefix (a trailing `-` is usual).
 * @returns {string} the created directory.
 */
export function tempDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  TEMP_DIRS.push(dir)
  if (!tempHookInstalled) {
    tempHookInstalled = true
    process.on('exit', () => {
      for (const path of TEMP_DIRS) {
        try {
          rmSync(path, { recursive: true, force: true })
        } catch {
          /* best effort: a locked file must not fail the run */
        }
      }
    })
  }
  return dir
}

/**
 * A fresh, importable URL for the host half. The cache-busting tag is what
 * lets one test process boot several independent host instances (the plugin
 * keeps per-activation state), and `pathToFileURL` is what makes an absolute
 * Windows path importable as ESM.
 * @param {string} [tag] - cache-busting tag; defaults to the current time.
 */
export function hostModuleUrl(tag = String(Date.now())) {
  return `${pathToFileURL(HOST_ENTRY).href}?t=${tag}`
}

/** Key-sorted JSON, so structural comparison ignores key order. */
export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value !== null && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

/** Tiny assertion helpers with a shared pass/fail tally. */
export function createReporter(name) {
  const failures = []
  let passed = 0
  const api = {
    ok(condition, label, detail = '') {
      if (condition) {
        passed += 1
        console.log(`  ✔ ${label}`)
      } else {
        failures.push(label)
        console.log(`  ✘ ${label}${detail === '' ? '' : `\n      ${detail}`}`)
      }
      return condition
    },
    equal(actual, expected, label) {
      return api.ok(
        stableStringify(actual) === stableStringify(expected),
        label,
        `expected ${JSON.stringify(expected)}\n      actual   ${JSON.stringify(actual)}`,
      )
    },
    summary() {
      console.log(`\n${name}: ${passed} passed, ${failures.length} failed`)
      if (failures.length > 0) {
        console.log('failed checks:')
        for (const failure of failures) console.log(`  - ${failure}`)
        process.exitCode = 1
      }
      return failures.length === 0
    },
  }
  return api
}

// ────────────────────────────────────────────────────────────────────────────
// Fake host context
// ────────────────────────────────────────────────────────────────────────────

/**
 * Build a fake host context.
 * @param {{services?: Record<string, unknown>, trustedHosts?: string[],
 *   refuseRegistrationKinds?: Iterable<string>}} [options]
 *   `refuseRegistrationKinds` lists route kinds whose `register` call throws —
 *   the host refusing a shape (`prefix`) or everything (`prefix` and `exact`).
 *   Without it the double always accepted, so neither the per-method fallback
 *   nor the "loaded but serving nothing" state could be exercised (2.3.4).
 */
export function makeHostCtx(options = {}) {
  const services = { ...(options.services ?? {}) }
  // 3.0.3 (security review S1): every real host mounts a session gate — 0.2.2-rc.5
  // through `connection.requestRejection`, 0.2.3 through the route `auth` policy.
  // The harness used to default to NO gate, so most of the suite exercised a
  // shape production never has, and a `fence-only` composition (which now
  // refuses every state-changing verb) was reached by accident rather than on
  // purpose. `fenceOnly: true` asks for that shape explicitly; an explicit
  // `services.connection` — including an explicit `undefined` — still wins.
  if (!Object.hasOwn(services, 'connection') && options.fenceOnly !== true) {
    services.connection = { requestRejection: () => undefined }
  }
  if (options.trustedHosts !== undefined) {
    services.webRuntime = { trustedHosts: options.trustedHosts }
  }
  const refusedKinds = new Set(options.refuseRegistrationKinds ?? [])
  const refuseRouteAuth = options.refuseRouteAuth === true
  /**
   * Paths whose registration throws (3.0.4).
   *
   * `refuseRegistrationKinds` can only refuse a whole SHAPE. A host that refuses
   * ONE path (a name collision with another plugin, a path it treats as
   * reserved) is the case that made `endpoints` lie: eight registrations were
   * accepted and the constant still said nine.
   */
  const refusedPaths = new Set(options.refuseRegistrationPaths ?? [])
  const routes = []
  const listeners = new Map()
  const log = []
  const ctx = {
    logger: {
      info: (...args) => log.push(['info', args.map(String).join(' ')]),
      warn: (...args) => log.push(['warn', args.map(String).join(' ')]),
      error: (...args) => log.push(['error', args.map(String).join(' ')]),
    },
    webServer: {
      register(route) {
        if (refusedKinds.has(route?.kind)) {
          throw new Error(`route kind "${route?.kind}" is not supported by this composition`)
        }
        if (refusedPaths.has(route?.path)) {
          throw new Error(`route path "${route?.path}" is already taken by this composition`)
        }
        if (refuseRouteAuth && route?.auth !== undefined) {
          throw new Error('this composition does not accept a route auth policy')
        }
        routes.push(route)
        return () => {
          const at = routes.indexOf(route)
          if (at !== -1) routes.splice(at, 1)
        }
      },
    },
    on(event, listener) {
      const set = listeners.get(event) ?? new Set()
      set.add(listener)
      listeners.set(event, set)
      return () => set.delete(listener)
    },
    effect(callback) {
      const dispose = callback()
      return () => { if (typeof dispose === 'function') dispose() }
    },
    get(name) {
      return services[name]
    },
  }
  // A real Cordis service is reachable both as `ctx.webServer` and through
  // `ctx.get('webServer')`. The plugin reads its bind authority via `get()`, so
  // the double must expose the same object on both paths or `bindAuthority()`
  // silently reports nothing and the trust-fence tests prove nothing.
  if (services.webServer === undefined) services.webServer = ctx.webServer
  return {
    ctx,
    services,
    routes,
    listeners,
    log,
    /**
     * Feed one event to every listener. Variadic because core events differ:
     * `agent/assistant-stream` carries one payload object, while
     * `session/event` carries `(session, event)`.
     */
    emit(event, ...args) {
      for (const listener of [...(listeners.get(event) ?? [])]) listener(...args)
    },
    /** The single registered route. */
    route() {
      return routes[0]
    },
  }
}

// ────────────────────────────────────────────────────────────────────────────
// Fake HTTP request / response
// ────────────────────────────────────────────────────────────────────────────

/**
 * A `req` that emits one body and then `end`.
 * @param {{method?: string, url?: string, headers?: Record<string, string>, body?: unknown,
 *   closeAfterBody?: boolean}} [options] - `closeAfterBody` mirrors Node's real
 *   `IncomingMessage` behavior ("close" fires when the request is COMPLETED),
 *   which is exactly what a disconnect listener must not mistake for a hang-up.
 */
export function makeReq({ method = 'POST', url = '/', headers = {}, body = null, closeAfterBody = false,
  peerAddress = '127.0.0.1' } = {}) {
  const handlers = new Map()
  const req = {
    method,
    url,
    // The socket peer is what the kernel saw; `/diag` now judges THAT rather
    // than the forgeable Host header (2.3.5). Defaulting to loopback keeps every
    // existing scenario meaning "a local caller"; a test that wants a LAN caller
    // passes `peerAddress: '10.0.0.5'`.
    socket: { remoteAddress: peerAddress },
    // A real browser page always names itself on a state-changing request, and
    // the fence now requires that for unsafe verbs (Origin: absent is a script
    // or another app on the machine, not a page). Defaulting to a same-origin
    // page keeps every existing scenario meaning "an ordinary page"; a test
    // that deliberately omits the header passes `origin: undefined`.
    // `x-sidecard-ask` is the second marker: the plugin's own client sends it on
    // every write, so a scenario that means "the page called us" carries it too.
    headers: {
      host: '127.0.0.1:8080',
      origin: 'http://127.0.0.1:8080',
      'x-sidecard-ask': '1',
      ...headers,
    },
    on(event, listener) {
      const list = handlers.get(event) ?? []
      list.push(listener)
      handlers.set(event, list)
      return req
    },
    destroy() {},
    emit(event, ...args) {
      for (const listener of handlers.get(event) ?? []) listener(...args)
    },
  }
  // Deliver the body on the next tick so listeners are attached first.
  queueMicrotask(() => {
    if (body !== null) req.emit('data', Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)))
    req.emit('end')
    if (closeAfterBody) req.emit('close')
  })
  return req
}

/** A `res` that records status, headers, body and SSE frames. */
export function makeRes() {
  const listeners = new Map()
  const res = {
    status: 0,
    headers: {},
    chunks: [],
    writableEnded: false,
    writeHead(status, headers) {
      res.status = status
      res.headers = headers ?? {}
      return res
    },
    write(chunk) {
      res.chunks.push(String(chunk))
      return true
    },
    end(chunk) {
      if (chunk !== undefined) res.chunks.push(String(chunk))
      res.writableEnded = true
      res.emit('close')
      return res
    },
    on(event, listener) {
      const list = listeners.get(event) ?? []
      list.push(listener)
      listeners.set(event, list)
      return res
    },
    /**
     * Fire one stream event, the way a real `ServerResponse` does. `error` in
     * particular must reach a registered listener instead of being swallowed:
     * an unhandled one is an uncaughtException in Node, which is exactly what
     * the disconnect path has to survive.
     */
    emit(event, ...args) {
      for (const listener of [...(listeners.get(event) ?? [])]) listener(...args)
      return res
    },
    /** How many listeners are registered for one event. */
    listenerCount(event) {
      return (listeners.get(event) ?? []).length
    },
    /** The response body as text. */
    text() {
      return res.chunks.join('')
    },
    /** The parsed JSON body. */
    json() {
      return JSON.parse(res.text())
    },
    /** Parsed SSE events in arrival order. */
    events() {
      const out = []
      for (const block of res.text().split('\n\n')) {
        if (block.trim() === '' || block.startsWith(':')) continue
        let event = 'message'
        const data = []
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim()
          else if (line.startsWith('data:')) data.push(line.slice(5).trim())
        }
        if (data.length === 0) continue
        out.push({ event, data: JSON.parse(data.join('\n')) })
      }
      return out
    },
  }
  return res
}

/**
 * Drive one plugin route end to end.
 * @param {{route: object}} harness - the makeHostCtx result.
 * @param {string} path - path under the route prefix.
 * @param {{method?: string, body?: unknown, headers?: Record<string, string>,
 *   closeAfterBody?: boolean}} [options]
 * @returns {Promise<object>} the fake `res`.
 */
export async function callRoute(harness, path, options = {}) {
  // 3.0.3 (architecture review A3): a 0.2.3+ composition registers EXACT routes
  // (`…/api/ping`, `…/api/diag`, …) instead of one prefix route, and the old
  // "always prepend routes[0].path" lookup turned `/diag` into
  // `/sidecard-ask/api/ping/diag` → 404. Prefer an exact registration whose path
  // ends with the requested method; otherwise fall back to the prefix shape.
  const exact = harness.routes.find(entry => entry.kind === 'exact'
    && typeof entry.path === 'string' && entry.path.endsWith(path))
  const route = exact ?? harness.route()
  if (route === undefined) throw new Error('no route registered')
  const req = makeReq({
    method: options.method ?? 'POST',
    url: exact === undefined ? `${route.path}${path}` : route.path,
    // Every state-changing call must carry the plugin's CSRF marker; the real
    // client sends it, so the harness does too. A test that wants the missing
    // marker passes an explicit `headers` entry that overrides this one.
    headers: { 'x-sidecard-ask': '1', ...(options.headers ?? {}) },
    body: options.body ?? null,
    closeAfterBody: options.closeAfterBody ?? false,
    // The peer address decides `/diag` (2.3.5); a test simulating a LAN caller
    // passes `peerAddress`.
    ...(options.peerAddress === undefined ? {} : { peerAddress: options.peerAddress }),
  })
  const res = makeRes()
  await route.handler(req, res)
  return res
}

// ────────────────────────────────────────────────────────────────────────────
// Fake subagent engine (mirrors the in-process spawn provider's contract)
// ────────────────────────────────────────────────────────────────────────────

/**
 * A subagents service double.
 * @param {{emit: Function, frames?: string[], delayMs?: number, chunksPerFrame?: number,
 *   startError?: Error, stopReason?: string, providerNames?: string[],
 *   capabilities?: Record<string, boolean>|null, localAgent?: boolean,
 *   activationApi?: boolean, frameAgentShape?: 'full'|'header-only'}} options
 *   `capabilities` mirrors a real provider's advertisement; `null` means this
 *   DSH version has no capability face at all, so the plugin must send no
 *   optional start field. `localAgent: false` models an older `SubagentRun`
 *   with no live-child handle, whose frames therefore cannot be attributed.
 *   `activationApi: true` models 0.2.1-alpha.2+: the managed-activations API
 *   (`startActivation(spec)`, no `start`), where attribution works through
 *   the child session id instead of a live Agent handle.
 */
export function makeSubagentEngine(options) {
  const emit = options.emit
  const frames = options.frames ?? ['这是', '一个', '流式', '答案']
  const delayMs = options.delayMs ?? 0
  const providerNames = options.providerNames ?? ['spawn']
  // The REAL 0.2.2-alpha.3 capability object: four keys, and neither
  // `toolFilter` nor `persona`. A double that advertised them made a green
  // suite meaningless for the read-only guard.
  const capabilities = options.capabilities === undefined
    ? { agentOptions: true, agentPreset: true, outputSchema: true, depthLimit: true }
    : options.capabilities
  const withLocalAgent = options.localAgent !== false
  const activationApi = options.activationApi === true
  const frameAgentShape = options.frameAgentShape ?? 'full'
  // Which `startActivation` contract this double speaks. `rc3` is the build
  // this plugin ships against: `list()` is gone and `SubagentActivationSpec`
  // is flat (`Omit<SubagentStartRequest, 'label' | 'signal'>`). `alpha2` keeps
  // the older registry: `list()` exists and the start request nests under
  // `request`. Defaulting to the real build is the point — a double that keeps
  // the retired shape makes green mean nothing.
  const activationGeneration = options.activationGeneration ?? 'rc3'
  const starts = []
  const disposed = []
  const live = new Set()

  /** One simulated child run, shared by both API generations. */
  function runChild(name, request) {
    starts.push({ name, request })
    if (options.startError !== undefined) throw options.startError
    const id = `child-${starts.length}`
    const child = { id, session: { id, header: { id } } }
    // Without a live-child handle the frames cannot be attributed to this
    // run (an older provider whose run/session ids do not line up), which
    // is exactly the case the non-streaming fallback must cover.
    const frameAgent = withLocalAgent
      ? (frameAgentShape === 'header-only'
        ? { session: { header: { id } } }
        : child)
      : { id: 'foreign-child', session: { id: 'foreign-child' } }
    live.add(id)
    const signal = request.signal
    // `frameMode` models the two streaming surfaces the host supports:
    // process-local frames (0.1.3+) and the durable `assistant/chunk` session
    // event that only 0.1.2-rc.1 logs.
    const frameMode = options.frameMode ?? 'frames'
    const result = (async () => {
      try {
        for (let index = 0; index < frames.length; index += 1) {
          await new Promise(resolve => setTimeout(resolve, delayMs))
          if (signal?.aborted === true) return { output: [], stopReason: 'aborted' }
          if (frameMode === 'frames') {
            emit('agent/assistant-stream', {
              agent: frameAgent,
              frame: { type: 'start', attemptId: `attempt-${id}`, turn: 1, step: 1 },
            })
            emit('agent/assistant-stream', {
              agent: frameAgent,
              frame: {
                type: 'chunk',
                attemptId: `attempt-${id}`,
                index,
                time: Date.now(),
                chunk: { type: 'text-delta', index: 0, text: frames[index] },
              },
            })
            if (options.reasoningPrefix !== undefined) {
              emit('agent/assistant-stream', {
                agent: frameAgent,
                frame: {
                  type: 'chunk',
                  attemptId: `attempt-${id}`,
                  index: index + 1000,
                  time: Date.now(),
                  chunk: { type: 'reasoning-delta', index: 1, text: `${options.reasoningPrefix}${index}` },
                },
              })
            }
          } else if (frameMode === 'chunks') {
            emit('session/event', child.session, {
              type: 'assistant/chunk',
              seq: index,
              time: Date.now(),
              data: { turn: 1, step: 1, chunk: { type: 'text-delta', index: 0, text: frames[index] } },
            })
          }
        }
        if (frameMode === 'frames') {
          emit('agent/assistant-stream', { agent: frameAgent, frame: { type: 'end', stopReason: options.stopReason ?? 'completed' } })
        } else if (frameMode === 'chunks' && options.reasoningPrefix !== undefined) {
          emit('session/event', child.session, {
            type: 'assistant/chunk',
            seq: frames.length,
            time: Date.now(),
            data: { turn: 1, step: 1, chunk: { type: 'reasoning-delta', index: 1, text: options.reasoningPrefix } },
          })
        }
        if (options.errorText !== undefined) {
          // 0.2.3-alpha.3 publishes the failure verbatim on `agent/error` and
          // resolves the caller's result WITHOUT `diagnostic`, so the plugin
          // has to read it from this event. Defer one macrotask: the real host
          // emits after `startActivation` has returned, i.e. after the caller
          // had a chance to subscribe.
          await new Promise(resolve => setTimeout(resolve, 0))
          emit('agent/error', { agent: frameAgent, turn: 1, step: 1, error: new Error(options.errorText) })
        }
        if (options.stopReason !== undefined && options.stopReason !== 'completed') {
          return { output: [], stopReason: options.stopReason, ...(options.diagnostic === null ? {} : { diagnostic: 'engine said no' }) }
        }
        return {
          output: [{ type: 'text', text: frames.join('') }],
          stopReason: 'completed',
        }
      } finally {
        live.delete(id)
      }
    })()
    return { id, child, frameAgent, result }
  }

  const service = {
    // Only the retired generation can enumerate; 0.2.2-rc.3 dropped `list()`,
    // so a plugin that still requires it must go red here.
    ...(activationGeneration === 'alpha2' ? { list: () => [...providerNames] } : {}),
    getProvider: name => (providerNames.includes(name)
      ? {
        name,
        inheritsParentContext: false,
        ...(capabilities === null ? {} : { capabilities }),
      }
      : undefined),
    ...(activationApi ? {} : {
      // 0.1.5-0.2.1-alpha.1 generation: start(provider, request) -> SubagentRun
      async start(name, request) {
        const r = runChild(name, request)
        return {
          id: r.id,
          ...(withLocalAgent ? { localAgent: r.child } : {}),
          result: r.result,
          async dispose() {
            disposed.push(r.id)
            request.signal?.abort?.()
          },
        }
      },
    }),
    ...(activationApi ? {
      // 0.2.1-alpha.2+ generation: managed activations, caller delivery
      async startActivation(spec) {
        // Normalize both spec shapes so `starts[].request` always answers the
        // same questions, whichever generation the plugin actually sent.
        const request = activationGeneration === 'alpha2'
          ? spec.request
          : {
              prompt: spec.prompt,
              parent: spec.parent,
              signal: spec.signal,
              ...(spec.agentPreset === undefined ? {} : { agentPreset: spec.agentPreset }),
            }
        const r = runChild(spec.provider, request)
        // Record the spec-level fields the harness test asserts on.
        Object.assign(starts[starts.length - 1], {
          signal: spec.signal,
          delivery: spec.delivery,
          label: spec.label,
        })
        return {
          childId: r.id,
          result: r.result,
          async dispose() {
            disposed.push(r.id)
            spec.signal?.abort?.()
          },
        }
      },
    } : {}),
  }
  return {
    service,
    starts,
    disposed,
    /** The prompt text the provider received for one start. */
    promptOf(index = 0) {
      const blocks = starts[index]?.request?.prompt ?? []
      return blocks.map(block => block.text ?? '').join('')
    },
  }
}

// ────────────────────────────────────────────────────────────────────────────
// Minimal React shim + synthetic browser, to load and render the client half
// ────────────────────────────────────────────────────────────────────────────

/**
 * A single-pass React substitute. Hooks keep real call order and state slots;
 * effects are collected so the caller can flush them (a second render pass is
 * not modelled — the plugin never depends on one).
 */
export function createReactShim() {
  const effects = []
  const pending = []
  const React = {
    createElement(type, props, ...children) {
      const element = {
        __element: true,
        type,
        props: props ?? {},
        children: children.flat(Infinity).filter(child => child !== null && child !== undefined && child !== false && child !== true),
      }
      // A `ref` is the ONLY way the layer reaches its own container. Leaving
      // `current` null made `apply()` return on its first line, which is why the
      // 2.2.0/2.2.2 geometry fixes had no executable coverage: the mutation
      // "make the whole effect unreachable" kept every suite green.
      const ref = element.props.ref
      if (ref !== null && typeof ref === 'object' && 'current' in ref) {
        ref.current = createFakeNode(type, ref.__box ?? {})
      }
      return element
    },
    useState(initial) {
      const slot = pending.length
      pending.push(initial)
      return [initial, (next) => { pending[slot] = typeof next === 'function' ? next(pending[slot]) : next }]
    },
    useReducer(_reducer, initial) {
      return React.useState(initial)
    },
    useEffect(callback) {
      effects.push(callback)
    },
    useLayoutEffect(callback) {
      effects.push(callback)
    },
    useRef(initial) {
      return { current: initial }
    },
    useMemo(factory) {
      return factory()
    },
    useCallback(fn) {
      return fn
    },
    Fragment: 'Fragment',
  }
  return {
    React,
    effects,
    /** Flush every collected effect (returns the cleanups it produced). */
    flushEffects() {
      const cleanups = []
      while (effects.length > 0) {
        const callback = effects.shift()
        const cleanup = callback()
        if (typeof cleanup === 'function') cleanups.push(cleanup)
      }
      return cleanups
    },
  }
}

/** Expand a component element tree (function components render inline). */
export function expandTree(element) {
  if (element === null || element === undefined || typeof element !== 'object') return element
  if (element.__element !== true) return element
  if (typeof element.type === 'function') {
    const rendered = element.type({ ...element.props, children: element.children })
    return expandTree(rendered)
  }
  return { ...element, children: element.children.map(expandTree) }
}

/** Every host-element node in an expanded tree, in document order. */
export function hostNodes(tree, out = []) {
  if (tree === null || tree === undefined || typeof tree !== 'object') return out
  if (tree.__element !== true) return out
  out.push(tree)
  for (const child of tree.children) hostNodes(child, out)
  return out
}

/** All text in an expanded tree (style/script content is not user-visible text). */
export function textOf(tree) {
  if (typeof tree === 'string') return tree
  if (tree === null || tree === undefined || typeof tree !== 'object') return ''
  if (tree.type === 'style' || tree.type === 'script') return ''
  return tree.children.map(textOf).join('')
}

/** Find host elements whose class list contains `className`. */
export function byClass(tree, className) {
  return hostNodes(tree).filter(node => String(node.props.className ?? '').split(/\s+/).includes(className))
}

/** Find host elements by tag name. */
export function byTag(tree, tag) {
  return hostNodes(tree).filter(node => node.type === tag)
}

/**
 * A `style` object that records what the geometry code writes.
 *
 * `setProperty` is the ONLY way the client publishes `--dsa-*` values, so a
 * bare `{}` made every geometry assertion vacuous: `apply()` threw on its first
 * write and the rest of the effect body silently never ran.
 */
export function createFakeStyle() {
  const properties = new Map()
  return {
    properties,
    setProperty(name, value) { properties.set(String(name), String(value)) },
    removeProperty(name) { properties.delete(String(name)) },
    getPropertyValue(name) { return properties.get(String(name)) ?? '' },
  }
}

/**
 * A DOM node stand-in for one rendered host element.
 *
 * Every member the layer touches is present so a geometry effect runs to
 * completion instead of throwing midway — a throw there is invisible, because
 * effects are fire-and-forget.
 * @param {string} tagName - the element type.
 * @param {{top?: number, left?: number, right?: number, bottom?: number,
 *   width?: number, height?: number}} [box] - the rect this node reports.
 */
export function createFakeNode(tagName, box = {}) {
  const style = createFakeStyle()
  const attributes = new Map()
  const rect = {
    top: box.top ?? 0,
    left: box.left ?? 0,
    right: box.right ?? 0,
    bottom: box.bottom ?? 0,
    width: box.width ?? 0,
    height: box.height ?? 0,
    x: box.left ?? 0,
    y: box.top ?? 0,
  }
  return {
    tagName: String(tagName ?? 'div').toUpperCase(),
    style,
    dataset: {},
    attributes,
    offsetWidth: rect.width,
    offsetHeight: rect.height,
    clientWidth: rect.width,
    clientHeight: rect.height,
    parentElement: null,
    firstChild: null,
    setAttribute(name, value) { attributes.set(String(name), String(value)) },
    getAttribute(name) { return attributes.has(String(name)) ? attributes.get(String(name)) : null },
    removeAttribute(name) { attributes.delete(String(name)) },
    getBoundingClientRect: () => ({ ...rect }),
    getClientRects: () => [],
    querySelector: () => null,
    querySelectorAll: () => [],
    closest: () => null,
    matches: () => false,
    contains: () => false,
    appendChild(child) { return child },
    removeChild(child) { return child },
    addEventListener() {},
    removeEventListener() {},
    focus() {},
    blur() {},
    scrollIntoView() {},
    select() {},
    remove() {},
  }
}

/**
 * A functional `localStorage` stand-in (Map-backed) so client persistence can
 * be exercised without a real browser. Quota-failure tests replace setItem.
 */
export function createLocalStorageStub() {
  const data = new Map()
  return {
    getItem: key => (data.has(String(key)) ? data.get(String(key)) : null),
    setItem(key, value) { data.set(String(key), String(value)) },
    removeItem: key => { data.delete(String(key)) },
    clear() { data.clear() },
    get length() { return data.size },
    key(index) { return [...data.keys()][index] ?? null },
  }
}

/**
 * Load `client.js` in a synthetic browser and return its registered module.
 * @param {{fetchImpl?: Function, services?: Record<string, unknown>, language?: string,
 *   storage?: {getItem: Function, setItem: Function, removeItem: Function}}} [options]
 */
export function loadClientModule(options = {}) {
  const source = readFileSync(CLIENT_ENTRY, 'utf8')
  const registrations = []
  // Recorded so a test can dispatch a real scroll/resize/storage event. A shim
  // whose addEventListener is a no-op made three production listeners
  // (scroll收起触发条、resize 重排、跨标签 storage) untestable — and silently
  // untested, since nothing failed.
  const windowListeners = new Map()
  const rafQueue = []
  const window = {
    __ModuleLoader__: {
      load(registration) {
        registrations.push(registration)
      },
    },
    innerWidth: 1280,
    innerHeight: 800,
    // Mobile adaptation. The client reads both through optional
    // chaining, so a shim without them keeps working; these defaults are the
    // desktop shape (fine pointer, no visual viewport) so every existing
    // assertion is unchanged. A test opts into a phone with `pointerCoarse`.
    matchMedia: query => ({ matches: options.pointerCoarse === true && query === '(pointer: coarse)' }),
    visualViewport: options.visualViewport ?? null,
    addEventListener(event, listener) {
      const set = windowListeners.get(event) ?? new Set()
      set.add(listener)
      windowListeners.set(event, set)
    },
    removeEventListener(event, listener) {
      windowListeners.get(event)?.delete(listener)
    },
    // Geometry reads these through `typeof` guards; leaving them absent meant
    // the whole apply() body short-circuited in tests.
    getComputedStyle: () => ({ getPropertyValue: () => '', length: 0 }),
    requestAnimationFrame: callback => {
      rafQueue.push(callback)
      return rafQueue.length
    },
    cancelAnimationFrame: () => {},
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
      takeRecords() { return [] }
    },
    getSelection: () => null,
    localStorage: options.storage ?? createLocalStorageStub(),
  }
  const listeners = new Map()
  const document = {
    addEventListener(event, listener) {
      const set = listeners.get(event) ?? new Set()
      set.add(listener)
      listeners.set(event, set)
    },
    removeEventListener(event, listener) {
      listeners.get(event)?.delete(listener)
    },
    documentElement: {
      clientWidth: options.frameWidth ?? 1280,
      clientHeight: options.frameHeight ?? 800,
    },
    head: { appendChild() {} },
    body: { appendChild() {}, removeChild() {} },
    createElement: () => ({ style: createFakeStyle(), setAttribute() {}, select() {}, remove() {} }),
    execCommand: () => true,
    // The layer measures hosts and prose nodes this way. Returning nothing made
    // the composer-clearance branch unreachable, not just untested.
    querySelector: () => null,
    querySelectorAll: () => [],
  }
  const navigatorShim = {
    language: options.language ?? 'zh-CN',
    languages: options.languages ?? [options.language ?? 'zh-CN'],
    clipboard: null,
  }
  const fetchImpl = options.fetchImpl ?? (async () => ({
    ok: true,
    status: 200,
    json: async () => ({ ok: true, value: { config: {}, capabilities: {}, provenance: {} } }),
  }))
  const factory = new Function(
    'window',
    'document',
    'navigator',
    'fetch',
    'console',
    `${source}\n;return window.__ModuleLoader__.load;`,
  )
  factory(window, document, navigatorShim, fetchImpl, console)
  if (registrations.length !== 1) {
    throw new Error(`client.js registered ${registrations.length} modules; expected exactly 1`)
  }
  const shim = createReactShim()
  /**
   * Every `createPortal(element, container)` the client performed (2.3.4).
   *
   * The 2.3.2 geometry fix lives in the portal branch (`client.js` moves the
   * fixed layer to `document.body` when it was mounted in a composer slot), and
   * the suite could not reach it at all: `require('react-dom')` threw, so
   * `createPortal` was null and every render took the in-slot path. A host that
   * DOES seed react-dom — the real web bundle does — therefore ran a branch no
   * test had ever executed. Opt in with `withReactDom: true`; the default stays
   * the pre-2.3.2 shape so existing assertions keep their meaning.
   */
  const portals = []
  const module = registrations[0].factory(specifier => {
    if (specifier === 'react') return shim.React
    if (specifier === 'react-dom') {
      if (options.withReactDom !== true) throw new Error('react-dom is not seeded in this composition')
      return {
        createPortal(element, container) {
          portals.push({ element, container })
          return element
        },
      }
    }
    throw new Error(`client.js required an unexpected module: ${specifier}`)
  })
  return {
    registration: registrations[0],
    module,
    shim,
    document,
    window,
    listeners,
    /** Portal calls the client made, in order (empty without `withReactDom`). */
    portals,
    /** window-level listeners, by event name. */
    windowListeners,
    /** Dispatch one `window` event the client subscribed to. */
    dispatchWindow(event, payload) {
      const set = windowListeners.get(event)
      if (set === undefined) return 0
      for (const listener of [...set]) listener(payload ?? { type: event })
      return set.size
    },
    /** Run every queued frame callback (the client batches geometry here). */
    flushRaf() {
      const pending = rafQueue.splice(0)
      for (const callback of pending) callback(0)
      return pending.length
    },
  }
}

// ────────────────────────────────────────────────────────────────────────────
// Fake client context (slots + services)
// ────────────────────────────────────────────────────────────────────────────

/**
 * Build a fake client-side Cordis context that records slot registrations.
 * @param {{services?: Record<string, unknown>, absentSlots?: Iterable<string>,
 *   throwOnSlots?: Iterable<string>}} [options]
 *   `absentSlots` lists slot keys this composition never declares: their
 *   `inject` callback never runs, which is how an older shell without that key
 *   behaves — and what the registration ladder must survive.
 *   `throwOnSlots` lists keys whose `inject` itself throws — the
 *   reload/teardown failure a registration must roll back from.
 */
export function makeClientCtx(options = {}) {
  const services = { ...(options.services ?? {}) }
  const absentSlots = new Set(options.absentSlots ?? [])
  const throwOnSlots = new Set(options.throwOnSlots ?? [])
  const registrations = []
  const injections = []
  const uninjects = []
  const effects = []
  const ctx = {
    get: name => services[name],
    on: () => () => {},
    provide: () => () => {},
    effect(callback) {
      const dispose = callback()
      effects.push(() => { if (typeof dispose === 'function') dispose() })
      return () => {}
    },
    inject(deps, callback) {
      injections.push(deps)
      callback({ get: name => services[name] })
      return () => { uninjects.push(deps) }
    },
    slots: {
      inject(key, callback) {
        injections.push(key)
        if (throwOnSlots.has(key)) throw new Error(`slot context "${key}" is already inactive`)
        if (absentSlots.has(key)) return () => {}
        callback()
        return () => {}
      },
      register(registrationOptions, component) {
        registrations.push({ options: registrationOptions, component })
        return () => {}
      },
    },
  }
  return {
    ctx,
    services,
    registrations,
    injections,
    /** Reverse-registrations the client called back (dispose symmetry). */
    uninjects,
    effects,
    /** Look up one registration by slot + id. */
    find(slot, id) {
      return registrations.find(item => item.options.name === slot && item.options.id === id)
    },
  }
}
