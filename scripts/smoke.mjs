// 无浏览器的冒烟测试：用假 canvas 跑真帧，验证镜头推拉、包络与弦生命周期没有运行时错误。
// 用法：node scripts/smoke.mjs [秒数]
import { createChord } from '../core/chord.js'

const SECONDS = Number(process.argv[2] || 24)
const FPS = 60

function fakeCanvas(width = 1440, height = 900) {
  const ctx = new Proxy({}, {
    get(target, key) {
      if (key === 'measureText') return (text) => ({ width: String(text).length * 6 })
      if (key === 'createLinearGradient' || key === 'createRadialGradient') {
        return () => ({ addColorStop() {} })
      }
      if (key in target) return target[key]
      return () => {}
    },
    set(target, key, value) { target[key] = value; return true },
  })
  return {
    width: 0,
    height: 0,
    clientWidth: width,
    clientHeight: height,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ width, height, left: 0, top: 0 }),
  }
}

globalThis.window = { devicePixelRatio: 2 }
globalThis.document = { createElement: () => fakeCanvas(480, 300) }

const canvas = fakeCanvas()
const core = createChord(canvas, { params: { bgAlpha: 0 } })

const PUSHES = [
  { from: 'read', to: 'reply', size: 1.2, label: 'read core/chord.js' },
  { from: 'reply', to: 'write', size: 2.0, label: 'edit core/chord.js' },
  { from: 'search', to: 'reply', size: 1.6, label: 'web_search' },
  { from: 'tool', to: 'reply', size: 1.4, label: 'bash pnpm test' },
]

const dt = 1 / FPS
let pushes = 0
let nextPush = 0.2
const trace = []
let phaseFlips = 0
let lastPhase = ''
let zMax = 1
let zMin = 9

for (let i = 0; i < SECONDS * FPS; i++) {
  const t = i * dt
  if (t >= nextPush) {
    core.push(PUSHES[pushes % PUSHES.length])
    if (pushes % 9 === 0) {
      core.pushBatch([
        { from: 'multi', to: 'read', size: 1.0, label: 'parallel · 3 tools' },
        { from: 'multi', to: 'search', size: 1.0 },
        { from: 'multi', to: 'tool', size: 1.0 },
      ])
    }
    pushes++
    nextPush = t + 0.55
  }
  core.frame(dt)
  const cam = core.camera()
  if (cam.phase !== lastPhase) { phaseFlips++; lastPhase = cam.phase }
  zMax = Math.max(zMax, cam.z)
  zMin = Math.min(zMin, cam.z)
  if (i % Math.round(FPS / 2) === 0) trace.push(`${t.toFixed(1)}s ${cam.phase} z=${cam.z.toFixed(3)} x=${cam.x.toFixed(0)} y=${cam.y.toFixed(0)}`)
}

const s = core.stats()
console.log('trace (每 0.5s):')
for (const line of trace) console.log('  ' + line)
console.log(`\nphase transitions: ${phaseFlips}`)
console.log(`z range: ${zMin.toFixed(3)} .. ${zMax.toFixed(3)}`)
console.log('stats:', JSON.stringify(s))
console.log('weights:', JSON.stringify(core.getWeights()))

const problems = []
// 特写现在约每 30 秒一次，短时间跑不到是正常的
if (SECONDS >= 35) {
  if (zMax < 1.05) problems.push('镜头从未推近（特写没发生）')
  if (zMin > 1.001) problems.push('镜头从未回到全景')
  if (phaseFlips < 4) problems.push('镜头状态机几乎没有走动')
}
if (s.chords === 0) problems.push('弦已全部消失（不该在持续推事件时）')

if (problems.length) {
  console.log('\nSMOKE FAIL:\n  - ' + problems.join('\n  - '))
  process.exit(1)
}
console.log('\nSMOKE OK')
