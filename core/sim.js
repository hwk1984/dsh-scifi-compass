/*!
 * dsh-scifi-compass —— 会话模拟器（core/sim.js）
 *
 * 真实对话不是持续运行的：大部分时间静止，偶尔来一段"思考 + 调工具"。
 * 这个模块按同样的节奏造事件，用来在静止环境里观察动画。
 *
 * 只依赖四个回调（push / pushBatch / pulse / note），不碰 DSH 也不碰 DOM，
 * 所以本地预览页和真正的插件里都能跑，用的是同一套编好的剧本。
 */

const CATALOG = [
  { type: 'read', name: 'read', label: 'read core/chord.js', size: 1.2 },
  { type: 'read', name: 'grep', label: 'grep "createChord" · 6 hits', size: 0.8 },
  { type: 'read', name: 'glob', label: 'glob **/*.mjs', size: 0.6 },
  { type: 'write', name: 'edit', label: 'edit core/chord.js · +58 −12', size: 2.0 },
  { type: 'write', name: 'write', label: 'write test/chord.html', size: 1.2 },
  { type: 'search', name: 'web_search', label: 'web_search "chord diagram canvas"', size: 1.5 },
  { type: 'search', name: 'web_fetch', label: 'web_fetch d3-chord docs', size: 0.7 },
  { type: 'tool', name: 'pwsh', label: 'pwsh pnpm test · 24 passed', size: 1.3 },
  { type: 'tool', name: 'subagent', label: 'subagent · review chord.js', size: 1.0 },
  { type: 'tool', name: 'mcp_connector', label: 'mcp_connector tools_list', size: 0.8 },
]

/** 一次工具调用 → 一条弦（写类是"模型动手"，其余是"数据回流"） */
function chordOf(entry) {
  return entry.type === 'write'
    ? { from: 'reply', to: 'write', size: entry.size, label: entry.label }
    : { from: entry.type, to: 'reply', size: entry.size, label: entry.label }
}

/**
 * 创建模拟器。
 * @param {{push?: Function, pushBatch?: Function, pulse?: Function, note?: Function}} sink
 * @param {{auto?: boolean, random?: () => number}} [options]
 */
export function createSimulator(sink, options = {}) {
  const push = sink.push || (() => {})
  const pushBatch = sink.pushBatch || ((list) => { for (const item of list) push(item) })
  const pulse = sink.pulse || (() => {})
  const rand = options.random || Math.random
  const pick = () => CATALOG[Math.floor(rand() * CATALOG.length)]

  let speed = 1
  let phase = 'idle' // idle | thinking | tools | settle
  let timer = 1.0 + rand() * 2.0
  let streamAt = 0
  let queue = []
  let auto = options.auto !== false
  let finishedTurns = 0

  const reset = () => {
    phase = 'idle'
    timer = 1.0 + rand() * 2.0
    streamAt = 0
    queue = []
  }

  function beginThinking() {
    phase = 'thinking'
    timer = 1.4 + rand() * 2.6      // 模型思考 + 流式输出的时长
    streamAt = 0.2
    pulse(0.3)
  }

  function beginTools() {
    phase = 'tools'
    const count = 1 + Math.floor(rand() * 3)
    queue = []
    let at = 0.25
    const picked = []
    for (let i = 0; i < count; i++) {
      const entry = pick()
      picked.push(entry)
      queue.push({ at, entry })
      at += 0.55 + rand() * 1.15
    }
    // 一次发起多个工具 → MULTI 扇形
    if (count >= 2) {
      pushBatch(picked.map((entry, i) => ({
        from: 'multi',
        to: entry.type,
        size: 0.9,
        label: i === 0 ? `parallel · ${count} tools` : '',
      })))
    }
    timer = at + 0.6
  }

  /** 手动触发一个动作（按钮用） */
  function fire(kind) {
    if (kind === 'read') { const e = CATALOG[0]; push(chordOf(e)) }
    else if (kind === 'edit') { const e = CATALOG[3]; push(chordOf(e)) }
    else if (kind === 'search') { const e = CATALOG[5]; push(chordOf(e)) }
    else if (kind === 'tool') { const e = CATALOG[7]; push(chordOf(e)) }
    else if (kind === 'reply') { push({ from: 'reply', to: 'reply', size: 1.4, label: 'reply · 218 tok' }) }
    else if (kind === 'stream') {
      for (let i = 0; i < 6; i++) pulse(0.06)
      push({ from: 'reply', to: 'reply', size: 0.85, label: 'stream · 512 chars' })
    } else if (kind === 'parallel') {
      const picked = [CATALOG[0], CATALOG[5], CATALOG[7]]
      pushBatch(picked.map((entry, i) => ({
        from: 'multi', to: entry.type, size: 1.0,
        label: i === 0 ? 'parallel · 3 tools' : '',
      })))
    }
  }

  /**
   * 推进模拟。dt 是真实秒数，内部按 speed 缩放。
   * @param {number} dt
   */
  function tick(dt) {
    if (!auto) return
    const d = dt * speed

    if (phase === 'thinking') {
      // 流式输出：每 60ms 一个很小的 pulse，每 0.8s 出一条 stream 弦
      streamAt -= d
      if (streamAt <= 0) {
        streamAt = 0.06
        pulse(0.02)
      }
      timer -= d
      if (timer <= 0) beginTools()
      return
    }

    if (phase === 'tools') {
      timer -= d
      for (let i = queue.length - 1; i >= 0; i--) {
        queue[i].at -= d
        if (queue[i].at <= 0) {
          const entry = queue[i].entry
          queue.splice(i, 1)
          push(chordOf(entry))
          pulse(0.14)
        }
      }
      if (timer <= 0) {
        // 收尾：模型的最终回复
        push({ from: 'reply', to: 'reply', size: 1.6, label: `reply · ${120 + Math.floor(rand() * 400)} tok` })
        phase = 'settle'
        timer = 0.6
      }
      return
    }

    if (phase === 'settle') {
      timer -= d
      if (timer <= 0) {
        phase = 'idle'
        timer = 2.0 + rand() * 7.0   // 真实间隔：几秒到十几秒的静止
        finishedTurns++
      }
      return
    }

    // idle
    timer -= d
    if (timer <= 0) beginThinking()
  }

  return {
    tick,
    fire,
    reset,
    setAuto(value) { auto = Boolean(value); if (!auto) reset() },
    isAuto() { return auto },
    setSpeed(value) { speed = Math.max(0.1, Math.min(8, Number(value) || 1)) },
    getSpeed() { return speed },
    getState() { return { phase, auto, speed, queued: queue.length, finishedTurns } },
  }
}
