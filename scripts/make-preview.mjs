// 生成 docs/preview.svg：一个虚拟的 DSH 界面 + 本项目叠加层，用作仓库封面图。
// 用法：node scripts/make-preview.mjs
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const W = 1600
const H = 1000
const CX = 800
const CY = 470
const ROUT = 250
const BAND = 40
const RIN = ROUT - BAND
const TAU = Math.PI * 2

const TYPES = [
  ['MODEL', '#d6dae4'],
  ['READ', '#98e0cf'],
  ['WRITE', '#f0a6c6'],
  ['SEARCH', '#c4b8f6'],
  ['TOOL', '#d6d0ec'],
  ['MULTI', '#ffe2a8'],
]

const pt = (a, r) => [CX + Math.cos(a) * r, CY + Math.sin(a) * r]
const ring = (r, a0, a1) => `M ${pt(a0, r).join(' ')} A ${r} ${r} 0 0 1 ${pt(a1, r).join(' ')}`

const out = []
out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`)
out.push(`<defs>
<radialGradient id="glow" cx="50%" cy="50%" r="50%">
  <stop offset="0%" stop-color="#aab4ff" stop-opacity=".22"/>
  <stop offset="60%" stop-color="#7c84d6" stop-opacity=".07"/>
  <stop offset="100%" stop-color="#000" stop-opacity="0"/>
</radialGradient>
<linearGradient id="fade" x1="0" y1="0" x2="1" y2="0">
  <stop offset="0%" stop-color="#000" stop-opacity=".55"/>
  <stop offset="100%" stop-color="#000" stop-opacity="0"/>
