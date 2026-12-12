# SCI-FI DATA COMPASS

`dsh-scifi-compass` — 科幻数据罗盘

**English** | [中文](https://github.com/hwk1984/dsh-scifi-compass/blob/main/docs/README.zh.md)

[![npm version](https://img.shields.io/npm/v/dsh-scifi-compass.svg)](https://www.npmjs.com/package/dsh-scifi-compass)
[![license](https://img.shields.io/badge/license-PolyForm%20Noncommercial%201.0.0-informational.svg)](./LICENSE)

A live, session-driven **data compass** for the DeepSeek Harness (DSH) Web GUI.
Six event sources sit on a ring, every tool call becomes a visible "input → output" chord, and while the
session is idle the centre turns into a slowly drawn **spirograph cosmos**.

> **⚠ Dark theme only, for now.** This plugin is designed for DSH's dark theme; light mode is **not yet
> supported**. On a light theme the figure still draws, but contrast and glow are tuned for dark backgrounds.

> **Noncommercial use is free; commercial licensing is reserved to the author.**
> PolyForm Noncommercial 1.0.0 — see [License](#license--attribution).

**Install:** `dsh plugin --profile desktop add dsh-scifi-compass` — [npm](https://www.npmjs.com/package/dsh-scifi-compass).

![Sci-Fi Data Compass in action](./docs/preview.gif)

**Live demo:** <https://hwk1984.github.io/dsh-scifi-compass/test/chord.html> — the simulator runs in the
browser with no install: leave AUTO on, drag the speed slider, or fire `read / edit / search / tool /
stream / reply / parallel` by hand.

---

## States

| State | What you see |
|---|---|
| Idle | One spirograph figure drawn point by point inside a slowly tumbling sphere, faint limb glow, a rare 1-second star flare |
| Active | Chords grow from source arc to target arc; the hit band becomes transparent; a spectrum window sweeps the rims |
| Big event | Two independent π/3 spectrum windows — outer rim outward, inner rim inward, opposite directions, decaying independently |
| Always | Right-hand terminal feed: black bars, Matrix-green text, in-place character scrambling, one glowing block cursor |

One full-frame canvas in `shell.overlay`: transparent, click-through, removable at any time.
Top-right of the ring: a **drag handle** (moves the whole figure) and a **minimize** button
(hover the corner thumbnail ~1.1 s to restore).

---

## Inspirations

These are general ideas, freely combined.

| Source | Taken | Where it landed |
|---|---|---|
| **Chord diagrams** (d3-chord, Circos) | circular category arcs + ribbons | six-type ring, "input → output" chords |
| **Spirograph** (万花尺) | hypotrochoid `x=(R−r)cos t + d·cos((R−r)/r·t)`, pen tracing | idle centre: three parameter sets, one at a time, drawn stroke by stroke |
| **The Matrix** | green type, black bars, characters scrambled in place | right-hand feed, block cursor |
| **Sci-fi HUDs** | uneven rhythm, additive glow, camera push-in, rim ticks | the "feel" layer |
| **Siri-style orb** | *rejected on purpose* | first idle concept was a coloured orb; scrapped as too derivative |
| **Surveillance cameras** | dart, pause, correct, settle | camera state machine, ~2 shots per minute |

Colour, motion, composition and every line of code are original to this project.

---

## Design notes

**1. The subject is the session, not decoration.** A background driven by a fake clock looks good but
says nothing about what the agent is doing. So the subject here is the session itself, and the "feel"
layer serves it.

**2. Four layers, one file at build time.** DSH client bundles must be a single file registered through
`window.__ModuleLoader__.load({ id, factory })` — no bundler, no sibling `import`. Source stays split and
a small build step concatenates it:

```
core/chord.js   renderer: arcs, chords, glow, camera, idle cosmos, feed
core/drive.js   DSH session events → chords (no DSH imports, unit-testable)
core/sim.js     simulator with realistic rhythm (idle gaps, thinking, tool bursts)
src/glue.js     DSH integration: shell.overlay, rAF, session subscription, controls
        ↓  node scripts/build-client.mjs
     client.js  (generated — do not edit)
```

**3. Event mapping is the real design work.** All effects subscribe to three numbers (`env`,
`sinceBeat`, `beatN`), so the driver only has to produce chords:

| DSH event | Chord |
|---|---|
| `tool/call` write-class (`write`/`edit`/`apply_patch`) | `MODEL → WRITE`, fires on call |
| `tool/result` read / search / other | `READ \| SEARCH \| TOOL → MODEL`, fires on result |
| second and later tools in one step | extra `MULTI → type` fan |
| `assistant/message` | `MODEL → MODEL`, width by output tokens |
| live stream chunks | one `stream` chord per 480 chars, keeps the tempo up |
| history replay | counts only (`prime`), never a screenful of chords |

**4. Idle is a mode, not "no data".** As `activity` drops, the centre switches to a spirograph being
drawn: the drawing plane follows a **spherical spiral by progress**, so the finished curve spreads
through a sphere instead of tangling. The curve lives on a fixed 480-point world-space grid, so
already-drawn segments never move — only the pen advances.

**5. Rhythm before smoothness.** Beat flashes are smoothed asymmetrically (fast attack, slow release),
chords grow with `easeInOutCubic`, and the camera runs at roughly two shots per minute so the background
stays quiet most of the time.

**6. Performance.** The idle trace projects from a cached world grid into a reused `Float32Array`
(no per-frame allocation), the glow pass samples every other point and uses solid colours instead of
per-chord gradients, and painting pauses when the document is hidden.

---

## The chord-diagram conversion plan

**Problem.** Decorative canvas backgrounds are driven by a fake clock: nothing on screen corresponds to
what the agent is actually doing, so they read as a screensaver.

**Plan.** Keep the *feel* layer (uneven beat, additive glow, camera, rim ticks) and replace the subject
with the session itself. The conversion has three layers:

1. **Data model — six response sources.** Every activity in a session is classified into
   `MODEL / READ / WRITE / SEARCH / TOOL / MULTI`. An arc's length is that source's accumulated
   activity; every event becomes one relation.
2. **Visual grammar.**
   - *arc* = who (six sources around the ring)
   - *chord* = what happened to whom (`read → model`, `model → write`, `multi → targets`)
   - *thickness* = magnitude (token count, result size, batch width)
   - *colour* = source
   - *hit* = the target arc flashes and the beat fires once
3. **Temporal model — real rhythm instead of a metronome.** Tempo follows actual event density;
   when nothing is happening the diagram does not fake motion: it drops to a slow idle mode (the
   spirograph cosmos) and the camera stops.

**Pipeline.** One direction only, and the renderer never learns what DSH is:

```
SessionEvent (tool/call, tool/result, assistant/message, live-chunk, turn/*)
   → core/drive.js   classify + measure + decide direction
   → { from, to, size, label }            one chord
   → core/chord.js   arcs, chords, glow, camera, idle mode, feed
```

**Phases.**

| Phase | Scope | State |
|---|---|---|
| **v0.1** | six arcs, chords, scanning camera, idle spirograph cosmos, terminal feed, spectrum windows, drag + minimize | shipped |
| **v0.2** | settings section for the ~20 parameters, three quality tiers, pause when hidden, persisted params | planned |
| **v0.3** | a host-side event hook (turn/tool) instead of reading the client event stream; per-session profiles | idea |
| later | theme presets, export/import, optional second visual mode | idea |

**Constraints that shaped all of the above.** Never fabricate activity; zero runtime dependencies; one
self-contained bundle file; noncommercial only.

---

## Discover / plugin index

DSH can list this plugin inside its Discover tab if you subscribe to the index this repository hosts:

```
https://raw.githubusercontent.com/hwk1984/dsh-scifi-compass/main/docs/plugin-index.json
```

Add it in **Settings → Plugins → plugin indexes** (or via the plugin-market settings). The index file is
[`docs/plugin-index.json`](./docs/plugin-index.json).

---

## Install

### From npm (recommended)

```bash
dsh plugin --profile desktop add dsh-scifi-compass
```

Package page: <https://www.npmjs.com/package/dsh-scifi-compass>

Restart the desktop app afterwards.

### From a local checkout

Clone the repository, then point `dsh plugin` at the **clone directory** (the folder containing
`package.json` and `cordis.patch.yml`):

```bash
git clone https://github.com/hwk1984/dsh-scifi-compass.git
cd dsh-scifi-compass
dsh plugin --profile desktop add "$(pwd)"
```

On Windows (PowerShell), `$(pwd)` does not expand the same way — use the clone path directly.
`$HOME` works if you cloned into your user directory:

```powershell
dsh plugin --profile desktop add "$HOME/dsh-scifi-compass"
```

`dsh plugin add` forwards to `pnpm add` inside the profile, so it accepts **any local directory** —
the path is not special, only the directory that contains `package.json` matters.

DSH appends the package to `dsh.profile.bundles` itself. Restart the desktop app afterwards.

### From a packed tarball

```bash
npm pack
dsh plugin --profile desktop add "./dsh-scifi-compass-<version>.tgz"
```

### Uninstall

```bash
dsh plugin --profile desktop remove dsh-scifi-compass
```

---

## Console API

```js
__SCIFI_COMPASS__.stats            // frames, chords, beat, activity, orb, wave
__SCIFI_COMPASS__.camera           // { phase, x, y, z }
__SCIFI_COMPASS__.core.setParam('pulseSize', 1.5)
__SCIFI_COMPASS__.demo.start()     // simulate a session
__SCIFI_COMPASS__.demo.fire('parallel')
__SCIFI_COMPASS__.setOpacity(0.8)
```

Key parameters: `camZoom`, `camIdle`, `camScanSteps`, `pulseSize`, `pulseSpan`, `pulseBars`,
`pulseLen`, `pulseSpeed`, `pulseDecay`, `orbSize`, `orbDrawDur`, `orbPrecess`, `gratingStep`,
`gratingFade`, `feedCps`, `feedGreen`, `bandSolid`, `bandClear`.

---

## Development

```bash
node scripts/serve.mjs 8766 .          # http://127.0.0.1:8766/test/chord.html?bg=1
node scripts/build-client.mjs          # rebuild client.js from core/ + src/
node scripts/check.mjs client.js       # syntax check
node scripts/test.mjs                  # event mapping + bundle load + sim rhythm
node scripts/smoke.mjs 40              # 40 s of frames against a fake canvas
node scripts/orb-test.mjs              # idle form fade + star flare timing
node scripts/make-preview.mjs          # regenerate docs/preview.svg
```

`test/chord.html` is the simulator stage: AUTO toggle, speed slider, manual
`read / edit / search / tool / stream / reply / parallel` triggers.

---

## License & attribution

**Noncommercial use is free; commercial licensing is reserved to the author.**

- Licensed under **PolyForm Noncommercial License 1.0.0** — full text in
  [`LICENSE-POLYFORM.txt`](./LICENSE-POLYFORM.txt), our notice in [`LICENSE`](./LICENSE).
- Noncommercial use — personal study, hobby projects, research, teaching, private entertainment — may
  use, modify and share it.
- Commercial use of any kind requires a separate license from the author: company-internal use,
  bundling into commercial products or services, client or paid work, resale, and advertising use.
  Ask via <https://github.com/hwk1984/dsh-scifi-compass/issues>.
- Inspirations:
  - chord diagrams (d3-chord, Circos)
  - spirograph toys (万花尺 / hypotrochoid curves)
  - the Matrix terminal aesthetic
  - sci-fi HUD conventions: uneven rhythm, additive glow, camera push-in, rim ticks
  - surveillance-camera motion
  - **HALOFLUX** by Ryder191 (RYDER CODE / Ms MAIKEBAIs CAT) — <https://github.com/Ryder191/haloflux>

See [`NOTICE`](./NOTICE) and [`LICENSE`](./LICENSE).
