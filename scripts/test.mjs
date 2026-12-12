// 两个不需要浏览器/DSH 的验证：
//   1. core/drive.js 的事件映射（方向、规模、并行扇形、流式节流）
//   2. 生成的 client.js 能否被 __ModuleLoader__ 正常加载、apply() 是否注册了槽位
// 用法：node scripts/test.mjs
import { createDriver, classifyTool } from '../core/drive.js'

let failures = 0
const check = (name, condition, detail = '') => {
  if (condition) { console.log(`  ok   ${name}`); return }
  failures++
  console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`)
}

/* ---------------- 1. 事件映射 ---------------- */
console.log('drive: 分类')
for (const [name, want] of [
  ['read', 'read'], ['grep', 'read'], ['glob', 'read'],
  ['edit', 'write'], ['write', 'write'], ['apply_patch', 'write'],
  ['web_search', 'search'], ['web_fetch', 'search'],
  ['pwsh', 'tool'], ['subagent', 'tool'], ['todo_write', 'tool'], ['present', 'tool'],
]) {
  check(`${name} → ${want}`, classifyTool(name) === want, `got ${classifyTool(name)}`)
}

console.log('drive: 事件 → 弦')
const pushes = []
const pulses = []
const noted = []
const driver = createDriver({
  push: (e) => pushes.push(e),
  pushBatch: (l) => { for (const e of l) pushes.push(e) },
  pulse: (n) => pulses.push(n),
  note: (t, c) => noted.push([t, c]),
})

const take = () => pushes.splice(0, pushes.length)

// 读：发起时不出弦，结果回来才出（数据 → 模型）
driver.handleEvent({ type: 'tool/call', data: { turn: 1, step: 1, callId: 'c1', name: 'read', arguments: '{"path":"core/chord.js"}' } })
check('read 发起时不出弦', take().length === 0)

driver.handleEvent({ type: 'tool/result', data: { turn: 1, step: 1, message: { toolCallId: 'c1', content: [{ type: 'text', text: 'x'.repeat(600) }] } } })
let out = take()
check('read 结果 → read→reply', out.length === 1 && out[0].from === 'read' && out[0].to === 'reply', JSON.stringify(out))
check('read 弦带文件名', out[0] && String(out[0].label).includes('core/chord.js'), out[0] && out[0].label)

// 写：发起时就出（模型 → 文件）
driver.handleEvent({ type: 'tool/call', data: { turn: 1, step: 2, callId: 'c2', name: 'edit', arguments: '{"path":"core/chord.js","old":"a"}' } })
out = take()
check('edit 发起 → reply→write', out.length === 1 && out[0].from === 'reply' && out[0].to === 'write', JSON.stringify(out))

// 写的结果不再重复出弦，只 pulse
driver.handleEvent({ type: 'tool/result', data: { turn: 1, step: 2, message: { toolCallId: 'c2', content: [] } } })
check('edit 结果不重复出弦', take().length === 0)

// 并行：同一步第二个调用 → 多一条 MULTI 扇形弦
driver.handleEvent({ type: 'tool/call', data: { turn: 2, step: 1, callId: 'c3', name: 'read', arguments: '{"path":"a.js"}' } })
driver.handleEvent({ type: 'tool/call', data: { turn: 2, step: 1, callId: 'c4', name: 'web_search', arguments: '{"query":"chord diagram"}' } })
out = take()
check('并行第二个 → multi→search', out.some((e) => e.from === 'multi' && e.to === 'search'), JSON.stringify(out))

// 模型回复：一条自环，规模按 tokens
driver.handleEvent({ type: 'assistant/message', data: { turn: 3, step: 1, usage: { outputTokens: 120 } } })
out = take()
check('assistant → reply→reply', out.length === 1 && out[0].from === 'reply' && out[0].to === 'reply', JSON.stringify(out))
check('回复弦标签带 token 数', out[0] && String(out[0].label).includes('120'), out[0] && out[0].label)

// 流式：攒够 480 字符才出一条，且持续 pulse
for (let i = 0; i < 10; i++) {
  driver.handleEntry({ type: 'transient', event: { data: { chunk: { type: 'text-delta', text: 'y'.repeat(60) } } } })
}
out = take()
check('流式 600 字符 → 恰好 1 条 stream 弦', out.length === 1 && String(out[0].label).includes('stream'), JSON.stringify(out))
check('流式持续 pulse', pulses.length > 8, `pulses=${pulses.length}`)

// 历史基线：不炸弦，只记次数
noted.length = 0
driver.prime([
  { type: 'event', event: { type: 'tool/call', data: { name: 'read' } } },
  { type: 'event', event: { type: 'tool/call', data: { name: 'read' } } },
  { type: 'event', event: { type: 'assistant/message', data: {} } },
])
check('prime 只记数不出弦', pushes.length === 0 && noted.length >= 1, JSON.stringify(noted))

/* ---------------- 2. 生成的 client.js ---------------- */
console.log('bundle: 加载与注册')
let definition = null
globalThis.window = { __ModuleLoader__: { load: (def) => { definition = def } } }
await import('../client.js')

check('__ModuleLoader__.load 被调用', definition !== null)
check('id 与包名一致', definition && definition.id === 'dsh-scifi-compass', definition && definition.id)

const fakeReact = {
  useRef: () => ({ current: null }),
  useEffect: () => {},
  createElement: (type, props) => ({ type, props }),
}
const moduleExports = definition.factory((id) => {
  if (id === 'react') return fakeReact
  throw new Error('unexpected require: ' + id)
})

check('inject 声明 slots + sessions', JSON.stringify(moduleExports.inject) === JSON.stringify(['slots', 'sessions']), JSON.stringify(moduleExports.inject))

const registered = []
const ctx = {
  slots: {
    inject: (name, factory) => {
      registered.push(['inject', name])
      factory()
    },
    register: (options, Component) => {
      registered.push(['register', options.name, options.id, typeof Component])
      return () => {}
    },
  },
  sessions: { list: { getSnapshot: () => ({ byId: {} }) } },
}

moduleExports.apply(ctx)
check('apply 注册 shell.overlay / scifi-compass', registered.some((r) => r[0] === 'register' && r[1] === 'shell.overlay' && r[2] === 'scifi-compass'), JSON.stringify(registered))
check('注册的是组件', registered.some((r) => r[3] === 'function'))

/* ---------------- 3. 模拟器节奏 ---------------- */
console.log('sim: 真实节奏')
{
  const { createSimulator } = await import('../core/sim.js')
  // 固定种子的 PRNG，保证结果可复现
  let seed = 123456789
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
  const hits = []
  let clock = 0
  const sim = createSimulator({ push: (e) => hits.push({ t: clock, ...e }) }, { random: rand })
  const dt = 1 / 30
  for (let i = 0; i < 120 / dt; i++) { clock += dt; sim.tick(dt) }

  check('120 秒内有事件', hits.length > 10, `hits=${hits.length}`)
  check('不会每秒都炸（不是持续运行）', hits.length < 120, `hits=${hits.length}`)

  let maxGap = 0
  for (let i = 1; i < hits.length; i++) maxGap = Math.max(maxGap, hits[i].t - hits[i - 1].t)
  check('存在 ≥3 秒的静止间隔', maxGap >= 3, `maxGap=${maxGap.toFixed(1)}s`)

  const kinds = new Set(hits.map((h) => `${h.from}->${h.to}`))
  check('覆盖读/写/搜索/工具', ['read->reply', 'reply->write', 'search->reply', 'tool->reply'].every((k) => kinds.has(k)), [...kinds].join(','))
  check('存在并行扇形', hits.some((h) => h.from === 'multi'))
}

console.log(failures === 0 ? '\nALL OK' : `\nFAILURES: ${failures}`)
process.exit(failures === 0 ? 0 : 1)
