# Changelog / 变更记录

All notable changes to this project. Format follows [Keep a Changelog](https://keepachangelog.com/),
versions follow [Semantic Versioning](https://semver.org/).

## [0.1.3] — 2026-12-12

Registry presentation only. 仅影响包页展示。

- The npm package ships a single README (English) so the registry page opens in English; the Chinese
  README moved to [`docs/README.zh.md`](./docs/README.zh.md) and stays in the repository.
  npm 包只带英文 README（注册表会挑中文版展示，故把中文版移到 docs/），中文版仍留在仓库。

## [0.1.1] — 2026-12-12

Packaging and documentation only; the rendered visuals are unchanged. 仅打包与文档更新，画面无变化。

### Added / 新增

- **npm distribution** — `dsh plugin --profile desktop add dsh-scifi-compass`, published as
  [`dsh-scifi-compass`](https://www.npmjs.com/package/dsh-scifi-compass). 增加 npm 安装方式。
- **Dark-theme notice** at the top of both READMEs: the plugin is tuned for DSH's dark theme and light mode
  is not yet supported. 中英文 README 开头新增「仅支持暗色模式」说明。

### Changed / 变更

- `package.json` no longer marked `private`, so the package can be published to a registry.
- README status badges (npm version, license) and an install line above the fold.

## [0.1.0] — 2026-12-11

First public release. 首个公开版本。

### Added / 新增

- **Chord diagram** — six event sources on a ring (`MODEL / READ / WRITE / SEARCH / TOOL / MULTI`);
  every tool call becomes one visible input → output chord. 弦图：六类事件源，每次工具调用一条可见弦。
- **Event mapping** — write-class tools fire on call, read/search/other fire on result, parallel tools in
  one step fan out from `MULTI`, assistant messages become self-chords, stream chunks keep the tempo.
- **Idle mode** — a spirograph (hypotrochoid) is drawn point by point inside a slowly tumbling sphere;
  the drawing plane follows a spherical spiral by progress so the curve spreads evenly. Star flare on
  long idle.
- **Spectrum windows** — a big event spawns two independent π/3 windows: outer rim outward, inner rim
  inward, opposite directions, independently decaying.
- **Scanning camera** — dart → pause → correct → settle, roughly two shots per minute, with a
  screen-constant spectrum so close-ups stay microscopic.
- **Terminal feed** — black bars, Matrix-green text, in-place character scrambling, one glowing block cursor.
- **Controls** — drag handle, minimize to a corner thumbnail, hover ~1.1 s to restore.
- **Live preview** — `test/chord.html` simulator with AUTO, speed slider and manual triggers;
  console `demo.start()` / `demo.fire()` inside DSH.
- **Tooling** — single-file bundle builder, static preview server, syntax check, unit tests, frame smoke
  test, idle-timing test, cover-art generator, and a plugin-market index for DSH Discover.

### Notes / 说明

- PolyForm Noncommercial 1.0.0: noncommercial use is free, commercial licensing is reserved to the
  author. See `NOTICE` and `LICENSE`.
