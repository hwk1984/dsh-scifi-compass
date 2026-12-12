// 待机光团的开关验证：闲 6 秒应该亮到 1，来一次事件后 1 秒内应该基本消失。
// 用法：node scripts/orb-test.mjs
import { createChord } from '../core/chord.js'

function fakeCanvas(width = 1440, height = 900) {
  const ctx = new Proxy({}, {
    get(target, key) {
      if (key === 'measureText') return (text) => ({ width: String(text).length * 6 })
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} })
      if (key in target) return target[key]
      return () => {}
    },
    set(target, key, value) { target[key] = value; return true },
  })
  return {
    width: 0, height: 0, clientWidth: width, clientHeight: height,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ width, height, left: 0, top: 0 }),
  }
}

globalThis.window = { devicePixelRatio: 2 }
globalThis.document = { createElement: () => fakeCanvas(480, 300) }

const core = createChord(fakeCanvas(), { params: { bgAlpha: 0 } })
const dt = 1 / 60

for (let i = 0; i < 6 * 60; i++) core.frame(dt)
const idle = core.stats().orb

core.push({ from: 'read', to: 'reply', size: 1.4, label: 'read core/chord.js' })
for (let i = 0; i < 60; i++) core.frame(dt)
const afterEvent = core.stats().orb

for (let i = 0; i < 20 * 60; i++) core.frame(dt)
const afterIdle = core.stats().orb

console.log(`idle(6s) orb=${idle.toFixed(3)}`)
console.log(`event+1s  orb=${afterEvent.toFixed(3)}`)
console.log(`idle 20s more orb=${afterIdle.toFixed(3)}`)

/* ---- 长待机闪烁：应该出现 1 秒左右的短促爆闪，且彼此隔得很开 ---- */
const FRAMES = 40 * 60
const bursts = []
let open = null
for (let i = 0; i < FRAMES; i++) {
  try {
    core.frame(dt)
  } catch (error) {
    console.log('frame threw at', (i * dt).toFixed(2), 's:', error && error.stack ? error.stack : error)
    process.exit(2)
  }
  const f = core.stats().flick
  const t = i * dt
  if (i % 600 === 0) process.stdout.write(`  ..${t.toFixed(0)}s flick=${f.toFixed(2)}\n`)
  if (f > 0.03) {
    if (open === null) open = { start: t, peak: f, low: f }
    open.end = t
    open.peak = Math.max(open.peak, f)
    open.low = Math.min(open.low, f)
  } else if (open !== null) {
    bursts.push(open)
    open = null
  }
}
if (open !== null) bursts.push(open)

const durations = bursts.map((b) => b.end - b.start + dt)
const gaps = bursts.slice(1).map((b, i) => b.start - bursts[i].end)
const lines = []
lines.push(`bursts=${bursts.length} durations=[${durations.map((d) => d.toFixed(2)).join(', ')}]`)
lines.push(`peaks=[${bursts.map((b) => b.peak.toFixed(2)).join(', ')}] gaps=[${gaps.map((g) => g.toFixed(1)).join(', ')}]`)
for (const line of lines) console.log(line)

const failures = []
if (idle < 0.9) failures.push('待机时光团没有亮起来')
if (afterEvent > 0.12) failures.push('有活动后 1 秒内没有淡出')
if (afterIdle < 0.9) failures.push('重新待机后没有恢复')
if (bursts.length === 0) failures.push('40 秒待机里一次星芒都没有')
for (const d of durations) if (d > 1.6) failures.push(`一次星芒持续 ${d.toFixed(2)}s，太长`)
if (bursts.some((b) => b.peak < 0.8)) failures.push('星芒没有亮起来（峰值不够）')
if (bursts.some((b) => b.low > 0.35)) failures.push('星芒没有暗下去（闪得不够明显）')
if (gaps.some((g) => g < 8)) failures.push('两次星芒靠得太近')

console.log(failures.length ? '\nFAIL:\n  - ' + failures.join('\n  - ') : '\nORB OK')
process.exit(failures.length ? 1 : 0)
