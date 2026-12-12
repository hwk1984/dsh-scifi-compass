# 科幻数据罗盘

`dsh-scifi-compass` — SCI-FI DATA COMPASS

[English](./README.md) | **中文**

[![npm 版本](https://img.shields.io/npm/v/dsh-scifi-compass.svg)](https://www.npmjs.com/package/dsh-scifi-compass)
[![许可](https://img.shields.io/badge/license-PolyForm%20Noncommercial%201.0.0-informational.svg)](./LICENSE)

一个由**实时会话驱动**的**科幻数据罗盘**，运行在 DeepSeek Harness（DSH）Web GUI 上。
六类事件源围成一圈，每一次工具调用都变成一条可见的「输入 → 输出」弦；会话安静时，
圆心会缓缓画出**万花尺（内摆线）图形**，形成宇宙般的空间感。

> **⚠ 目前仅支持暗色模式。** 本插件按 DSH 暗色主题调校，**浅色模式尚未开发**。浅色主题下图形仍会绘制，
> 但对比度与辉光是按暗背景设计的，观感会明显变差。

> **非商业用途免费；商业授权归作者所有。** PolyForm Noncommercial 1.0.0，详见文末「许可与署名」。

**安装：** `dsh plugin --profile desktop add dsh-scifi-compass` —— [npm](https://www.npmjs.com/package/dsh-scifi-compass)。

![科幻数据罗盘运行画面](./docs/preview.gif)

**在线试玩：** <https://hwk1984.github.io/dsh-scifi-compass/test/chord.html> —— 不用安装，浏览器里直接跑：
打开 AUTO 让它自动模拟，拖速度滑杆，或手动点 `read / edit / search / tool / stream / reply / parallel`。

---

## 它会呈现什么

| 状态 | 画面 |
|---|---|
| 待机 | 球体内逐笔绘制一张万花尺图形，边缘极淡的辉光，偶尔一次 1 秒的星芒闪烁 |
| 活动中 | 弦从发起弧生长到响应弧，被命中的弧带变透明，频谱窗口沿内外圈扫过 |
| 大事件 | 内外圈各一段 π/3 的频谱窗口：外圈向外、内圈向内，方向相反、独立衰减 |
| 恒常 | 右侧终端字幕：黑条、黑客帝国绿、原地字符替换、一个带辉光的方块光标 |

全部画在一块全屏 canvas 上，挂在 `shell.overlay`：透明、点击穿透、随时可拆。
弦图右上角有两个按钮：**拖动**（整体平移）与**最小化**（缩到对话区左下角，悬停约 1.1 秒恢复）。

---

## 灵感来源

这些是通用思路，自由组合而成。

| 来源 | 取用的部分 | 落到哪里 |
|---|---|---|
| **弦图**（d3-chord / Circos） | 圆周分段 + 跨接的弦 | 六类事件弧与「输入 → 输出」的弦 |
| **万花尺**（百变益智万花尺） | 内摆线公式与「笔尖描线」的过程 | 待机时圆心逐笔绘出的三种花形 |
| **黑客帝国** | 绿色终端字、黑条、原地字符乱码 | 右侧滚动字幕、方块光标 |
| **科幻 HUD** | 不均匀节奏、加色辉光、镜头推近、边缘刻度 | 整个「手感层」 |
| **Siri 光球** | **刻意放弃** | 最早的待机方案是彩色光团，因为太像现成作品而改成抽象曲线 |
| **监控摄像机** | 甩镜—停顿—修正的节奏 | 镜头状态机，约每分钟两次 |

颜色、运动、构图以及每一行代码，均为本项目原创。

---

## 设计思路

1. **主体是会话，不是装饰。** 由假节拍驱动的背景好看，却说不清 agent 在做什么。所以这里的主体就是会话本身，「手感层」是为它服务的。
2. **四层，构建时合成一个文件。** DSH 客户端 bundle 必须是单文件、通过 `window.__ModuleLoader__.load` 注册，不能 `import` 同级文件。所以源码分层，构建脚本拼接：`core/chord.js` 渲染、`core/drive.js` 事件映射、`core/sim.js` 模拟器、`src/glue.js` 集成 → `client.js`（生成物）。
3. **事件映射才是真正的设计工作。** 所有效果只订阅 `env / sinceBeat / beatN` 三个量，驱动层只负责产出弦。
4. **待机是另一种模式，不是「没数据」。** `activity` 落下后，圆心切换为逐笔绘制的万花尺：作图平面按**进度**走一条球面螺旋，所以最终曲线在球体内分布均匀而不是乱麻；曲线固化在 480 点世界坐标网格上，已画部分永不移动。
5. **节奏优先于平滑。** 节拍的闪光用非对称平滑（快起慢落），弦用 easeInOutCubic 生长，镜头「甩—停—修正—落定」，约每分钟两次，大多数时间保持安静。
6. **性能。** 待机轨迹从缓存的世界网格投影进复用的 `Float32Array`（零逐帧分配）；辉光层隔点取样、弦的辉光层用纯色代替渐变；页面隐藏时暂停绘制。

---

## 弦图转换总体规划

**问题。** 纯装饰的 canvas 背景由假时钟驱动：屏幕上没有任何东西对应 agent 真正在做的事，看起来就是一张屏保。

**方案。** 保留**手感层**（不均匀节拍、加色辉光、镜头、边缘刻度），把主体换成会话本身。整个转换分三层：

1. **数据模型 —— 六类响应源。** 会话里的每种活动都归入 `MODEL / READ / WRITE / SEARCH / TOOL / MULTI`。弧长 = 该类活动的累积量，每次事件 = 一条关系。
2. **视觉语法。**
   - *弧* = 谁（六类源围成一圈）
   - *弦* = 谁对谁做了什么（`read → model`、`model → write`、`multi → 各目标`）
   - *粗细* = 规模（token 数、结果大小、批量宽度）
   - *颜色* = 来源
   - *命中* = 目标弧闪光 + 节拍记一拍
3. **时间模型 —— 用真实节奏代替节拍器。** 节拍跟随真实事件密度；没有事件时**不伪造动作**，画面进入慢速待机模式（万花尺球体），镜头停止。

**管线。** 单向、且渲染器完全不知道 DSH 是什么：

```
SessionEvent（tool/call、tool/result、assistant/message、live-chunk、turn/*）
   → core/drive.js   分类 + 度量 + 决定方向
   → { from, to, size, label }          一条弦
   → core/chord.js   弧带、弦、辉光、镜头、待机形态、字幕
```

**阶段规划。**

| 阶段 | 范围 | 状态 |
|---|---|---|
| **v0.1** | 六段弧、弦、扫描式镜头、待机万花尺、终端字幕、频谱窗口、拖动与最小化 | 已发布 |
| **v0.2** | 设置页（约 20 个参数）、三档画质、隐藏时暂停、参数持久化 | 计划中 |
| **v0.3** | 用宿主侧事件钩子（turn/tool）替代读取客户端事件流；按会话分档 | 想法 |
| 以后 | 主题预设、导入导出、可选第二视觉模式 | 想法 |

**约束（它们塑造了以上一切）。** 绝不伪造活动；零运行时依赖；单文件自包含；仅限非商业。

---

## Discover / 插件索引

DSH 的 Discover 可以读到本插件——订阅本仓库托管的索引即可：

```
https://raw.githubusercontent.com/hwk1984/dsh-scifi-compass/main/docs/plugin-index.json
```

在 **设置 → 插件 → 插件索引** 里添加（或写进 plugin-market 的设置项）。索引文件见
[`docs/plugin-index.json`](./docs/plugin-index.json)。

---

## 安装

### 从 npm 安装（推荐）

```bash
dsh plugin --profile desktop add dsh-scifi-compass
```

包页面：<https://www.npmjs.com/package/dsh-scifi-compass>

装完重启桌面端。

### 本地目录

先把仓库克隆下来，再把 `dsh plugin` 指向**克隆下来的目录**（即含 `package.json` 与
`cordis.patch.yml` 的那一层）：

```bash
git clone https://github.com/hwk1984/dsh-scifi-compass.git
cd dsh-scifi-compass
dsh plugin --profile desktop add "$(pwd)"
```

Windows（PowerShell）里 `$(pwd)` 不会按同样方式展开，直接写克隆路径即可；
如果克隆到用户目录，用 `$HOME` 最省事：

```powershell
dsh plugin --profile desktop add "$HOME/dsh-scifi-compass"
```

`dsh plugin add` 内部就是 profile 里的 `pnpm add`，所以**任意本地目录**都可以 ——
路径本身没有讲究，只要那一层包含 `package.json` 就行。

DSH 会自己把包追加进 `dsh.profile.bundles`；之后重启桌面端。

### 从打包文件安装

```bash
npm pack
dsh plugin --profile desktop add "./dsh-scifi-compass-0.1.1.tgz"
```

### 卸载

```bash
dsh plugin --profile desktop remove dsh-scifi-compass
```

---

## 使用

弦图右上角是**拖动**与**最小化**两个按钮；最小化后缩到对话区左下角，悬停约 1.1 秒恢复。

```js
__SCIFI_COMPASS__.stats            // 帧数、弦数、节拍、活动量、待机形态、频谱能量
__SCIFI_COMPASS__.camera           // { phase, x, y, z }
__SCIFI_COMPASS__.core.setParam('pulseSize', 1.5)
__SCIFI_COMPASS__.demo.start()     // 模拟一次会话
__SCIFI_COMPASS__.demo.fire('parallel')
__SCIFI_COMPASS__.setOpacity(0.8)
```

主要参数：`camZoom`、`camIdle`、`camScanSteps`、`pulseSize`、`pulseSpan`、`pulseBars`、`pulseLen`、
`pulseSpeed`、`pulseDecay`、`orbSize`、`orbDrawDur`、`orbPrecess`、`gratingStep`、`gratingFade`、
`feedCps`、`feedGreen`、`bandSolid`、`bandClear`。

---

## 开发

```bash
node scripts/serve.mjs 8766 .          # http://127.0.0.1:8766/test/chord.html?bg=1
node scripts/build-client.mjs          # 由 core/ + src/ 重新生成 client.js
node scripts/check.mjs client.js       # 语法检查
node scripts/test.mjs                  # 事件映射 + bundle 加载注册 + 模拟节奏
node scripts/smoke.mjs 40              # 用假 canvas 跑 40 秒帧
node scripts/orb-test.mjs              # 待机形态淡入淡出 + 星芒时序
node scripts/make-preview.mjs          # 重新生成 docs/preview.svg
```

`test/chord.html` 是模拟舞台：AUTO 开关、速度滑杆，以及 `read / edit / search / tool / stream / reply / parallel` 手动触发。

---

## 许可与署名

**非商业用途免费；商业授权归作者所有。**

- 按 **PolyForm Noncommercial License 1.0.0** 发布——完整正文见 [`LICENSE-POLYFORM.txt`](./LICENSE-POLYFORM.txt)，本项目声明见 [`LICENSE`](./LICENSE)。
- 非商业用途（个人学习、兴趣项目、研究、教学、个人娱乐）可以自由使用、修改与分享。
- 任何商业用途都需要向作者单独取得许可：公司内部或代表公司使用、集成进商业产品或服务、接单或有偿项目、转售、广告推广。联系入口：<https://github.com/hwk1984/dsh-scifi-compass/issues>。
- 灵感来源：
  - 弦图（d3-chord、Circos）
  - 万花尺（内摆线）
  - 黑客帝国终端美学
  - 科幻 HUD 的常见手法：不均匀节奏、加色辉光、镜头推近、边缘刻度
  - 监控摄像机的运动
  - **HALOFLUX**（作者 Ryder191，RYDER CODE / Ms MAIKEBAIs CAT）— <https://github.com/Ryder191/haloflux>

完整声明见 [`NOTICE`](./NOTICE) 与 [`LICENSE`](./LICENSE)。