</linearGradient>
</defs>`)

// —— 虚拟 DSH 界面 ——
out.push(`<rect width="${W}" height="${H}" fill="#0b0d12"/>`)
out.push(`<rect x="0" y="0" width="260" height="${H}" fill="#0f1218"/>`)
out.push(`<rect x="0" y="0" width="260" height="${H}" fill="none" stroke="#1b2030"/>`)
for (let i = 0; i < 7; i++) {
  const y = 90 + i * 62
  out.push(`<rect x="20" y="${y}" width="220" height="44" rx="8" fill="${i === 1 ? '#1a2033' : '#131722'}"/>`)
  out.push(`<rect x="32" y="${y + 14}" width="${90 + (i % 3) * 30}" height="8" rx="4" fill="#2a3145"/>`)
  out.push(`<rect x="32" y="${y + 28}" width="${50 + (i % 2) * 40}" height="6" rx="3" fill="#1e2434"/>`)
}
// 对话区
out.push(`<rect x="300" y="60" width="1000" height="${H - 200}" rx="14" fill="#0e1118"/>`)
for (let i = 0; i < 5; i++) {
  const y = 100 + i * 120
  const w = 520 + (i % 3) * 90
  out.push(`<rect x="340" y="${y}" width="70" height="8" rx="4" fill="#232a3c"/>`)
  out.push(`<rect x="340" y="${y + 22}" width="${w}" height="10" rx="5" fill="#1b2130"/>`)
  out.push(`<rect x="340" y="${y + 42}" width="${w - 120}" height="10" rx="5" fill="#1b2130"/>`)
  out.push(`<rect x="340" y="${y + 62}" width="${w - 260}" height="10" rx="5" fill="#171d29"/>`)
}
// 输入框
out.push(`<rect x="300" y="${H - 120}" width="1000" height="64" rx="16" fill="#12161f" stroke="#1e2536"/>`)
out.push(`<rect x="324" y="${H - 96}" width="420" height="10" rx="5" fill="#232a3c"/>`)

// —— 叠加层：弦图 ——
out.push(`<circle cx="${CX}" cy="${CY}" r="${ROUT * 1.32}" fill="url(#glow)"/>`)
const gap = 3 * (Math.PI / 180)
for (let i = 0; i < 6; i++) {
  const base = -Math.PI / 2 + (i * TAU) / 6
  const a0 = base + gap / 2
  const a1 = base + TAU / 6 - gap / 2
  const [name, color] = TYPES[i]
  out.push(`<path d="${ring(ROUT, a0, a1)} ${ring(RIN, a0, a1).replace('M', 'L')} Z" fill="#040506" fill-opacity=".55"/>`)
  out.push(`<path d="${ring(ROUT, a0, a1)}" fill="none" stroke="${color}" stroke-opacity=".85" stroke-width="1.6"/>`)
  out.push(`<path d="${ring(RIN, a0, a1)}" fill="none" stroke="${color}" stroke-opacity=".5" stroke-width="1.2"/>`)
  // 刻度
  for (let t = 0; t < 14; t++) {
    const a = a0 + ((a1 - a0) * t) / 13
    const p0 = pt(a, RIN + 2)
    const p1 = pt(a, RIN + 9)
    const p2 = pt(a, ROUT - 2)
    const p3 = pt(a, ROUT - 9)
    out.push(`<path d="M ${p0} L ${p1} M ${p2} L ${p3}" stroke="${color}" stroke-opacity=".22" stroke-width="1"/>`)
  }
  const label = pt(base + TAU / 12, ROUT + 26)
  out.push(`<text x="${label[0]}" y="${label[1]}" fill="${color}" fill-opacity=".8" font-family="ui-monospace,Consolas,monospace" font-size="11" font-weight="700" text-anchor="middle">${name}</text>`)
}

// 弦：READ→MODEL、MODEL→WRITE、SEARCH→MODEL
const chord = (fromIdx, toIdx, color, width) => {
  const a0 = -Math.PI / 2 + ((fromIdx + 0.5) * TAU) / 6
  const a1 = -Math.PI / 2 + ((toIdx + 0.5) * TAU) / 6
  const p0 = pt(a0, RIN - 4)
  const p1 = pt(a1, RIN - 4)
  const c1 = [p0[0] * 0.55 + CX * 0.45, p0[1] * 0.55 + CY * 0.45]
  const c2 = [p1[0] * 0.55 + CX * 0.45, p1[1] * 0.55 + CY * 0.45]
  out.push(`<path d="M ${p0} C ${c1} ${c2} ${p1}" fill="none" stroke="${color}" stroke-opacity=".55" stroke-width="${width}" stroke-linecap="round"/>`)
}
chord(1, 0, '#98e0cf', 3)
chord(0, 2, '#f0a6c6', 4)
chord(3, 0, '#c4b8f6', 2.4)

// 频谱窗口（外圈向外、内圈向内）
for (let i = 0; i < 14; i++) {
  const u = i / 13
  const a = -Math.PI / 6 + (u - 0.5) * 1.05
  const env = Math.pow(Math.sin(Math.PI * u), 0.75)
  const len = 6 + env * 34 * (0.6 + 0.4 * ((i * 37) % 10) / 10)
  const p0 = pt(a, ROUT + 3)
  const p1 = pt(a, ROUT + 3 + len)
  out.push(`<path d="M ${p0} L ${p1}" stroke="#c4b8f6" stroke-opacity=".55" stroke-width="2"/>`)
  const q0 = pt(a + Math.PI, RIN - 3)
  const q1 = pt(a + Math.PI, RIN - 3 - len * 0.8)
  out.push(`<path d="M ${q0} L ${q1}" stroke="#98e0cf" stroke-opacity=".5" stroke-width="2"/>`)
}

// 待机的万花尺（小球里的一朵花，用极淡的玫瑰线近似）
{
  const pts = []
  for (let i = 0; i <= 720; i++) {
    const t = (i / 720) * TAU * 5
    const r = 66 * (1 + 0.42 * Math.cos(6 * t))
    pts.push(pt(t * 0.2, r))
  }
  out.push(`<path d="${pts.map((p, i) => (i ? 'L' : 'M') + ' ' + p.join(' ')).join(' ')}" fill="none" stroke="#dfe4ff" stroke-opacity=".30" stroke-width="1.1"/>`)
}

// 右侧字幕
const rows = [
  'read core/chord.js',
  'edit core/chord.js · +58 −12',
  'web_search "chord diagram"',
  'pwsh pnpm test · 24 passed',
  'parallel · 3 tools',
  'reply · 218 tok',
]
out.push(`<rect x="1096" y="368" width="330" height="212" fill="#020604" fill-opacity=".34"/>`)
rows.forEach((text, i) => {
  const y = 400 + i * 30
  if (i % 3 === 1) out.push(`<rect x="1096" y="${y - 11}" width="306" height="20" fill="#000" fill-opacity=".45"/>`)
  out.push(`<text x="1112" y="${y + 4}" fill="#82ffac" fill-opacity=".85" font-family="ui-monospace,Consolas,monospace" font-size="12">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`)
})
out.push(`<rect x="1096" y="368" width="330" height="212" fill="url(#fade)" opacity=".0"/>`)

// 右上角两个按钮
const bx = CX + ROUT * 0.707 + 14
const by = CY - ROUT * 0.707 - 14
out.push(`<circle cx="${bx}" cy="${by}" r="15" fill="#0a0c12" fill-opacity=".75" stroke="#c4b8f6" stroke-opacity=".7"/>`)
out.push(`<path d="M ${bx - 5} ${by} h10 M ${bx} ${by - 5} v10" stroke="#dfe4ff" stroke-opacity=".85" stroke-width="1.6"/>`)
out.push(`<circle cx="${bx + 40}" cy="${by}" r="15" fill="#0a0c12" fill-opacity=".75" stroke="#d6dae4" stroke-opacity=".45"/>`)
out.push(`<path d="M ${bx + 34} ${by - 4} l6 6 M ${bx + 46} ${by - 4} l-6 6" stroke="#dfe4ff" stroke-opacity=".85" stroke-width="1.6" fill="none"/>`)

out.push(`</svg>`)

mkdirSync(join(root, 'docs'), { recursive: true })
writeFileSync(join(root, 'docs', 'preview.svg'), out.join('\n'))
console.log('docs/preview.svg written')
