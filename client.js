/*!
 * dsh-scifi-compass —— client bundle（**生成物，请勿手改**）
 *
 * 由 scripts/build-client.mjs 从以下源码拼成：
 *   core/chord.js   弦图渲染核心
 *   core/drive.js   会话事件 → 弦的映射
 *   src/glue.js     DSH 集成（shell.overlay / rAF / 会话订阅）
 *
 * 改完源码后执行： node scripts/build-client.mjs
 */
window.__ModuleLoader__.load({
  id: "dsh-scifi-compass",
  factory: (require) => {
    const module = { exports: {} };
    const exports = module.exports;

    const react = require("react");

    // #region core/chord.js
    const chordModule = (function () {
      /*!
       * dsh-scifi-compass —— 弦图核心（core/chord.js）
       *
       * 语义：
       *   圆周 6 段类型弧 = 6 类响应源，弧长随活跃度变化；
       *   一条弦 = 一次"输入 → 输出"的响应关系，从发起方弧生长到响应方弧，
       *   命中瞬间目标弧闪光并记一次拍点，随后淡出。
       *   没有事件时只有弧带与刻度在呼吸，不伪造动作。
       *
       * 著作权：Copyright (c) 2026 hwk1984 · PolyForm Noncommercial 1.0.0
       * 灵感来源见仓库根目录的 NOTICE。
       */

      const TYPES = ['reply', 'read', 'write', 'search', 'tool', 'multi'];

      const TYPE_META = {
        reply: { label: 'MODEL', short: 'REPLY', color: [214, 218, 228] },
        read: { label: 'READ', short: 'READ', color: [152, 224, 207] },
        write: { label: 'WRITE', short: 'WRITE', color: [240, 166, 198] },
        search: { label: 'SEARCH', short: 'SEARCH', color: [196, 184, 246] },
        tool: { label: 'TOOL', short: 'TOOL', color: [214, 208, 236] },
        multi: { label: 'MULTI', short: 'MULTI', color: [255, 226, 168] },
      };

      const TAU = Math.PI * 2;
      const FONT = '"JetBrains Mono", ui-monospace, Consolas, monospace';

      const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
      const lerp = (a, b, t) => a + (b - a) * t;
      /** 缓入缓出三次：起步慢、中段快、收尾慢——"有速度感"的过渡曲线 */
      const easeIO3 = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
      const hash01 = (n) => {
        const s = Math.sin(n * 12.9898) * 43758.5453;
        return s - Math.floor(s);
      };
      const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

      /** 指数逼近的平滑系数（frame-rate 无关） */
      const approach = (dt, k) => 1 - Math.exp(-dt * k);

      /** 三次贝塞尔取点（弦的骨架） */
      function bez(p0, c1, c2, p1, t) {
        const u = 1 - t;
        const a = u * u * u;
        const b = 3 * u * u * t;
        const c = 3 * u * t * t;
        const d = t * t * t;
        return {
          x: a * p0.x + b * c1.x + c * c2.x + d * p1.x,
          y: a * p0.y + b * c1.y + c * c2.y + d * p1.y,
        };
      }

      const DEFAULTS = {
        // 全局手感
        tempo: 1,          // 节拍速度基准（活动时自适应加快，空闲时放慢）
        tempoAdapt: 1,     // 自适应幅度：0 = 恒定 tempo，1 = 完全跟随活动量
        camZoom: 0.85,     // 特写推近幅度（z 最大 1+camZoom；实际受 zLimit 约束）
        camOut: 0.10,      // 拉回时缩到全景之外多少（z = 1-camOut，制造"呼吸感"）
        camPush: 1.0,      // 推近时长（easeInOutCubic）
        camHold: 1.0,      // 特写停留时长（随机浮动）
        camPull: 1.15,     // 拉回时长（easeInOutCubic）
        camIdle: 28,       // 两次特写之间的平均间隔（秒）：约 30s 一次，即每分钟 2 次
        camJitter: 1,      // 随机强度：0 = 节奏固定，1 = 大幅随机
        camPan: 1,         // 平移幅度倍率（1.6 = 镜头横向移动更夸张）
        camScanSteps: 2,   // 落点前多甩几次做"扫描修正"（0 = 一次到位）
        breath: 1,         // 呼吸缩放幅度（±1.2% × breath；0 = 完全静止）
        glow: 0.85,       // 辉光强度
        glowBlur: 6,       // 辉光模糊半径
        tickDensity: 1,    // 圆周刻度密度
        // 内外圈的弧形线段（第 1 步自检层那个旋转弧，作为装饰层）
        orbit: 0.9,        // 弧线段整体强度（0 = 关）
        orbitSpeed: 1,     // 旋转速度倍率
        // 圆心的呼吸辉光与内部弧线（第 1 步自检层中心的观感）
        coreGlow: 0.9,     // 中心辉光强度
        coreArcs: 0.85,    // 内部弧线强度
        // 待机的抽象形态：一次只显示一种万花尺图形，到点随机换成另一种
        orb: 1,            // 强度（0 = 关）
        orbSize: 0.44,     // 花形整体尺度 = 内圈半径 × orbSize
        orbShapeHold: 5,   // 画完之后停留多少秒，再换下一种（随机浮动）
        orbShapeFade: 1.3, // 换形时的交叉淡入淡出时长
        orbDrawDur: 7,     // 画完一张花形需要多少秒（作画过程）
        orbTumble: 1,      // 视角自转速度倍率
        orbPrecess: 0.55,  // 作图平面在球内进动的圈数倍率（越小越平缓，过大容易显得扭曲）
        orbDepth: 1,       // 透视强度（0 = 正交投影）
        orbLimb: 0.28,     // 边缘的柔光（很淡，只是暗示）
        // 长待机时的急促闪烁：一闪 1 秒，隔很久才来一次
        orbFlicker: 1,     // 强度（0 = 关）
        orbFlickerLen: 1,  // 每次持续秒数
        orbFlickerRate: 12, // 闪频（Hz）
        orbFlickerGap: 26, // 两次之间大约隔多少秒
        // 大数据触发的频谱：外圈/内圈各一段窗口，反向扫过，各自独立衰减
        pulseSize: 1.8,    // 触发阈值：单条弦的规模 ≥ 这个值就击发
        pulseSpan: 1.05,   // 窗口宽度（弧度，约 π/3）
        pulseBars: 30,     // 窗口内取样多少根（比环上刻度更密，齿距约 2°）
        pulseLen: 0.45,    // 每根最长多少（× 带厚），另受"不超过内径"的硬上限约束
        pulseSpeed: 1.5,   // 窗口扫过的角速度（rad/s）
        pulseDecay: 1.0,   // 能量衰减时间常数（秒）
        // 弧带上的跑马灯
        marquee: 0.85,     // 强度（0 = 关）
        marqueeSpeed: 0.85, // 角速度（rad/s，顺时针）
        marqueeCount: 2,   // 有几道波在栅格上流动
        gratingStep: 3.2,  // 栅格齿距（度）：越小越细密
        gratingFade: 1.5,  // 每根齿点亮后的衰减速度（越大拖尾越短）
        // 右侧 HUD 滚动信息
        feed: 1,           // 0 = 关
        feedLine: 15,      // 行高（px）
        feedLife: 13,      // 一条信息存活秒数
        feedCps: 26,       // 打字机速度：每秒几个字
        feedWidth: 306,    // 字幕黑条宽度（px）
        feedBars: 1,       // 黑条衬底强度
        feedScan: 1,       // 扫描线强度
        feedGreen: 1,      // 1 = 黑客帝国绿；0 = 原来的冷白
        feedBlockGlow: 1.6, // 方块光标的光晕强度
        // 形态
        radius: 0.29,      // 外半径 = min(W,H) * radius（留出特写推近的余量）
        bandWidth: 0.12,   // 弧带厚度 = 外半径 * bandWidth
        originX: 0.5,
        originY: 0.5,
        arcGap: 0.055,     // 弧与弧之间的空隙（弧度）
        arcMin: 0.30,      // 每段弧的最小弧度
        // 弦
        chordWidth: 1,     // 弦粗细倍率
        chordLife: 2.0,    // 弦命中后存活秒数
        chordDur: 0.26,    // 生长时长
        // 弧带
        labelAlpha: 1,     // 弧带文字亮度
        microAlpha: 1,     // 事件文字亮度
        // 背景
        bgAlpha: 0,        // 0 = 完全透明（挂宿主背景）
        /** 弧带底色：非激活时接近实色（安静的暗底），激活时变透明（让弦和背后的界面透出来） */
        bandSolid: 0.85,   // 非激活（安静）时的底色不透明度
        bandClear: 0.06,   // 激活时的不透明度
      };

      /**
       * 创建弦图。
       * @param {HTMLCanvasElement} canvas
       * @param {{ params?: Partial<typeof DEFAULTS>, maxDpr?: number }} [opts]
       */
      function createChord(canvas, opts = {}) {
        if (!canvas) throw new Error('createChord: canvas required');
        const ctx = canvas.getContext('2d', { alpha: true });
        if (!ctx) throw new Error('createChord: 2d context unavailable');

        const P = { ...DEFAULTS, ...(opts.params || {}) };
        const maxDpr = opts.maxDpr ?? 2;
        const hasFilter = 'filter' in ctx;

        // ---- 尺寸 ----
        let W = 0, H = 0, dpr = 1, cx = 0, cy = 0, Rout = 0, Rin = 0, bandW = 0;
        let glowC = null;
        const GS = 3; // 辉光缓冲降采样

        // ---- 状态 ----
        const weights = {};
        for (const t of TYPES) weights[t] = 1;
        let arcs = [];
        const chords = [];
        /** 闪光目标值（事件写入） */
        const flashes = {};
        /** 闪光显示值（每帧向目标平滑，避免瞬跳） */
        const flashS = {};
        const recent = {};
        const counts = {};
        for (const t of TYPES) {
          flashes[t] = 0;
          flashS[t] = 0;
          recent[t] = [];
          counts[t] = 0;
        }

        // 节拍：不均匀时钟（本项目自有的节奏型，故意不成整数比，避免听感变成节拍器）
        const PATTERN = [0.44, 0.21, 0.63, 0.29, 0.83, 0.27, 0.52, 0.34, 0.71, 0.46];
        let beatT = 0.4, beatI = 0, sinceBeat = 9, beatN = 0, env = 0;
        /** 平滑后的包络：env 每拍会从 0 跳到峰值，直接拿去乘透明度就是"每拍一顿"。 */
        let envS = 0;
        /** 活动量（0..1）：事件推入时抬升、随时间衰减，用来让节拍跟着真实工作量走。 */
        let activity = 0;

        function bumpActivity(amount) {
          activity = Math.min(1, activity + amount);
        }

        const cam = { x: 0, y: 0, z: 1 };
        /**
         * 内外圈弧形线段：12 条，速度两两错开，内外交错。
         * f = 相对弧带厚度的偏移，len = 弧长（弧度），speed = 角速度（带符号表示方向）。
         * 转速与亮度都跟着当前活动量和节拍走，所以"跟随运动"而不是各转各的。
         */
        const ORBIT_SPEEDS = [0.62, -0.41, 0.93, -0.28, 0.47, -0.77, 0.35, -0.95, 0.58, -0.52, 0.81, -0.66];
        const orbits = ORBIT_SPEEDS.map((speed, i) => ({
          inner: i % 2 === 1,
          f: 0.20 + (Math.floor(i / 2) % 3) * 0.20,
          len: 0.34 + 0.22 * (i % 4),
          speed,
          phase: i * 1.73,
          w: 0.7 + 0.3 * (i % 3),
          col: i % 3 === 0 ? [196, 184, 246] : [226, 232, 255],
        }));

        /** 圆心的三条内弧：半径是 Rin 的比例，转速各不相同 */
        const coreArcs = [
          { f: 0.62, len: 1.45, speed: 0.34, phase: 0.7, w: 1.2, col: [226, 232, 255] },
          { f: 0.45, len: 0.95, speed: -0.52, phase: 2.6, w: 0.9, col: [196, 184, 246] },
          { f: 0.29, len: 1.85, speed: 0.21, phase: 4.4, w: 1.5, col: [226, 232, 255] },
        ];

        /** 右侧 HUD 滚动信息：最新一条在底部，旧的逐行上移并淡出 */
        const feed = [];
        /** 待机光团的不透明度：平时 1，一有活动就淡出 */
        let orbAlpha = 1;
        /**
         * 两段独立的频谱窗口：外圈向外、内圈向内；方向相反、起点不同、各自衰减。
         * amp = 当前能量，center = 窗口中心的当前角度。
         */
        const waves = {
          outer: { amp: 0, center: 0, dir: 1 },
          inner: { amp: 0, center: Math.PI, dir: -1 },
        };
        /** 连续待机了多久（秒）：闪烁只在"较长的待机"里出现 */
        let orbIdleT = 0;
        /** 本次闪烁的结束时间；< T 表示没在闪 */
        let orbFlickerEnd = -1;
        /** 下一次闪烁的时间点；0 表示还没排 */
        let orbFlickerNext = 0;
        /** 当前闪烁带来的亮度倍率（只用于调试读数） */
        let orbFlick = 1;
        /** 当前显示的花形索引；-1 = 还没选 */
        let orbShape = -1;
        /** 上一个花形（交叉淡出用）；-1 = 没有 */
        let orbShapePrev = -1;
        /** 换形开始的时间 */
        let orbShapeFadeAt = -1e9;
        /** 当前这张图开始"作画"的时间 */
        let orbShapeStart = 0;
        /** 下次换形的时间 */
        let orbShapeNext = 0;
        /** 跑马灯当前相位（弧度） */
        let marqueePhase = 0;
        /**
         * 光栅每一"齿"的当前亮度（0..1）。
         * 波头扫过某根齿时把它点亮，之后这根齿自己按指数衰减 —— 拖尾是"每根齿逐渐变暗"，
         * 不是空间上画一条亮度坡，所以齿距可以拉得很开也不会有断层感。
         */
        let teeth = new Float32Array(0);
        /**
         * 镜头调度：全景 → 推近到最活跃的那段弧（特写）→ 停留 → 拉回全景 → 再等下一次。
         * 每一段都用 easeInOutCubic 过渡，所以推拉是"加速再减速"，不是线性平移。
         */
        const shot = {
          phase: 'idle', // idle | move | pause | hold | pull
          t: 0,
          // 开局也先安静一段时间，不要一挂上就推镜头
          wait: P.camIdle * (0.6 + 0.4 * hash01(3.3)),
          dur: 0,        // 本次过渡时长（随机）
          step: 0,       // 扫描计划的第几段
          plan: [],      // 扫描计划
          from: { x: 0, y: 0, z: 1 },
          to: { x: 0, y: 0, z: 1 },
        };
        let T = 0;
        let seq = 0;
        let frameCount = 0;
        let disposed = false;
        let lastDt = 0;

        // ---- 几何 ----
        function resize() {
          const r = canvas.getBoundingClientRect();
          W = Math.max(1, r.width);
          H = Math.max(1, r.height);
          dpr = Math.min(window.devicePixelRatio || 1, maxDpr, 2);
          canvas.width = Math.round(W * dpr);
          canvas.height = Math.round(H * dpr);
          cx = W * (P.originX - 0.5);
          cy = H * (P.originY - 0.5);
          Rout = Math.min(W, H) * P.radius;
          bandW = Rout * P.bandWidth;
          Rin = Rout - bandW;
          if (!glowC) glowC = document.createElement('canvas');
          glowC.width = Math.max(1, Math.ceil(W / GS));
          glowC.height = Math.max(1, Math.ceil(H / GS));
          layout();
        }

        /** 按活跃度分配 6 段弧：起始在正上方，顺时针 */
        function layout() {
          const N = TYPES.length;
          const gap = P.arcGap;
          const usable = TAU - gap * N;
          const base = Math.min(P.arcMin, (usable / N) * 0.72);
          const rest = Math.max(0, usable - base * N);
          let total = 0;
          for (const t of TYPES) total += weights[t];
          if (!(total > 0)) total = 1;

          arcs = [];
          let a = -Math.PI / 2 - gap / 2;
          for (const t of TYPES) {
            const span = base + rest * (weights[t] / total);
            arcs.push({ type: t, a0: a, a1: a + span, mid: a + span / 2, span });
            a += span + gap;
          }
        }

        const arcOf = (type) => arcs.find((x) => x.type === type) || arcs[0];
        const pt = (a, r) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });

        /** 在弧内取一个带抖动的角度，避免并行弦完全重叠 */
        function angleIn(arc, seed) {
          const pad = arc.span * 0.12;
          return arc.a0 + pad + (arc.span - pad * 2) * hash01(seed);
        }

        // ---- 节拍 ----
        function updateBeat(dt) {
          // 活动量慢衰减：约 1.3s 半衰，事件停下后节拍自然放慢
          activity *= Math.exp(-dt * 0.55);
          beatT -= dt;
          sinceBeat += dt;
          if (beatT <= 0) {
            // 空闲 0.45×，繁忙 1.30× —— 节奏由真实工作量决定，不是固定装饰
            const tempoEff = P.tempo * (1 + P.tempoAdapt * (0.45 + 0.85 * activity - 1));
            beatT += PATTERN[beatI++ % PATTERN.length] * 0.92 / Math.max(0.2, tempoEff);
            sinceBeat = 0;
            beatN++;
            // 拍点只驱动弧带亮度与刻度微动，不制造假事件
            for (const t of TYPES) if (hash01(beatN + t.length) > 0.72) flashes[t] = Math.max(flashes[t], 0.18);
          }
          env = Math.exp(-sinceBeat * 3.2);
          // 起音快、落音慢的非对称平滑：消除"每拍从 0 硬跳到 1"造成的顿感
          envS += (env - envS) * approach(dt, env > envS ? 24 : 6);
        }

        // ---- 权重衰减 ----
        function updateWeights(dt) {
          const k = 1 - Math.exp(-dt * 0.55);
          for (const t of TYPES) weights[t] += (1 - weights[t]) * k;
          layout();
        }

        // ---- 事件 ----
        /**
         * 推入一次响应关系。
         * @param {{from: string, to: string, size?: number, label?: string}} ev
         */
        function push(ev) {
          if (!ev) return;
          const from = TYPES.includes(ev.from) ? ev.from : 'tool';
          const to = TYPES.includes(ev.to) ? ev.to : 'reply';
          const size = clamp(Number(ev.size) || 1, 0.2, 20);
          seq++;

          // 规模够大 → 击发一次环上的脉冲波
          if (size >= P.pulseSize) triggerPulse(size);

          chords.push({
            from,
            to,
            size,
            label: String(ev.label || ''),
            seed: seq + hash01(seq * 7.13) * 10,
            t: 0,
            // 生长快、尾巴长：短促的"射出去"，再慢慢消散，整体才有句子感而不是均匀毛毛雨
            dur: Math.max(0.12, P.chordDur * (0.85 + hash01(seq) * 0.4)),
            hit: false,
            life: 0,
            max: Math.max(0.5, P.chordLife * (0.8 + hash01(seq * 3.1) * 0.5)),
          });
          if (chords.length > 220) chords.shift();

          bumpActivity(0.18 + 0.05 * Math.min(4, size));

          weights[from] = Math.min(6, weights[from] + 0.30 * size);
          weights[to] = Math.min(6, weights[to] + 0.22 * size);
          counts[from]++;
          counts[to]++;

          if (ev.label) {
            const list = recent[from];
            list.unshift({ text: String(ev.label).slice(0, 60), age: 0 });
            if (list.length > 3) list.length = 3;
          }

          pushFeed(ev.label, from, to);
        }

        /** 并行批量：一个来源同时射向多个目标（多类工具的扇形） */
        function pushBatch(list) {
          if (!Array.isArray(list)) return;
          for (const ev of list) push(ev);
          // 一次并发多个工具本身就是"大数据"，额外补一记脉冲
          if (list.length >= 3) triggerPulse(2.2);
        }

        // ---- 右侧 HUD 滚动信息 ----
        /** 每次出弦往信息流里压一行；没有标签就用类型名兜底 */
        function pushFeed(label, from, to) {
          if (P.feed <= 0) return;
          const meta = TYPE_META[to] || TYPE_META.reply;
          const src = TYPE_META[from] || TYPE_META.tool;
          const text = String(label || '').trim() || `${src.short} → ${meta.short}`;
          feed.unshift({ text: text.slice(0, 64), type: to, born: T, y: null });
          if (feed.length > 12) feed.length = 12;
        }

        function updateFeed(dt) {
          if (P.feed <= 0) {
            if (feed.length) feed.length = 0;
            return;
          }
          const bottom = H / 2 + Rout * 0.55;
          for (let i = 0; i < feed.length; i++) {
            const item = feed[i];
            const target = bottom - i * P.feedLine;
            if (item.y === null) item.y = target + P.feedLine * 2;
            item.y += (target - item.y) * approach(dt, 9);
          }
          while (feed.length && T - feed[feed.length - 1].born > P.feedLife) feed.pop();
        }

        // ---- 更新 ----
        function updateChords(dt) {
          for (let i = chords.length - 1; i >= 0; i--) {
            const c = chords[i];
            if (c.t < 1) {
              c.t = Math.min(1, c.t + dt / c.dur);
              if (c.t >= 1 && !c.hit) {
                c.hit = true;
                flashes[c.to] = Math.min(1.4, flashes[c.to] + 0.55 + 0.25 * Math.min(1, c.size / 3));
              }
            } else {
              c.life += dt;
              if (c.life > c.max) chords.splice(i, 1);
            }
          }
          // 闪光：目标值衰减，显示值向目标平滑（起音快 18、落音慢 5），避免瞬跳
          for (const t of TYPES) {
            flashes[t] *= Math.exp(-dt * 2.4);
            flashS[t] += (flashes[t] - flashS[t]) * approach(dt, flashes[t] > flashS[t] ? 18 : 5);
            if (flashS[t] < 0.001) flashS[t] = 0;
          }
          for (const t of TYPES) for (const r of recent[t]) r.age += dt;
        }

        /**
         * 缩放上限：**允许特写时整圈溢出画面**（最多溢出到 1.16 倍画幅）。
         * 之前按"整圈必须完全在画面内"算，半径一撑就只有 1.1×，特写根本推不动；
         * 这是背景层，边缘裁掉一点反而更像电影镜头。
         */
        function zLimit() {
          return Math.max(1, Math.min(1.95, (Math.min(W, H) * 0.58) / (Rout + bandW)));
        }

        /**
         * 把相机目标限制在合理范围内（z 允许小于 1：拉远到全景之外）。
         * 平移量按"放大后的环有多大"给，而不是要求整圈留在画面里——
         * 之前按整圈不出画算，推近到 1.8× 时纵向限位直接变成 0，镜头就几乎不动了。
         */
        function clampCam(c) {
          const z = clamp(c.z, 0.5, zLimit());
          const outer = (Rout + bandW) * z;
          const maxX = Math.max(0, Math.min(W * 0.34, outer * 0.70));
          const maxY = Math.max(0, Math.min(H * 0.26, outer * 0.62));
          return { x: clamp(c.x, -maxX, maxX), y: clamp(c.y, -maxY, maxY), z };
        }

        /**
         * 下一次特写对准谁：最活跃的那段弧 + 随机噪声。
         * 纯"取最大"会让每次都特写同一段弧（通常是 MODEL），加噪声后特写对象会跳。
         */
        function pickShot() {
          let best = arcs[0], bestScore = -1;
          for (const arc of arcs) {
            const jitter = 1 + P.camJitter * 0.4 * (hash01(seq * 13.7 + arc.span * 91) - 0.5);
            const score = weights[arc.type] * jitter;
            if (score > bestScore) { bestScore = score; best = arc; }
          }
          const act = clamp((bestScore - 1) / 2.4, 0, 1);
          // 倍率本身也随机：同一段弧不会每次都推到同样的近处
          const zNoise = 1 + P.camJitter * 0.22 * (hash01(seq * 3.7) - 0.5);
          const zWant = (1 + P.camZoom * (0.55 + 0.45 * act)) * zNoise;
          const z = clamp(zWant, 1.02, zLimit());
          // 平移量跟着实际能推到的倍数走：推得越近，视线越往那段弧靠
          const span = clamp((z - 1) / Math.max(0.001, P.camZoom), 0, 1);
          const dist = Rin * 1.45 * span * P.camPan;
          const ang = best.mid + P.camJitter * 0.14 * (hash01(seq * 5.1) - 0.5);
          // 额外的横向摆动：正上/正下的弧本身没有左右分量，加一点左右才看得出镜头在移
          const sway = Math.sin(T * 0.13 + seq * 0.7) * Rin * 0.30 * span * P.camPan;
          return clampCam({ x: Math.cos(ang) * dist + sway, y: Math.sin(ang) * dist, z });
        }

        /**
         * 把一次特写拆成"扫描式"的若干段：
         *   第一次大幅甩向目标（吃掉大部分缩放）→ 短暂停 → 小幅修正 → 再停 …… → 精确落点。
         * 每一段都是一次 easeInOutCubic，中间有停顿，所以看起来是"在侦察、在瞄准"，
         * 而不是一路平滑地飘过去。缩放跟着同一段进度走，天然和位移同步。
         */
        function buildShotPlan() {
          const target = pickShot();
          const start = { x: cam.x, y: cam.y, z: cam.z };
          const corrections = Math.max(0, Math.round(P.camScanSteps));
          const total = corrections + 1;
          const dx = target.x - start.x;
          const dy = target.y - start.y;
          const len = Math.hypot(dx, dy) || 1;
          const px = -dy / len;   // 垂直于位移方向的横向单位向量
          const py = dx / len;

          const steps = [];
          for (let i = 1; i <= total; i++) {
            const last = i === total;
            // 第一次就吃掉 70%，之后每次收拢剩下的：dart → dart → 落定
            const k = last ? 1 : clamp(0.70 + 0.20 * ((i - 1) / Math.max(1, total - 1)), 0, 0.95);
            // 越靠后的修正横向偏移越小，像瞄准时的手抖
            const wobble = last ? 0 : (1 - k) * Rin * 0.35 * P.camJitter * (hash01(seq * 7.3 + i * 3.1) - 0.5) * 2;
            steps.push({
              to: clampCam({
                x: lerp(start.x, target.x, k) + px * wobble,
                y: lerp(start.y, target.y, k) + py * wobble,
                z: lerp(start.z, target.z, k),
              }),
              dur: Math.max(0.16, (last ? 0.24 : 0.30) * P.camPush * (1 + P.camJitter * 0.45 * (hash01(seq * 13.7 + i) - 0.5))),
              hold: last ? 0 : 0.10 + 0.16 * P.camJitter * hash01(seq * 17.3 + i),
            });
          }
          return steps;
        }

        function startMove(step) {
          shot.from = { x: cam.x, y: cam.y, z: cam.z };
          shot.to = step.to;
          shot.dur = step.dur;
          shot.phase = 'move';
          shot.t = 0;
        }

        /**
         * 镜头状态机：idle → (move → pause) × N → move(落点) → hold → pull → idle。
         * 所有过渡都是 easeInOutCubic，时长与停顿都带随机。
         */
        function updateCamera(dt) {
          if (P.camZoom <= 0) {
            cam.x = 0; cam.y = 0; cam.z = 1;
            shot.phase = 'idle';
            return;
          }
          shot.t += dt;

          if (shot.phase === 'idle') {
            if (shot.t >= shot.wait && activity > 0.1 && arcs.length > 0) {
              shot.plan = buildShotPlan();
              shot.step = 0;
              startMove(shot.plan[0]);
            }
            return;
          }

          if (shot.phase === 'move' || shot.phase === 'pull') {
            const dur = Math.max(0.12, shot.dur);
            const k = easeIO3(clamp(shot.t / dur, 0, 1));
            cam.x = lerp(shot.from.x, shot.to.x, k);
            cam.y = lerp(shot.from.y, shot.to.y, k);
            cam.z = lerp(shot.from.z, shot.to.z, k);
            if (shot.t >= dur) {
              cam.x = shot.to.x; cam.y = shot.to.y; cam.z = shot.to.z;
              shot.t = 0;
              if (shot.phase === 'pull') {
                shot.phase = 'idle';
                // 平均 camIdle 秒一次，随机 0.6×–1.4×：平时只是常态动画，偶尔才扫一次
                shot.wait = P.camIdle * (0.6 + 0.8 * P.camJitter * hash01(seq * 11.3));
              } else if (shot.step === shot.plan.length - 1) {
                shot.phase = 'hold';
                shot.wait = P.camHold * (0.6 + 1.1 * P.camJitter * hash01(seq * 9.1));
              } else {
                shot.phase = 'pause';
                shot.wait = shot.plan[shot.step].hold;
              }
            }
            return;
          }

          if (shot.phase === 'pause') {
            if (shot.t >= shot.wait) {
              shot.step++;
              startMove(shot.plan[shot.step]);
            }
            return;
          }

          // hold：特写停留结束后拉回并缩到全景之外
          if (shot.t >= shot.wait) {
            shot.from = { x: cam.x, y: cam.y, z: cam.z };
            shot.to = { x: 0, y: 0, z: 1 - P.camOut };
            shot.phase = 'pull';
            shot.dur = P.camPull * (1 + P.camJitter * 0.5 * (hash01(seq * 17.3) - 0.5));
            shot.t = 0;
          }
        }

        /** 呼吸缩放：周期 ~30s、幅度 ±1.2%，只在有 breath 时生效。 */
        function breathScale() {
          return 1 + 0.012 * P.breath * Math.sin(T * 0.21);
        }

        function camT(c, d) {
          const s = cam.z * breathScale();
          c.setTransform(d * s, 0, 0, d * s, d * (W / 2 - cam.x * s), d * (H / 2 - cam.y * s));
        }

        /**
         * 待机的"智能形态"：一群无限符号（∞）穿过同一个球心，法线在球面上均匀分布。
         *
         * 每条 ∞ 都在一个过球心的平面上（不是贴在球面上），所以它们填满整个球体内部；
         * 各条的尺度、平面自转、渐隐相位都不同。外缘叠起来正好勾出一个球形轮廓，
         * 再配一圈很淡的"大气边缘"辉光（limb），就是 cosmo 的意味。
         */
        function updateOrb(dt) {
          if (P.orb <= 0) { orbAlpha = 0; return; }
          const target = activity < 0.08 ? 1 : 0;
          // 淡出快（0.6s 左右）、淡入慢（1.4s 左右）
          orbAlpha += (target - orbAlpha) * approach(dt, target > orbAlpha ? 0.7 : 2.2);
          if (orbAlpha < 0.002) orbAlpha = 0;

          // —— 长待机时的急促闪烁：静止够久之后，偶尔闪 1 秒 ——
          if (target === 1) {
            orbIdleT += dt;

            // —— 花形随机轮换：一次只画一种，画完停留片刻再换 ——
            if (orbShape < 0) {
              orbShape = Math.floor(hash01(orbIdleT * 1.7 + 3.1) * 3) % 3;
              orbShapePrev = -1;
              orbShapeStart = T;
              orbShapeNext = T + P.orbDrawDur + P.orbShapeHold * (0.6 + 0.8 * hash01(T * 2.3 + 0.4));
            } else if (T >= orbShapeNext) {
              const prev = orbShape;
              let next = Math.floor(hash01(T * 5.7 + 9.1) * 3) % 3;
              if (next === prev) next = (next + 1) % 3;
              orbShapePrev = prev;
              orbShape = next;
              orbShapeFadeAt = T;
              orbShapeStart = T;
              orbShapeNext = T + P.orbDrawDur + P.orbShapeHold * (0.6 + 0.8 * hash01(T * 2.3 + 0.4));
            }

            if (P.orbFlicker > 0 && orbIdleT > 6) {
              if (orbFlickerNext === 0) {
                orbFlickerNext = T + P.orbFlickerGap * (0.6 + 0.8 * hash01(T * 3.1 + 0.7));
              }
              if (T >= orbFlickerNext && T >= orbFlickerEnd) {
                orbFlickerEnd = T + Math.max(0.2, P.orbFlickerLen);
                orbFlickerNext = orbFlickerEnd + P.orbFlickerGap * (0.55 + 0.9 * hash01(orbFlickerEnd * 7.7));
              }
            }
          } else {
            orbIdleT = 0;
            orbFlickerNext = 0;
            orbFlickerEnd = -1;
            orbFlick = 1;
            orbShape = -1;
            orbShapePrev = -1;
            orbShapeNext = 0;
          }
        }

        /** 球体边缘的柔光：一圈很淡的环，勾出球的轮廓，不画实线 */
        function drawLimb(c, R, alpha) {
          const inner = R * 0.70;
          const outer = R * 1.14;
          const g = c.createRadialGradient(0, 0, inner, 0, 0, outer);
          g.addColorStop(0, 'rgba(120,140,255,0)');
          g.addColorStop(0.52, `rgba(146,166,255,${(0.05 * alpha).toFixed(3)})`);
          g.addColorStop(0.78, `rgba(188,200,255,${(0.13 * alpha).toFixed(3)})`);
          g.addColorStop(1, 'rgba(120,140,255,0)');
          c.fillStyle = g;
          c.beginPath();
          c.arc(0, 0, outer, 0, TAU);
          c.fill();
        }

        /**
         * 万花尺（内摆线 hypotrochoid）：x = (R−r)cos t + d·cos((R−r)/r·t)，y 同理。
         * 三组不同齿比与笔距，画出来的是三种完全不同的花形。
         */
        const SPIRO_SHAPES = [
          { R: 11, r: 5, d: 6.0, scale: 0.98, spin: 0.10 },
          { R: 9, r: 4, d: 7.5, scale: 0.82, spin: -0.075 },
          { R: 13, r: 6, d: 4.2, scale: 0.66, spin: 0.13 },
        ];
        const spiroCache = [];
        const GOLDEN_ANGLE = 2.399963229728653;
        const basisCache = new Map();
        const worldGrids = [];
        /** 固定的采样网格点数：一落笔就不再变，这是"不抽搐"的根本 */
        const GRID_K = 480;
        /** 轨迹投影的复用缓冲区（每帧几百个点，避免逐帧分配） */
        const orbBuf = new Float32Array((GRID_K + 8) * 3);

        /**
         * 预先把整条轨迹在世界空间里的点算好（归一化到单位球）。
         * 缓存的是"世界坐标"，不是屏幕坐标——视角每帧在转，投影必须每帧重算；
         * 但形状本身固定，所以已画部分不会随进度漂移。
         */
        function worldGrid(idx) {
          const cached = worldGrids[idx];
          if (cached) return cached;
          const shape = SPIRO_SHAPES[idx];
          const g = gcdOf(shape.R, shape.r) || 1;
          const turns = shape.r / g;
          const k = (shape.R - shape.r) / shape.r;
          const maxR = Math.abs(shape.R - shape.r) + Math.abs(shape.d) || 1;
          const arr = new Float32Array((GRID_K + 1) * 3);
          for (let j = 0; j <= GRID_K; j++) {
            const u = j / GRID_K;
            const t = u * TAU * turns;
            const x2 = ((shape.R - shape.r) * Math.cos(t) + shape.d * Math.cos(k * t)) / maxR;
            const y2 = ((shape.R - shape.r) * Math.sin(t) - shape.d * Math.sin(k * t)) / maxR;
            const basis = planeBasisAt(idx, u);
            const sp = u * 2.4 + idx * 1.3;
            const c2 = Math.cos(sp), s2 = Math.sin(sp);
            const rx = x2 * c2 - y2 * s2;
            const ry = x2 * s2 + y2 * c2;
            arr[j * 3] = basis.ux * rx + basis.vx * ry;
            arr[j * 3 + 1] = basis.uy * rx + basis.vy * ry;
            arr[j * 3 + 2] = basis.uz * rx + basis.vz * ry;
          }
          worldGrids[idx] = arr;
          return arr;
        }

        /**
         * 某一作画进度对应的作图平面。
         *
         * 不再"随时间随机漂移"——那会让轨迹绞成一团乱麻。这里让法线沿一条**球面螺旋**
         * 从北极走到南极：纬度随进度线性下降，经度绕若干圈。于是作图平面在整个作画过程中
         * 均匀地扫过所有方向，画出来的三维轨迹就会比较均匀地铺在球体内。
         *
         * @param {number} index 花形索引
         * @param {number} u 作画进度 0..1
         */
        function planeBasisAt(index, u) {
          const key = index * 100000 + Math.round(clamp(u, 0, 1) * 600);
          const hit = basisCache.get(key);
          if (hit) return hit;

          const pre = clamp(P.orbPrecess, 0, 3);
          const spiral = 3.5 * pre;                     // 绕几圈
          const t = clamp(u, 0, 1);
          const ny = 1 - 2 * t;                          // 北极 → 南极
          const ringR = Math.sqrt(Math.max(0, 1 - ny * ny));
          const ang = TAU * spiral * t + index * 2.11;
          const nx = Math.cos(ang) * ringR;
          const nz = Math.sin(ang) * ringR;

          // 该法线所在平面的正交基
          let ux, uy, uz;
          if (Math.abs(ny) > 0.9) { ux = 0; uy = -nz; uz = ny; }
          else { ux = nz; uy = 0; uz = -nx; }
          const ul = Math.hypot(ux, uy, uz) || 1;
          ux /= ul; uy /= ul; uz /= ul;
          let vx = ny * uz - nz * uy;
          let vy = nz * ux - nx * uz;
          let vz = nx * uy - ny * ux;
          const vl = Math.hypot(vx, vy, vz) || 1;
          vx /= vl; vy /= vl; vz /= vl;

          const basis = { ux, uy, uz, vx, vy, vz };
          if (basisCache.size > 6000) basisCache.clear();
          basisCache.set(key, basis);
          return basis;
        }

        function gcdOf(a, b) { return b === 0 ? a : gcdOf(b, a % b); }

        /** 生成（并缓存）第 index 个花形的归一化点列 */
        function spiroPoints(index) {
          const cached = spiroCache[index];
          if (cached) return cached;
          const shape = SPIRO_SHAPES[index % SPIRO_SHAPES.length];
          const g = gcdOf(shape.R, shape.r) || 1;
          const turns = shape.r / g;                       // 闭合需要的圈数
          const k = (shape.R - shape.r) / shape.r;
          const maxR = Math.abs(shape.R - shape.r) + Math.abs(shape.d) || 1;
          const count = Math.max(240, Math.round(140 * turns));
          const pts = [];
          for (let i = 0; i < count; i++) {
            const t = (i / count) * TAU * turns;
            pts.push([
              ((shape.R - shape.r) * Math.cos(t) + shape.d * Math.cos(k * t)) / maxR,
              ((shape.R - shape.r) * Math.sin(t) - shape.d * Math.sin(k * t)) / maxR,
            ]);
          }
          spiroCache[index] = pts;
          return pts;
        }

        /** 中心的星芒：四道细光束 + 一个亮点，只在长待机的闪烁窗口里出现 */
        function drawStar(c, R, alpha, glowPass) {
          const len = R * (0.26 + 0.03 * Math.sin(T * 7.3));   // 比中心点大一点，不长
          const core = R * 0.075;
          const a = clamp(alpha, 0, 1) * (glowPass ? 0.7 : 1);

          // 四道光束
          for (let k = 0; k < 4; k++) {
            const ang = (k * Math.PI) / 2 + T * 0.12;
            const ca = Math.cos(ang);
            const sa = Math.sin(ang);
            const g = c.createLinearGradient(-ca * len, -sa * len, ca * len, sa * len);
            g.addColorStop(0, 'rgba(198,212,255,0)');
            g.addColorStop(0.5, `rgba(242,246,255,${(0.60 * a).toFixed(3)})`);
            g.addColorStop(1, 'rgba(198,212,255,0)');
            c.strokeStyle = g;
            c.lineWidth = Math.max(0.8, core * 0.55);
            c.lineCap = 'round';
            c.beginPath();
            c.moveTo(-ca * len, -sa * len);
            c.lineTo(ca * len, sa * len);
            c.stroke();
          }

          // 中心亮点
          const halo = c.createRadialGradient(0, 0, 0, 0, 0, core * 2.1);
          halo.addColorStop(0, `rgba(255,255,255,${(0.95 * a).toFixed(3)})`);
          halo.addColorStop(0.45, `rgba(198,212,255,${(0.35 * a).toFixed(3)})`);
          halo.addColorStop(1, 'rgba(170,185,255,0)');
          c.fillStyle = halo;
          c.beginPath();
          c.arc(0, 0, core * 2.1, 0, TAU);
          c.fill();
        }

        /** 用中点二次贝塞尔把折线磨成光滑曲线（B-spline 那种观感，代价极低） */
        function traceSmoothPath(c, q) {
          const n = q.length;
          if (n === 0) return;
          c.moveTo(q[0][0], q[0][1]);
          if (n === 1) return;
          if (n === 2) { c.lineTo(q[1][0], q[1][1]); return; }
          for (let i = 1; i < n - 1; i++) {
            const mx = (q[i][0] + q[i + 1][0]) * 0.5;
            const my = (q[i][1] + q[i + 1][1]) * 0.5;
            c.quadraticCurveTo(q[i][0], q[i][1], mx, my);
          }
          c.lineTo(q[n - 1][0], q[n - 1][1]);
        }

        /**
         * 同样的平滑路径，但读的是扁平缓冲区 [x,y,z, x,y,z, …]。
         * 轨迹有几百个点、每帧都要用，用共享 Float32Array 可以完全避免逐帧分配。
         */
        function traceSmoothPathF(c, b, n) {
          if (n === 0) return;
          c.moveTo(b[0], b[1]);
          if (n === 1) return;
          if (n === 2) { c.lineTo(b[3], b[4]); return; }
          for (let i = 1; i < n - 1; i++) {
            const o = i * 3;
            const mx = (b[o] + b[o + 3]) * 0.5;
            const my = (b[o + 1] + b[o + 4]) * 0.5;
            c.quadraticCurveTo(b[o], b[o + 1], mx, my);
          }
          const last = (n - 1) * 3;
          c.lineTo(b[last], b[last + 1]);
        }

        function drawOrb(c, glowPass) {
          if (P.orb <= 0 || orbAlpha <= 0.01) return;
          const R = Rin * P.orbSize;
          const a = orbAlpha * P.orb * (glowPass ? 0.55 : 1);
          const depth = clamp(P.orbDepth, 0, 1);
          const tumble = clamp(P.orbTumble, 0, 2);
          const CAM = 3.4;

          // 闪烁只作用在中心的星芒上，不影响花形
          let starA = 0;
          if (T < orbFlickerEnd) {
            const step = Math.floor(T * Math.max(1, P.orbFlickerRate));
            const bright = hash01(step * 12.9898 + 0.31) > 0.42;
            const tail = clamp((orbFlickerEnd - T) / 0.12, 0, 1);
            starA = (bright ? 1 : 0.12) * clamp(P.orbFlicker, 0, 2) * tail;
          }
          orbFlick = starA;
          if (starA > 0.02) drawStar(c, R, starA, glowPass);

          // 整颗球缓慢自转 + 轻微俯仰摆动
          const yaw = T * 0.11 * tumble;
          const pitch = Math.sin(T * 0.07) * 0.42 * tumble;
          const cyw = Math.cos(yaw), syw = Math.sin(yaw);
          const cpi = Math.cos(pitch), spi = Math.sin(pitch);

          if (P.orbLimb > 0) drawLimb(c, R, P.orbLimb * orbAlpha * P.orb * (glowPass ? 0.8 : 1));

          // 只在"当前正在画的花形"和"正在淡出的上一花形"之间做交叉过渡
          const layers = [];
          const fadeP = clamp((T - orbShapeFadeAt) / Math.max(0.2, P.orbShapeFade), 0, 1);
          const drawP = clamp((T - orbShapeStart) / Math.max(0.3, P.orbDrawDur), 0, 1);
          if (orbShapePrev >= 0 && fadeP < 1) {
            layers.push({ idx: orbShapePrev, w: 1 - fadeP, p: 1 });
          }
          if (orbShape >= 0) {
            layers.push({ idx: orbShape, w: orbShapePrev >= 0 ? fadeP : 1, p: drawP });
          }
          if (layers.length === 0) return;

          for (const layer of layers) {
            const idx = layer.idx % SPIRO_SHAPES.length;
            const shape = SPIRO_SHAPES[idx];
            const scale = R * shape.scale;
            const wave = 0.5 + 0.5 * Math.sin(T * 0.55 - idx * 1.3);
            const fade = 0.42 + 0.58 * wave * wave;
            const base = clamp(a * 0.46 * fade * layer.w, 0, 1);
            if (base <= 0.012) continue;

            const spinOf = (u) => u * 2.4 + idx * 1.3;

            /**
             * 世界坐标（已含平面与自转）→ 屏幕。
             * 只做视角旋转、透视、缩放，不再改形状。
             */
            const projectWorld = (x3, y3, z3) => {
              const x1 = x3 * cyw + z3 * syw;
              const z1 = -x3 * syw + z3 * cyw;
              const y2w = y3 * cpi - z1 * spi;
              const z2 = y3 * spi + z1 * cpi;
              const f = lerp(1, CAM / Math.max(0.4, CAM - z2), depth);
              return [x1 * scale * f, y2w * scale * f, z2];
            };

            /** 同 projectWorld，但把结果写进共享缓冲区，返回 z 以便算平均深度 */
            const projectInto = (out, o, x3, y3, z3) => {
              const x1 = x3 * cyw + z3 * syw;
              const z1 = -x3 * syw + z3 * cyw;
              const y2w = y3 * cpi - z1 * spi;
              const z2 = y3 * spi + z1 * cpi;
              const f = lerp(1, CAM / Math.max(0.4, CAM - z2), depth);
              out[o] = x1 * scale * f;
              out[o + 1] = y2w * scale * f;
              return z2;
            };

            /** 当前进度所在平面里的局部坐标 → 屏幕（外圈/滚圆/笔臂用） */
            const projectLocal = (u, x2, y2) => {
              const basis = planeBasisAt(idx, u);
              const sp = spinOf(u);
              const c2 = Math.cos(sp), s2 = Math.sin(sp);
              const rx = x2 * c2 - y2 * s2;
              const ry = x2 * s2 + y2 * c2;
              return projectWorld(
                basis.ux * rx + basis.vx * ry,
                basis.uy * rx + basis.vy * ry,
                basis.uz * rx + basis.vz * ry,
              );
            };

            const g = gcdOf(shape.R, shape.r) || 1;
            const turns = shape.r / g;
            const k = (shape.R - shape.r) / shape.r;
            const maxR = Math.abs(shape.R - shape.r) + Math.abs(shape.d) || 1;

            // ① 固定的外圈：当前进度所在平面里的齿轮环
            const Rfix = shape.R / maxR;
            c.beginPath();
            for (let j = 0; j <= 96; j++) {
              const th2 = (j / 96) * TAU;
              const q = projectLocal(layer.p, Math.cos(th2) * Rfix, Math.sin(th2) * Rfix);
              if (j === 0) c.moveTo(q[0], q[1]);
              else c.lineTo(q[0], q[1]);
            }
            c.strokeStyle = rgba([150, 165, 225], clamp(base * 0.30, 0, 1));
            c.lineWidth = glowPass ? 1.6 : 0.7;
            c.stroke();

            // ② 轨迹：固定网格前缀 + 精确笔尖；屏幕坐标写进复用的缓冲区，避免每帧分配
            const grid = worldGrid(idx);
            const upto = Math.min(GRID_K, Math.floor(layer.p * GRID_K));
            // 辉光层模糊后看不出细节，隔点取样即可，省掉近一半投影
            const stride = glowPass ? 2 : 1;
            const buf = orbBuf;
            let n = 0;
            let zSum = 0;
            for (let j = 0; j <= upto; j += stride) {
              zSum += projectInto(buf, n * 3, grid[j * 3], grid[j * 3 + 1], grid[j * 3 + 2]);
              n++;
            }
            // 笔尖的精确位置：停在最后一格与当前进度之间，保证连续滑动而不是跳格
            if (layer.p < 1 && layer.p > 0) {
              const t = layer.p * TAU * turns;
              const x2 = ((shape.R - shape.r) * Math.cos(t) + shape.d * Math.cos(k * t)) / maxR;
              const y2 = ((shape.R - shape.r) * Math.sin(t) - shape.d * Math.sin(k * t)) / maxR;
              const q = projectLocal(layer.p, x2, y2);
              zSum += q[2];
              buf[n * 3] = q[0];
              buf[n * 3 + 1] = q[1];
              n++;
            }
            if (n < 2) continue;

            c.beginPath();
            traceSmoothPathF(c, buf, n);
            const near = clamp(0.42 + 0.58 * ((zSum / n + 0.9) / 1.8), 0, 1);
            c.strokeStyle = rgba(glowPass ? [176, 190, 255] : [234, 240, 255], clamp(base * 0.95 * near, 0, 1));
            c.lineWidth = (glowPass ? 2.4 : 1.1) * (0.7 + 0.55 * near);
            c.lineJoin = 'round';
            c.stroke();

            // ③ 还在画的时候：滚动内圆 + 笔臂 + 笔尖（都在当前进度所在的平面上）
            if (layer.p > 0.002 && layer.p < 0.999) {
              const t = layer.p * TAU * turns;
              const cx2 = ((shape.R - shape.r) * Math.cos(t)) / maxR;
              const cy2 = ((shape.R - shape.r) * Math.sin(t)) / maxR;
              const pen2x = cx2 + (shape.d * Math.cos(k * t)) / maxR;
              const pen2y = cy2 - (shape.d * Math.sin(k * t)) / maxR;
              const Rroll = shape.r / maxR;

              // 滚动圆
              c.beginPath();
              for (let j = 0; j <= 64; j++) {
                const th2 = (j / 64) * TAU;
                const q = projectLocal(layer.p, cx2 + Math.cos(th2) * Rroll, cy2 + Math.sin(th2) * Rroll);
                if (j === 0) c.moveTo(q[0], q[1]);
                else c.lineTo(q[0], q[1]);
              }
              c.strokeStyle = rgba([170, 200, 255], clamp(base * 0.55, 0, 1));
              c.lineWidth = glowPass ? 1.8 : 0.8;
              c.stroke();

              // 笔臂
              const arm0 = projectLocal(layer.p, cx2, cy2);
              const arm1 = projectLocal(layer.p, pen2x, pen2y);
              c.beginPath();
              c.moveTo(arm0[0], arm0[1]);
              c.lineTo(arm1[0], arm1[1]);
              c.strokeStyle = rgba([196, 214, 255], clamp(base * 0.45, 0, 1));
              c.lineWidth = glowPass ? 1.6 : 0.7;
              c.stroke();

              // 笔尖亮点
              c.beginPath();
              c.arc(arm1[0], arm1[1], glowPass ? 3.2 : 1.9, 0, TAU);
              c.fillStyle = `rgba(240,246,255,${clamp(base * 1.1, 0, 1).toFixed(3)})`;
              c.fill();
            }
          }
        }

        // ---- 脉冲频谱（大数据触发） ----
        /** 击发一次：外圈与内圈各自从不同的起点出发，方向相反 */
        function triggerPulse(strength) {
          const amount = clamp(0.45 + strength * 0.25, 0.3, 1.2);
          waves.outer.amp = Math.min(1.6, waves.outer.amp + amount);
          waves.inner.amp = Math.min(1.6, waves.inner.amp + amount);
          // 起点每次都不一样：外圈从上半随机，内圈从下半随机，保证两者不同步
          waves.outer.center = -Math.PI * 0.5 + (hash01(T * 3.7 + seq) - 0.5) * 2.2;
          waves.inner.center = Math.PI * 0.5 + (hash01(T * 7.1 + seq * 2.3) - 0.5) * 2.2;
        }

        function updateWave(dt) {
          for (const key of ['outer', 'inner']) {
            const w = waves[key];
            if (w.amp <= 0) continue;
            w.center += dt * P.pulseSpeed * w.dir;
            // 能量指数衰减
            w.amp *= Math.exp(-dt / Math.max(0.15, P.pulseDecay));
            if (w.amp < 0.002) w.amp = 0;
          }
        }

        /** 某角度落在哪一段弧上（用于给频谱柱取所属颜色） */
        function typeAtAngle(angle) {
          const a = ((angle % TAU) + TAU) % TAU;
          for (const arc of arcs) {
            const a0 = ((arc.a0 % TAU) + TAU) % TAU;
            const a1 = ((arc.a1 % TAU) + TAU) % TAU;
            const inside = a0 <= a1 ? (a >= a0 && a <= a1) : (a >= a0 || a <= a1);
            if (inside) return arc.type;
          }
          return null;
        }

        /**
         * 画两段窗口里的取样柱。
         * 每根柱子只在窗口内出现，长度 = 窗口包络 × 频谱起伏 × 当前能量，能量衰减后自然缩回。
         */
        function drawSpectrum(c, glowPass) {
          const span = Math.max(0.15, P.pulseSpan);
          const bars = Math.max(4, Math.round(P.pulseBars));
          // 硬上限：不让取样柱越过内圈半径；再乘以 1/镜头缩放，
          // 让它在屏幕上近似恒定 —— 特写时不会变成粗大的尖刺，始终是"微观细节"。
          const zoomComp = 1 / Math.max(0.6, cam.z);
          const maxLen = Math.min(bandW * Math.max(0.1, P.pulseLen), Rin * 0.11) * zoomComp;

          for (const key of ['outer', 'inner']) {
            const w = waves[key];
            if (w.amp <= 0.01) continue;
            const outward = key === 'outer';
            const baseR = outward ? Rout : Rin;

            for (let i = 0; i < bars; i++) {
              const u = bars === 1 ? 0.5 : i / (bars - 1);
              const a = w.center + (u - 0.5) * span;
              // 窗口包络：两端为 0，中间最高
              const env = Math.pow(Math.sin(Math.PI * u), 0.75);
              // 频谱起伏：按时间量化，避免每帧乱跳
              const jitter = 0.45 + 0.55 * hash01(Math.floor(T * 9) * 0.37 + i * 3.1 + (outward ? 0 : 11.7));
              const len = env * jitter * w.amp * maxLen;
              if (len < 0.4) continue;

              const ca = Math.cos(a);
              const sa = Math.sin(a);
              const r0 = baseR + (outward ? 1.5 : -1.5);
              const r1 = r0 + (outward ? len : -len);
              const type = typeAtAngle(a);
              const col = type ? TYPE_META[type].color : [200, 210, 240];
              const alpha = clamp(0.25 + 0.55 * env * Math.min(1, w.amp), 0, 1) * (glowPass ? 0.55 : 1);

              c.beginPath();
              c.moveTo(ca * r0, sa * r0);
              c.lineTo(ca * r1, sa * r1);
              c.strokeStyle = rgba(col, alpha);
              c.lineWidth = glowPass ? 2.2 : 1.1;
              c.lineCap = 'round';
              c.stroke();
            }
          }
        }

        // ---- 绘制：弧带 ----
        /** 底色：必须用 source-over，加色模式下黑色等于不可见 */
        function fillArcBand(c, arc, alpha) {
          if (alpha <= 0.005) return;
          c.beginPath();
          c.arc(0, 0, Rout, arc.a0, arc.a1);
          c.arc(0, 0, Rin, arc.a1, arc.a0, true);
          c.closePath();
          c.fillStyle = alpha >= 0.995 ? '#040506' : `rgba(4,5,6,${alpha.toFixed(3)})`;
          c.fill();
        }

        /** 激活度 0..1：这一段弧刚命中为主，整体忙碌为辅 */
        function activationOf(type) {
          return clamp(flashS[type] * 1.7 + activity * 0.7, 0, 1);
        }

        /** 非激活 → 近实色；激活 → 透明 */
        function bandAlphaOf(type) {
          return lerp(P.bandSolid, P.bandClear, activationOf(type));
        }

        function drawArcBand(c, arc, glowPass) {
          const meta = TYPE_META[arc.type];
          const col = meta.color;
          const fl = flashS[arc.type];

          // 内外缘细线 + 刻度（环本体是静态的，波动只发生在频谱窗口里）
          const tickStep = (1.2 / Math.max(0.2, P.tickDensity)) * Math.PI / 180;
          c.beginPath();
          for (let a = arc.a0; a < arc.a1; a += tickStep) {
            const major = hash01(a * 97) > 0.88;
            const li = major ? bandW * 0.42 : bandW * (0.10 + 0.12 * hash01(a * 13));
            const lo = major ? bandW * 0.42 : bandW * (0.10 + 0.12 * hash01(a * 29));
            const ca = Math.cos(a), sa = Math.sin(a);
            c.moveTo(ca * (Rin + 1.5), sa * (Rin + 1.5));
            c.lineTo(ca * (Rin + 1.5 + li), sa * (Rin + 1.5 + li));
            c.moveTo(ca * (Rout - 1.5), sa * (Rout - 1.5));
            c.lineTo(ca * (Rout - 1.5 - lo), sa * (Rout - 1.5 - lo));
          }
          c.strokeStyle = rgba(col, glowPass ? 0.08 : 0.12 * P.labelAlpha + fl * 0.16);
          c.lineWidth = glowPass ? 2.2 : 0.7;
          c.stroke();

          // 弧带本体的微光：活跃 + 命中时更亮
          if (glowPass) {
            c.beginPath();
            c.arc(0, 0, Rin + bandW * 0.5, arc.a0, arc.a1);
            c.strokeStyle = rgba(col, 0.04 + fl * 0.10);
            c.lineWidth = bandW * 0.75;
            c.stroke();
          }

          // 内外缘主弧线（静态圆环）
          c.beginPath();
          c.arc(0, 0, Rin, arc.a0, arc.a1);
          c.strokeStyle = rgba(col, glowPass ? 0.12 : 0.55 * P.labelAlpha + fl * 0.45);
          c.lineWidth = glowPass ? 2.6 : 1.0;
          c.stroke();

          c.beginPath();
          c.arc(0, 0, Rout, arc.a0, arc.a1);
          c.strokeStyle = rgba(col, glowPass ? 0.16 : 0.85 * P.labelAlpha + fl * 0.15);
          c.lineWidth = glowPass ? 3.2 : 1.2;
          c.stroke();

          // 命中闪光：弧带内侧一条短亮段，不是整段刷白
          if (fl > 0.02 && !glowPass) {
            const seg = arc.span * 0.34;
            c.beginPath();
            c.arc(0, 0, Rin + bandW * 0.5, arc.mid - seg / 2, arc.mid + seg / 2);
            c.strokeStyle = rgba(col, Math.min(0.55, fl * 0.30));
            c.lineWidth = bandW * 0.9;
            c.stroke();
          }
        }

        // ---- 绘制：弦 ----
        function chordPath(c, ch) {
          const a0 = angleIn(arcOf(ch.from), ch.seed);
          const a1 = angleIn(arcOf(ch.to), ch.seed + 17.3);
          const r = Rin - 2;
          const p0 = pt(a0, r);
          const p1 = pt(a1, r);
          // 控制点向圆心收但保持弧度：0.28 会接近直线，0.62 才是弦图的"腰"
          const c1 = { x: p0.x * 0.62, y: p0.y * 0.62 };
          const c2 = { x: p1.x * 0.62, y: p1.y * 0.62 };
          return { p0, p1, c1, c2 };
        }

        function drawChord(c, ch, glowPass) {
          const { p0, p1, c1, c2 } = chordPath(c, ch);
          // 命中后先保持一段（42% 寿命），再用 smoothstep 收尾，尾巴长而不糊
          const raw = ch.t < 1 ? 1 : clamp(1 - (ch.life - ch.max * 0.42) / (ch.max * 0.58), 0, 1);
          const fade = raw * raw * (3 - 2 * raw);
          if (fade <= 0.01) return;

          const sizeN = clamp(Math.sqrt(ch.size) / Math.sqrt(4), 0.35, 1.6);
          const grow = easeIO3(clamp(ch.t, 0, 1));
          // 生长时由细变粗、由淡变亮：让"射出去"这段本身也有速度感
          const w = (0.7 + 2.4 * sizeN) * P.chordWidth * (glowPass ? 2.6 : 1) * (0.55 + 0.45 * grow);
          const alpha = (glowPass ? 0.10 : 0.20 + 0.22 * envS) * fade * (0.6 + 0.4 * sizeN) * (0.1 + 0.9 * grow);

          const colFrom = TYPE_META[ch.from].color;
          const colTo = TYPE_META[ch.to].color;
          // 辉光层最终会被模糊，用纯色代替每帧新建的渐变，省掉一半渐变对象
          let strokeStyle;
          if (glowPass) {
            strokeStyle = rgba(colTo, 1);
          } else {
            const g = c.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
            g.addColorStop(0, rgba(colFrom, 1));
            g.addColorStop(1, rgba(colTo, 1));
            strokeStyle = g;
          }

          // 生长：沿贝塞尔采样到 grow（取样够密，慢速时也不会出现台阶）
          const n = 56;
          const upto = Math.max(2, Math.round(n * grow));
          c.beginPath();
          for (let i = 0; i <= upto; i++) {
            const p = bez(p0, c1, c2, p1, i / n);
            if (i === 0) c.moveTo(p.x, p.y);
            else c.lineTo(p.x, p.y);
          }
          c.strokeStyle = strokeStyle;
          c.globalAlpha = alpha;
          c.lineWidth = w;
          c.lineCap = 'round';
          c.stroke();
          c.globalAlpha = 1;

          // 头部亮点：速度在中段最快，弹头也跟着最大
          if (ch.t < 1 && !glowPass) {
            const p = bez(p0, c1, c2, p1, grow);
            const speed = 6 * ch.t * (1 - ch.t); // easeInOutCubic 的导数归一化
            c.beginPath();
            c.arc(p.x, p.y, w * (0.7 + 0.7 * speed), 0, TAU);
            c.fillStyle = rgba(colTo, Math.min(1, alpha * 2.2));
            c.fill();
          }
        }

        // ---- 绘制：文字 ----
        /** 沿弧弯曲排列的小字：逐字定位，避免直线横穿弧带；自动翻转避免倒置 */
        function arcText(c, arc, r, text, size, alpha) {
          if (alpha <= 0.02 || !text) return;
          c.save();
          c.font = `600 ${size}px ${FONT}`;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillStyle = `rgba(232,235,242,${alpha})`;
          const maxArc = arc.span * 0.86 * r;
          const chars = [];
          let total = 0;
          for (const ch of String(text)) {
            if (chars.length >= 18) { chars.push('…'); break; }
            const w = c.measureText(ch).width;
            if (total + w > maxArc) { chars.push('…'); break; }
            chars.push(ch);
            total += w;
          }
          if (!chars.length) { c.restore(); return; }
          const startA = arc.mid - total / r / 2;
          let acc = 0;
          for (const ch of chars) {
            const w = c.measureText(ch).width;
            const a = startA + (acc + w / 2) / r;
            c.save();
            c.translate(Math.cos(a) * r, Math.sin(a) * r);
            c.rotate(a + Math.PI / 2 + (Math.cos(a) < 0 ? Math.PI : 0));
            c.fillText(ch, 0, 0);
            c.restore();
            acc += w;
          }
          c.restore();
        }

        function drawLabels(c) {
          camT(c, dpr);
          c.translate(cx, cy);
          const meta = (t) => TYPE_META[t];

          for (const arc of arcs) {
            const m = meta(arc.type);
            const fl = flashS[arc.type];

            // 类型名：外侧水平排布，可读性优先
            const lp = pt(arc.mid, Rout + bandW * 0.55 + 14);
            c.font = `800 11px ${FONT}`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillStyle = rgba(m.color, clamp(0.55 * P.labelAlpha + fl * 0.4, 0, 1));
            c.fillText(m.label, lp.x, lp.y);

            // 真实事件计数
            const cnt = counts[arc.type];
            if (cnt) {
              c.font = `600 8px ${FONT}`;
              c.fillStyle = `rgba(150,154,163,${0.55 * P.labelAlpha})`;
              c.fillText(String(cnt), lp.x, lp.y + 12);
            }

            // 弧带内的微型事件文字（最新一条）
            const latest = recent[arc.type][0];
            if (latest) {
              const age = clamp(1 - latest.age / 14, 0, 1);
              arcText(c, arc, Rin + bandW * 0.52, latest.text, 8.2, 0.62 * age * P.microAlpha);
            }
          }
        }

        // ---- 绘制：圆周刻度（全局） ----
        function drawRuler(c, glowPass) {
          const step = (0.5 / Math.max(0.2, P.tickDensity)) * Math.PI / 180;
          c.beginPath();
          for (let a = 0; a < TAU; a += step) {
            const major = hash01(a * 31) > 0.88;
            const len = major ? bandW * 0.22 : bandW * 0.09;
            const ca = Math.cos(a), sa = Math.sin(a);
            c.moveTo(ca * (Rout + 3), sa * (Rout + 3));
            c.lineTo(ca * (Rout + 3 + len), sa * (Rout + 3 + len));
          }
          c.strokeStyle = `rgba(200,204,214,${glowPass ? 0.05 : 0.16})`;
          c.lineWidth = glowPass ? 1.6 : 0.5;
          c.stroke();
        }

        // ---- 绘制：内外圈弧形线段 ----
        /** 转速跟随活动量与节拍：忙时转得快、拍点上再带一下，所以它和整张图是同一个运动 */
        function updateOrbits(dt) {
          if (P.orbit <= 0 && P.coreArcs <= 0) return;
          const drive = 0.25 + 1.15 * activity + 0.9 * envS;
          if (P.orbit > 0) for (const o of orbits) o.phase += dt * o.speed * drive * P.orbitSpeed;
          if (P.coreArcs > 0) for (const a of coreArcs) a.phase += dt * a.speed * drive * P.orbitSpeed;
        }

        function drawOrbits(c, glowPass) {
          if (P.orbit <= 0) return;
          for (const o of orbits) {
            const r = o.inner ? Rin - bandW * o.f : Rout + bandW * o.f;
            if (r <= 2) continue;
            const alpha = P.orbit
              * (glowPass ? 0.07 : 0.18 + 0.22 * envS)
              * (0.45 + 0.55 * activity)
              * (glowPass ? 1 : clamp(o.w / 1.3, 0.5, 1));
            const col = o.col;
            c.beginPath();
            c.arc(0, 0, r, o.phase, o.phase + o.len);
            c.strokeStyle = rgba(col, clamp(alpha, 0, 1));
            c.lineWidth = glowPass ? o.w * 2.4 : o.w;
            c.lineCap = 'round';
            c.stroke();

            // 只在较粗的几条上放前端亮点，避免 12 条弧上全是星点
            if (!glowPass && o.w >= 0.9) {
              const a = o.phase + o.len;
              c.beginPath();
              c.arc(Math.cos(a) * r, Math.sin(a) * r, o.w * 0.95, 0, TAU);
              c.fillStyle = rgba(col, clamp(alpha * 1.8, 0, 1));
              c.fill();
            }
          }
        }

        // ---- 绘制：圆心辉光与内部弧线 ----
        /** 中心呼吸辉光：亮度跟着活动量与节拍，安静时几乎不见，忙时像在发光 */
        function drawCoreGlow(c, glowPass) {
          if (P.coreGlow <= 0) return;
          const r = Math.max(1, Rin * 0.92);
          const pulse = 0.45 + 0.55 * envS;
          const a0 = 0.10 * P.coreGlow * pulse * (0.55 + 0.55 * activity) * (glowPass ? 0.55 : 1);
          if (a0 <= 0.002) return;
          const g = c.createRadialGradient(0, 0, r * 0.04, 0, 0, r);
          g.addColorStop(0, rgba([172, 180, 255], a0));
          g.addColorStop(0.45, rgba([124, 132, 214], a0 * 0.45));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = g;
          c.beginPath();
          c.arc(0, 0, r, 0, TAU);
          c.fill();
        }

        /** 圆心的三条内弧（第 1 步自检层那三圈的观感，速度各不同） */
        function drawCoreArcs(c, glowPass) {
          if (P.coreArcs <= 0) return;
          for (const a of coreArcs) {
            const r = Rin * a.f;
            const alpha = P.coreArcs * (glowPass ? 0.05 : 0.12 + 0.15 * envS) * (0.45 + 0.55 * activity);
            c.beginPath();
            c.arc(0, 0, r, a.phase, a.phase + a.len);
            c.strokeStyle = rgba(a.col, clamp(alpha, 0, 1));
            c.lineWidth = glowPass ? a.w * 2.4 : a.w;
            c.lineCap = 'round';
            c.stroke();
          }
        }

        // ---- 绘制：右侧 HUD 滚动信息（终端字幕） ----
        const FEED_GLYPHS = "01<>/\\|=+-*#$%&:;~^_".split("");
        const MATRIX_GREEN = [130, 255, 172];
        /** 字符替换概率：8Hz 重算一次，看起来像"字在解码闪烁"，而不是在下落 */
        const FEED_SCRAMBLE = 0.30;

        /**
         * 把一行文字里的一部分字符替换成随机字形。
         * 位置由 (时间刻度, 字符下标, 行种子) 决定，所以同一瞬间是稳定的一帧，
         * 8Hz 重新洗一次 —— 是"原地替换"，不产生任何运动。
         * 密度偏高是故意的：不需要看清内容，只要"像终端在刷数据"。
         */
        function scrambleText(text, seed) {
          let out = "";
          for (let i = 0; i < text.length; i++) {
            const ch = text[i];
            if (ch === " " || ch === "\t") { out += ch; continue; }
            const h = hash01(seed * 1.37 + i * 7.71);
            if (h < FEED_SCRAMBLE) {
              out += FEED_GLYPHS[Math.floor(hash01(seed * 3.1 + i * 2.3) * FEED_GLYPHS.length)];
            } else {
              out += ch;
            }
          }
          return out;
        }

        /** 带辉光的方块光标：本体 + 一圈径向光晕，强度由 feedBlockGlow 控制 */
        function drawBlock(c, x, y, a) {
          const g = P.feedBlockGlow;
          if (g > 0) {
            const cx = x + 1.8;
            const r = 10 + 6 * g;
            const halo = c.createRadialGradient(cx, y, 0, cx, y, r);
            halo.addColorStop(0, `rgba(174,255,206,${clamp(0.60 * g * a, 0, 1).toFixed(3)})`);
            halo.addColorStop(0.42, `rgba(120,255,178,${clamp(0.26 * g * a, 0, 1).toFixed(3)})`);
            halo.addColorStop(1, 'rgba(80,210,140,0)');
            c.fillStyle = halo;
            c.fillRect(cx - r, y - r, r * 2, r * 2);
          }
          c.fillStyle = `rgba(200,255,222,${clamp(0.96 * a, 0, 1).toFixed(3)})`;
          c.fillRect(x, y - 5.5, 3.6, 9);
        }

        function drawFeed(c) {
          if (P.feed <= 0 || !feed.length) return;
          const x = W / 2 + Rout + 34;
          if (x > W - 90) return; // 窗口太窄，宁可不出
          // 特写推近时淡出，避免和放大的环打架
          const camFade = clamp(1.35 - cam.z, 0, 1);
          if (camFade <= 0.02) return;

          const lineH = P.feedLine;
          const barX = x - 13;
          const barW = P.feedWidth;
          const cps = P.feedCps;
          const ink = P.feedGreen > 0 ? MATRIX_GREEN : [226, 232, 246];

          c.save();
          c.setTransform(dpr, 0, 0, dpr, 0, 0);
          c.textAlign = 'left';
          c.textBaseline = 'middle';
          c.font = `500 9.5px ${FONT}`;

          // 整列衬底：一块很淡的黑，让字幕浮在界面上
          const firstY = feed[0].y ?? 0;
          const lastY = feed[feed.length - 1].y ?? 0;
          const top = Math.min(firstY, lastY) - lineH * 0.85;
          const height = Math.abs(firstY - lastY) + lineH * 1.7;

          if (P.feedBars > 0) {
            c.fillStyle = `rgba(2,6,4,${(0.30 * P.feedBars * camFade).toFixed(3)})`;
            c.fillRect(barX - 4, top, barW + 8, height);
          }

          // 扫描线：CRT 那种横向细纹
          if (P.feedScan > 0) {
            c.fillStyle = `rgba(0,0,0,${(0.11 * P.feedScan * camFade).toFixed(3)})`;
            for (let y = top; y < top + height; y += 3) c.fillRect(barX - 4, y, barW + 8, 1);
          }

          for (const item of feed) {
            const age = T - item.born;
            const fadeIn = Math.min(1, age / 0.12);
            const fadeOut = clamp(1 - (age - P.feedLife * 0.65) / (P.feedLife * 0.35), 0, 1);
            const a = fadeIn * fadeOut * P.feed * camFade;
            if (a <= 0.02) continue;

            // 偶发的整行错位：像信号不稳，别太频繁
            const glitch = hash01(Math.floor(T * 7) + item.born * 13.7) > 0.982;
            const bx = barX + (glitch ? (hash01(T * 31.7) - 0.5) * 7 : 0);

            // 每行黑条
            if (P.feedBars > 0) {
              c.fillStyle = `rgba(0,0,0,${(0.46 * P.feedBars * a).toFixed(3)})`;
              c.fillRect(bx, item.y - lineH * 0.42, barW, lineH * 0.84);
            }

            // 打字机：已揭示的字用正色，未揭示的位用随机字形，看起来像在解码
            const shown = Math.min(item.text.length, Math.floor(age * cps));
            const visible = item.text.slice(0, shown);
            const typing = shown < item.text.length;
            const newest = item === feed[0];

            // 原地字符替换：8Hz 洗一次，不产生任何位移
            const tick = Math.floor(T * 8) + Math.floor(item.born * 3);
            const key = tick * 1000 + shown;
            if (item.scrKey !== key) {
              item.scrKey = key;
              item.scrText = scrambleText(visible, tick);
            }

            c.fillStyle = rgba(ink, a);
            c.fillText(item.scrText || visible, x, item.y);
            let cursorX = x + c.measureText(visible).width;

            // 解码中的乱码尾巴 + 光标：只有最新一行有，全屏只出现一个方块
            if (newest && typing) {
              const churn = Math.floor(T * 22) + item.born * 31;
              for (let g = 0; g < 3; g++) {
                const glyph = FEED_GLYPHS[Math.floor(hash01(churn + g * 7.7) * FEED_GLYPHS.length)];
                c.fillStyle = rgba(ink, a * (0.5 - g * 0.14));
                c.fillText(glyph, cursorX + 2 + g * 5.6, item.y);
              }
              cursorX += 2;
              if (Math.floor(T * 3) % 2 === 0) drawBlock(c, cursorX + 1.5, item.y, a);
            } else if (newest && age * cps < item.text.length + 8) {
              // 刚打完：方块再闪一下就走，也只留这一个
              if (Math.floor(T * 3) % 2 === 0) drawBlock(c, cursorX + 1.5, item.y, a * 0.9);
            }
          }
          c.restore();
        }

        // ---- 绘制：弧带光栅 ----
        /** 波纹推进：把波头扫过的齿点亮，所有齿各自按时间衰减 */
        function updateMarquee(dt) {
          if (P.marquee <= 0) return;
          const step = (Math.max(0.4, P.gratingStep) * Math.PI) / 180;
          const n = Math.max(8, Math.round(TAU / step));
          if (teeth.length !== n) teeth = new Float32Array(n);

          const decay = Math.exp(-dt * P.gratingFade);
          for (let i = 0; i < n; i++) teeth[i] *= decay;

          const prev = marqueePhase;
          marqueePhase += dt * P.marqueeSpeed * (0.55 + 0.85 * activity);
          const count = Math.max(1, Math.round(P.marqueeCount));
          const span = marqueePhase - prev;
          if (span <= 0) return;

          for (let k = 0; k < count; k++) {
            // 这一帧里波头从 headPrev 走到 headNow，跨过的齿各点亮一次
            const headPrev = prev + (k * TAU) / count;
            const headNow = marqueePhase + (k * TAU) / count;
            let from = Math.floor(headPrev / step);
            let to = Math.floor(headNow / step);
            if (to - from > n) to = from + n; // 极端掉帧时最多绕一圈
            for (let j = from + 1; j <= to; j++) {
              teeth[((j % n) + n) % n] = 1;
            }
          }
        }

        /**
         * 只画"齿"：每段弧里按齿距取角度，亮度就是这根齿自己当前的衰减值。
         * 颜色取所属弧段的颜色，光感靠辉光缓冲外溢，不靠把线画粗画亮。
         */
        function drawMarquee(c, glowPass) {
          if (P.marquee <= 0 || arcs.length === 0 || teeth.length === 0) return;
          const step = (Math.max(0.4, P.gratingStep) * Math.PI) / 180;
          const n = teeth.length;
          const r0 = Rin + 1;
          const r1 = Rout - 1;
          const base = 0.05;                       // 常驻微亮，弧带始终有一点纹理
          const gain = glowPass ? 0.55 : 0.75;

          for (const arc of arcs) {
            const col = (TYPE_META[arc.type] || TYPE_META.tool).color;
            for (let i = 0; i < n; i++) {
              const a = i * step;
              if (a < arc.a0 || a > arc.a1) continue;
              const v = teeth[i];
              const level = base + v;
              if (level < 0.03) continue;
              const alpha = P.marquee * level * gain * (0.55 + 0.45 * envS);
              const ca = Math.cos(a), sa = Math.sin(a);
              c.beginPath();
              c.moveTo(ca * r0, sa * r0);
              c.lineTo(ca * r1, sa * r1);
              c.strokeStyle = rgba(col, clamp(alpha, 0, 1));
              c.lineWidth = glowPass ? 2.4 : 1.0;
              c.lineCap = 'butt';
              c.stroke();
            }
          }
        }

        // ---- 一帧 ----
        function draw() {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = 1;
          if (P.bgAlpha > 0) {
            ctx.fillStyle = `rgba(8,9,11,${Math.min(1, P.bgAlpha)})`;
            ctx.fillRect(0, 0, W, H);
          } else {
            ctx.clearRect(0, 0, W, H);
          }

          // 辉光缓冲
          const G = glowC.getContext('2d');
          G.setTransform(1, 0, 0, 1, 0, 0);
          G.clearRect(0, 0, glowC.width, glowC.height);
          camT(G, 1 / GS);
          G.globalCompositeOperation = 'lighter';
          G.save();
          G.translate(cx, cy);
          drawCoreGlow(G, true);
          drawOrb(G, true);
          drawCoreArcs(G, true);
          drawRuler(G, true);
          drawOrbits(G, true);
          for (const arc of arcs) drawArcBand(G, arc, true);
          drawSpectrum(G, true);
          drawMarquee(G, true);
          for (const ch of chords) drawChord(G, ch, true);
          G.restore();

          // 主画布：先铺弧带底色（source-over，半透明），再叠加所有发光元素（lighter）
          camT(ctx, dpr);
          ctx.save();
          ctx.translate(cx, cy);
          drawCoreGlow(ctx, false);
          for (const arc of arcs) fillArcBand(ctx, arc, bandAlphaOf(arc.type));
          ctx.globalCompositeOperation = 'lighter';
          drawOrb(ctx, false);
          drawRuler(ctx, false);
          drawOrbits(ctx, false);
          drawCoreArcs(ctx, false);
          for (const arc of arcs) drawArcBand(ctx, arc, false);
          drawSpectrum(ctx, false);
          drawMarquee(ctx, false);
          for (const ch of chords) drawChord(ctx, ch, false);
          ctx.globalCompositeOperation = 'source-over';
          ctx.restore();

          // 合成辉光
          if (P.glow > 0) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.globalCompositeOperation = 'lighter';
            if (hasFilter && P.glowBlur > 0) ctx.filter = `blur(${P.glowBlur}px)`;
            ctx.globalAlpha = Math.min(1, 0.85 * P.glow);
            ctx.drawImage(glowC, 0, 0, glowC.width * GS, glowC.height * GS);
            if (hasFilter) ctx.filter = 'none';
            ctx.globalAlpha = 1;
            ctx.globalCompositeOperation = 'source-over';
          }

          drawLabels(ctx);
          drawFeed(ctx);
        }

        // ---- 对外 ----
        const api = {
          frame(dt) {
            if (disposed) return;
            const d = Math.min(0.05, Math.max(0, dt));
            lastDt = d;
            T += d;
            frameCount++;
            if (canvas.clientWidth !== Math.round(W) || canvas.clientHeight !== Math.round(H)) resize();
            updateBeat(d);
            updateWeights(d);
            updateChords(d);
            updateWave(d);
            updateOrbits(d);
            updateOrb(d);
            updateMarquee(d);
            updateFeed(d);
            updateCamera(d);
            draw();
          },

          push,
          pushBatch,
          resize,

          /** 只推高活动量（不动弦）：流式 token、turn 边界这类"有动作但没响应关系"的事件用。 */
          pulse(amount) {
            bumpActivity(clamp(Number(amount) || 0, 0, 1));
          },

          /** 记一次事件但不出弦：打开历史会话时做基线用。 */
          note(type, count = 1) {
            if (!TYPES.includes(type)) return;
            const n = Math.max(1, Number(count) || 1);
            weights[type] = Math.min(6, weights[type] + Math.min(2, n * 0.08));
            counts[type] += n;
          },

          setParam(k, v) {
            if (!(k in DEFAULTS)) return false;
            P[k] = v;
            if (k === 'originX' || k === 'originY' || k === 'radius' || k === 'bandWidth') resize();
            // 影响三维形状的参数变了，缓存的平面与世界坐标必须重建
            if (k === 'orbPrecess') {
              basisCache.clear();
              worldGrids.length = 0;
            }
            return true;
          },

          getParam(k) {
            return P[k];
          },

          getConfig() {
            return { ...P };
          },

          /** 当前各类型活跃度（0..6），供调试与外部读数 */
          getWeights() {
            return { ...weights };
          },

          /** 当前镜头状态（调试/测试用） */
          camera() {
            return { x: cam.x, y: cam.y, z: cam.z, phase: shot.phase };
          },

          stats() {
            return { frames: frameCount, dt: lastDt, w: W, h: H, dpr, t: T, chords: chords.length, beat: beatN, env, activity, orb: orbAlpha, flick: orbFlick, wave: Math.max(waves.outer.amp, waves.inner.amp) };
          },

          dispose() {
            disposed = true;
            chords.length = 0;
            glowC = null;
          },
        };

        resize();
        return api;
      }

      return { TYPES, TYPE_META, createChord };
    })();
    const { TYPES, TYPE_META, createChord } = chordModule;

    // #endregion

    // #region core/drive.js
    const driveModule = (function () {
      /*!
       * dsh-scifi-compass —— 会话事件驱动层（core/drive.js）
       *
       * 把 DSH 的会话事件翻译成弦图的"响应关系"：
       *
       *   tool/call     一次工具发起 → 只有"写"类在发起时立即出弦（模型 → 文件）
       *   tool/result   读 / 搜索 / 其他工具在结果回来时出弦（数据 → 模型）
       *   assistant/message / live-chunk   模型回复，自环 + 推高活动量
       *   同一 step 内 ≥2 次工具调用   → MULTI 射向各目标的扇形
       *
       * 不依赖 DSH 的任何运行时服务：输入是 SessionEvent / SessionEventLike，
       * 输出只有 push / pushBatch / pulse / note 四个回调，所以能在 Node 里直接测。
       */

      /** 名字里带 write 但不是"写文件"的工具（任务清单、记忆之类） */
      const NOT_FILE_WRITE = new Set(['todo_write', 'memory_write', 'goal_write'])

      /** 工具名 → 弧类型。顺序有意义：先判网页，再判文件。 */
      function classifyTool(name) {
        const n = String(name || '').toLowerCase();
        if (!n) return 'tool';
        if (n === 'web_search' || n === 'web_fetch' || n.startsWith('web_') || n.startsWith('browser')) return 'search';
        if (n === 'read' || n === 'grep' || n === 'glob' || n === 'ls'
          || n === 'file_read' || n.endsWith('_read') || n === 'office_extract') return 'read';
        if (NOT_FILE_WRITE.has(n)) return 'tool';
        if (n === 'write' || n === 'edit' || n === 'apply_patch' || n === 'multi_edit'
          || n.startsWith('edit') || n.endsWith('_write')) return 'write';
        return 'tool';
      }

      const ARG_KEYS = ['path', 'file_path', 'filePath', 'pattern', 'query', 'url', 'command', 'description', 'name'];

      /** 从工具参数 JSON 里挑一个能读的片段，用来做弧带上的微文字 */
      function briefArg(argsJson) {
        if (typeof argsJson !== 'string' || !argsJson) return '';
        let parsed;
        try { parsed = JSON.parse(argsJson); } catch { return ''; }
        if (!parsed || typeof parsed !== 'object') return '';
        for (const key of ARG_KEYS) {
          const value = parsed[key];
          if (typeof value === 'string' && value) {
            const oneLine = value.replace(/\s+/g, ' ').replace(/\\/g, '/').trim();
            return oneLine.length > 44 ? '…' + oneLine.slice(-42) : oneLine;
          }
        }
        return '';
      }

      const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

      /** 规模 → 弦粗细（对数压缩，避免一次大结果把整张图压变形） */
      function sizeOf(amount) {
        const n = Math.max(1, Number(amount) || 1);
        return clamp(Math.log2(1 + n) / 4, 0.4, 2.4);
      }

      const callKey = (turn, step) => `${turn}:${step}`;

      /**
       * 创建驱动。
       * @param {{push: Function, pushBatch: Function, pulse: Function, note: Function}} sink
       * @param {{maxRecent?: number}} [options]
       */
      function createDriver(sink, options = {}) {
        const push = sink.push || (() => {})
        const pushBatch = sink.pushBatch || ((list) => { for (const item of list) push(item) })
        const pulse = sink.pulse || (() => {})
        const note = sink.note || (() => {})

        /** callId → 这次调用的分类与参数，等 tool/result 回来才出弦 */
        const pending = new Map()
        /** "turn:step" → 该 step 已发起的工具数，用来判并行 */
        const stepCalls = new Map()
        /** 正在流式的字符数，攒够一段才出一条"回复"弦 */
        let streamChars = 0
        let streamPushes = 0
        const MAX_PENDING = 64
        const STREAM_CHUNK_CHARS = 480

        function emitToolCall(data) {
          if (!data || !data.callId) return
          const type = classifyTool(data.name)
          const brief = briefArg(data.arguments)
          const label = brief ? `${data.name} ${brief}` : String(data.name || 'tool')

          const key = callKey(data.turn, data.step)
          const count = (stepCalls.get(key) || 0) + 1
          stepCalls.set(key, count)
          if (stepCalls.size > 64) stepCalls.delete(stepCalls.keys().next().value)

          pending.set(String(data.callId), {
            type,
            name: String(data.name || 'tool'),
            label,
            argsLength: typeof data.arguments === 'string' ? data.arguments.length : 1,
            parallel: count > 1,
          })
          if (pending.size > MAX_PENDING) pending.delete(pending.keys().next().value)

          // 写：模型决定动手，此刻就该看到"模型 → 文件"
          if (type === 'write') {
            push({ from: 'reply', to: 'write', size: sizeOf(2 + (data.arguments || '').length / 40), label })
          }
          // 并行：第二个及以后的目标，从 MULTI 射出去（第一个在结果回来时补）
          if (count > 1) {
            push({ from: 'multi', to: type, size: 0.9, label: count === 2 ? 'parallel tools' : '' })
          }
          pulse(0.1)
        }

        function emitToolResult(data) {
          if (!data || !data.message) return
          const callId = String(data.message.toolCallId || '')
          const call = pending.get(callId)
          pending.delete(callId)
          const failed = data.message.isError === true
          const weight = JSON.stringify(data.message.content ?? '').length

          if (call && call.type !== 'write') {
            push({
              from: call.type,
              to: 'reply',
              size: sizeOf(weight),
              label: failed ? `${call.name} failed` : call.label,
            })
          } else if (call) {
            // 写类在发起时已经出过弦；结果回来只补一次轻微的"落地"闪
            pulse(0.12)
          }
          pulse(failed ? 0.08 : 0.16)
        }

        function emitAssistant(data) {
          const tokens = data && data.usage && Number(data.usage.outputTokens)
          const size = sizeOf(Number.isFinite(tokens) && tokens > 0 ? tokens * 4 : 400)
          const label = Number.isFinite(tokens) && tokens > 0 ? `reply · ${tokens} tok` : 'reply'
          push({ from: 'reply', to: 'reply', size, label })
          streamChars = 0
          streamPushes = 0
        }

        function emitChunk(chunk) {
          if (!chunk || typeof chunk.type !== 'string') return
          if (chunk.type === 'text-delta' || chunk.type === 'reasoning-delta') {
            streamChars += String(chunk.text || '').length
            pulse(0.02)
            if (streamChars >= STREAM_CHUNK_CHARS) {
              streamPushes++
              push({ from: 'reply', to: 'reply', size: 0.55, label: `stream · ${streamChars} chars` })
              streamChars = 0
            }
          } else if (chunk.type === 'tool-call-delta') {
            pulse(0.03)
          }
        }

        function handleEvent(event) {
          if (!event || typeof event.type !== 'string') return
          switch (event.type) {
            case 'tool/call': emitToolCall(event.data); break
            case 'tool/result': emitToolResult(event.data); break
            case 'assistant/message': emitAssistant(event.data); break
            case 'turn/start': pulse(0.25); break
            case 'turn/end': pulse(0.1); break
            default: break
          }
        }

        function handleEntry(entry) {
          if (!entry) return
          if (entry.type === 'transient') {
            const data = entry.event && entry.event.data
            emitChunk(data && data.chunk)
            return
          }
          handleEvent(entry.event)
        }

        /**
         * 历史基线：打开会话时已经存在的几百条事件不该全部炸成弦。
         * 只把这些事件折算成弧上的累计次数与一点基础活跃度。
         */
        function prime(entries) {
          if (!Array.isArray(entries)) return
          const seen = new Map()
          for (const entry of entries) {
            if (!entry || entry.type !== 'event') continue
            const event = entry.event
            if (!event) continue
            if (event.type === 'tool/call') {
              const type = classifyTool(event.data && event.data.name)
              seen.set(type, (seen.get(type) || 0) + 1)
            } else if (event.type === 'assistant/message') {
              seen.set('reply', (seen.get('reply') || 0) + 1)
            } else if (event.type === 'tool/result') {
              seen.set('reply', (seen.get('reply') || 0) + 1)
            }
          }
          for (const [type, count] of seen) note(type, count)
        }

        function reset() {
          pending.clear()
          stepCalls.clear()
          streamChars = 0
          streamPushes = 0
        }

        return { handleEntry, handleEvent, prime, reset, classifyTool, pendingCount: () => pending.size }
      }

      return { classifyTool, createDriver };
    })();
    const { classifyTool, createDriver } = driveModule;

    // #endregion

    // #region core/sim.js
    const simModule = (function () {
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
      function createSimulator(sink, options = {}) {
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

      return { createSimulator };
    })();
    const { createSimulator } = simModule;

    // #endregion

    // #region src/glue.js
    /*!
     * dsh-scifi-compass —— 客户端胶水层（src/glue.js）
     *
     * 这个文件不是独立模块：它被 scripts/build-client.mjs 拼进 client.js 的工厂里，
     * 与 core/chord.js、core/drive.js 共享同一个作用域（所以直接用 createChord /
     * createDriver / react，不用 import）。
     *
     * 职责：
     *   1. 在 shell.overlay 挂一块全屏、点击穿透的 canvas；
     *   2. 把 DSH 的会话事件接到 core 上（谁在说话、谁在动工具）；
     *   3. 右上角圆形开关：最小化 → 整张图缩小飞到对话区左下角；悬停一定时间恢复；
     *   4. 生命周期：rAF、resize、隐藏暂停、卸载清理。
     */

    const LOG = "[scifi-compass]";
    const TAG = "scifi-compass-stage";

    /** 最小化后的缩略圆直径（px） */
    const MINI_DIAMETER = 84;
    /** 悬停多久触发恢复（ms） */
    const RESTORE_HOLD_MS = 1100;

    /** apply() 时拿到的客户端 Context，供组件内部读取服务 */
    let clientCtx = null;

    /** 取"当前正在看的那个会话"：优先主视图保留的，其次正在跑的 */
    function pickSessionId(sessions) {
      const state = sessions.list.getSnapshot();
      const rows = Object.values((state && state.byId) || {});
      const main = rows.find((row) => (((row.retainedBy || {}).mainView) || 0) > 0);
      if (main) return main.id;
      const running = rows.find((row) => row.running);
      return running ? running.id : null;
    }

    /**
     * 订阅一个会话的事件流。
     * change.kind === 'append' 只带增量；打开会话时的 'replace' 是历史基线，不能炸成几百条弦。
     */
    function attachSession(sessions, driver, sessionId) {
      const binding = sessions.binding(sessionId);
      if (!binding) return null;

      const source = binding.eventSource;
      let revision = -1;

      const onChange = () => {
        const snapshot = source.getSnapshot();
        if (!snapshot || snapshot.revision === revision) return;
        const first = revision < 0;
        revision = snapshot.revision;

        if (first) {
          driver.prime(snapshot.entries);
          return;
        }
        const change = snapshot.change;
        if (!change) return;
        if (change.kind === "append") {
          for (const entry of change.entries) driver.handleEntry(entry);
        } else if (change.kind === "replace") {
          driver.prime(change.entries);
        }
      };

      const unsubscribe = source.subscribe(onChange);
      onChange();

      return {
        sessionId,
        dispose() {
          unsubscribe();
          driver.reset();
        },
      };
    }

    /** 跟着"当前会话"走：切换会话时换订阅，没会话时安静地空转 */
    function followSessions(ctx, driver) {
      const sessions = ctx.sessions;
      if (!sessions || !sessions.list) {
        console.warn(LOG, "sessions service unavailable — chord diagram stays decorative");
        return () => {};
      }

      let current = null;
      let attached = null;
      let unsubscribeRetain = null;

      const tryAttach = (id) => {
        if (attached && attached.sessionId === id) return true;
        const next = attachSession(sessions, driver, id);
        if (!next) return false;
        if (attached) attached.dispose();
        attached = next;
        if (unsubscribeRetain) { unsubscribeRetain(); unsubscribeRetain = null; }
        console.log(LOG, "attached to session", String(id).slice(0, 8));
        return true;
      };

      const reconcile = () => {
        const id = pickSessionId(sessions);
        if (id === current) {
          if (id && !attached) tryAttach(id);
          return;
        }
        current = id;
        if (attached) { attached.dispose(); attached = null; }
        if (unsubscribeRetain) { unsubscribeRetain(); unsubscribeRetain = null; }
        if (!id) return;
        if (!tryAttach(id)) {
          // binding 还没建好（会话正在打开）：等 retains 变化再试
          unsubscribeRetain = sessions.retainInfo(id).subscribe(() => {
            if (current === id && !attached) tryAttach(id);
          });
        }
      };

      const unsubscribeList = sessions.list.subscribe(reconcile);
      reconcile();

      return () => {
        unsubscribeList();
        if (unsubscribeRetain) unsubscribeRetain();
        if (attached) attached.dispose();
      };
    }

    /** 组件的局部样式：挂在组件里，卸载时随组件一起消失 */
    const STYLE = `
    .halflab-btn{position:fixed;width:30px;height:30px;border-radius:50%;padding:0;
      border:1px solid rgba(214,220,240,.32);background:rgba(10,12,18,.55);
      color:rgba(222,228,242,.9);display:flex;align-items:center;justify-content:center;
      cursor:pointer;pointer-events:auto;transform:translate(-50%,-50%);z-index:3;
      backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);
      transition:transform .26s cubic-bezier(.4,0,.2,1),box-shadow .26s,border-color .26s,background .26s}
    .halflab-btn:hover{transform:translate(-50%,-50%) scale(1.14);
      border-color:rgba(196,184,246,.85);background:rgba(18,20,30,.72);
      box-shadow:0 0 16px rgba(150,140,220,.55)}
    .halflab-btn:active{transform:translate(-50%,-50%) scale(.92)}
    .halflab-btn svg{width:12px;height:12px;display:block;transition:transform .3s cubic-bezier(.4,0,.2,1)}
    .halflab-btn:hover svg{transform:scale(.86) rotate(180deg)}

    .halflab-mini{position:fixed;border-radius:50%;pointer-events:auto;cursor:pointer;z-index:3;
      transform:translate(-50%,-50%);display:flex;align-items:center;justify-content:center;
      background:transparent;border:0;padding:0}
    .halflab-mini svg.ring{position:absolute;inset:0;transform:rotate(-90deg);pointer-events:none}
    .halflab-mini .track{fill:none;stroke:rgba(200,206,226,.16);stroke-width:1.5}
    .halflab-mini .prog{fill:none;stroke:rgba(196,184,246,.95);stroke-width:2;stroke-linecap:round}
    .halflab-mini .halflab-tip{position:absolute;left:calc(100% + 10px);top:50%;
      transform:translateY(-50%);white-space:nowrap;font:600 9.5px/1 ui-monospace,Consolas,monospace;
      letter-spacing:.12em;color:rgba(226,232,246,.92);opacity:0;transition:opacity .18s;
      padding:5px 9px;border-radius:999px;background:rgba(10,12,18,.6);
      border:1px solid rgba(196,184,246,.35);pointer-events:none}
    .halflab-mini:hover .halflab-tip{opacity:1}
    `;

    /** 内外圈标签之外的半径：图能占到的最外沿 */
    function diagramOuterRadius(core) {
      const cfg = core.getConfig();
      const min = Math.min(window.innerWidth, window.innerHeight);
      const rout = min * cfg.radius;
      const bandW = rout * cfg.bandWidth;
      return rout + bandW * 0.55 + 26;
    }

    /** 计算开关与缩略图的位置，以及最小化时的缩放比 */
    function measureLayout(core) {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const outer = diagramOuterRadius(core);
      const diag = Math.SQRT1_2; // 45°

      // 开关放在弦图的右上角（外沿 45° 方向再外推一点）
      const btn = { x: w / 2 + outer * diag + 12, y: h / 2 - outer * diag - 12 };

      // 缩略图落到对话区的左下角（DSH 的稳定锚点）
      const region = document.querySelector("[data-conversation-region]")
        || document.querySelector("[data-conversation-scroll]");
      const rect = region ? region.getBoundingClientRect() : { left: 0, bottom: h };
      const margin = 16;
      const r = MINI_DIAMETER / 2;
      const mini = { x: rect.left + margin + r, y: rect.bottom - margin - r };

      return { btn, mini, scale: r / outer };
    }

    function Stage() {
      const canvasRef = react.useRef(null);
      const ringRef = react.useRef(null);
      const coreRef = react.useRef(null);
      const [minimized, setMinimized] = react.useState(false);
      const [offset, setOffset] = react.useState({ x: 0, y: 0 });
      const [dragging, setDragging] = react.useState(false);
      const dragStart = react.useRef({ x: 0, y: 0, baseX: 0, baseY: 0 });
      const [ui, setUi] = react.useState({ btn: null, mini: null, scale: 1 });
      const holdRef = react.useRef({ raf: 0, start: 0 });

      // ---- 渲染层 + 会话驱动 ----
      react.useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return void 0;

        const core = createChord(canvas, { params: { bgAlpha: 0, glow: 0.9 }, maxDpr: 2 });
        coreRef.current = core;
        const driver = createDriver({
          push: core.push,
          pushBatch: core.pushBatch,
          pulse: core.pulse,
          note: core.note,
        });

        // 演示模式：真实对话经常几秒到几十秒没动静，用模拟器随时看动画
        let demoOn = false;
        const sim = createSimulator({
          push: core.push,
          pushBatch: core.pushBatch,
          pulse: core.pulse,
          note: core.note,
        });

        const detachSessions = clientCtx ? followSessions(clientCtx, driver) : () => {};

        let raf = 0;
        let last = performance.now();
        const loop = (now) => {
          const dt = Math.min(0.05, (now - last) / 1000);
          last = now;
          if (demoOn) sim.tick(dt);
          core.frame(dt);
          raf = requestAnimationFrame(loop);
        };
        const start = () => {
          if (raf) return;
          last = performance.now();
          raf = requestAnimationFrame(loop);
        };
        const stop = () => {
          if (!raf) return;
          cancelAnimationFrame(raf);
          raf = 0;
        };
        const onVisibility = () => {
          if (document.hidden) stop();
          else start();
        };

        const remeasure = () => setUi((prev) => {
          const next = measureLayout(core);
          const same = prev.btn && prev.mini
            && next.btn.x === prev.btn.x && next.btn.y === prev.btn.y
            && next.mini.x === prev.mini.x && next.mini.y === prev.mini.y
            && next.scale === prev.scale;
          return same ? prev : next;
        });
        const ro = new ResizeObserver(remeasure);
        ro.observe(canvas);
        ro.observe(document.body);
        window.addEventListener("resize", remeasure);
        document.addEventListener("visibilitychange", onVisibility);
        remeasure();

        // 淡入，避免插件热重载时整块画面硬闪；稳态留 8% 透明
        canvas.style.opacity = "0";
        canvas.style.transition = "opacity .9s ease";
        start();
        requestAnimationFrame(() => { canvas.style.opacity = "0.92"; });

        window.__SCIFI_COMPASS__ = {
          core,
          driver,
          get stats() { return core.stats(); },
          get camera() { return core.camera(); },
          get weights() { return core.getWeights(); },
          setOpacity(value) { canvas.style.opacity = String(Math.max(0, Math.min(1, Number(value) || 0))); },
          /**
           * 演示模式：真实对话大部分时间是静止的，用它随时观察动画。
           *   __SCIFI_COMPASS__.demo.start()      持续模拟
           *   __SCIFI_COMPASS__.demo.stop()
           *   __SCIFI_COMPASS__.demo.fire('read'|'edit'|'search'|'tool'|'stream'|'reply'|'parallel')
           */
          demo: {
            start() { demoOn = true; sim.setAuto(true); console.log(LOG, "demo on"); },
            stop() { demoOn = false; sim.setAuto(false); console.log(LOG, "demo off"); },
            fire(kind) { sim.fire(kind); core.pulse(0.3); },
            get state() { return { on: demoOn, ...sim.getState() }; },
          },
          canvas,
        };

        console.log(LOG, "chord core mounted on shell.overlay", core.stats());

        return () => {
          stop();
          ro.disconnect();
          window.removeEventListener("resize", remeasure);
          document.removeEventListener("visibilitychange", onVisibility);
          detachSessions();
          core.dispose();
          delete window.__SCIFI_COMPASS__;
        };
      }, []);

      // ---- 拖动整体平移 ----
      const onDragDown = (event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        dragStart.current = { x: event.clientX, y: event.clientY, baseX: offset.x, baseY: offset.y };
        setDragging(true);
      };

      const onDragMove = (event) => {
        if (!dragging) return;
        const dx = dragStart.current.baseX + (event.clientX - dragStart.current.x);
        const dy = dragStart.current.baseY + (event.clientY - dragStart.current.y);
        // 用按钮的位置做边界：保证右上角那两颗按钮不会被拖出屏幕
        const bx = ui.btn ? ui.btn.x : window.innerWidth / 2;
        const by = ui.btn ? ui.btn.y : window.innerHeight / 2;
        const pad = 26;
        const minX = Math.max(-window.innerWidth * 0.42, pad - bx);
        const maxX = Math.min(window.innerWidth * 0.42, window.innerWidth - pad - bx);
        const minY = Math.max(-window.innerHeight * 0.42, pad - by);
        const maxY = Math.min(window.innerHeight * 0.42, window.innerHeight - pad - by);
        setOffset({
          x: Math.max(minX, Math.min(maxX, dx)),
          y: Math.max(minY, Math.min(maxY, dy)),
        });
      };

      const onDragUp = (event) => {
        if (!dragging) return;
        setDragging(false);
        if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      };

      // ---- 位移动画：最小化飞角，或按拖动偏移平移 ----
      react.useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || !ui.mini) return;
        canvas.style.transformOrigin = "50% 50%";
        canvas.style.transition = dragging
          ? "none"
          : "transform .72s cubic-bezier(.4,0,.2,1), opacity .5s ease";
        if (minimized) {
          const dx = ui.mini.x - window.innerWidth / 2;
          const dy = ui.mini.y - window.innerHeight / 2;
          canvas.style.transform = `translate(${dx}px, ${dy}px) scale(${ui.scale})`;
        } else {
          canvas.style.transform = `translate(${offset.x}px, ${offset.y}px) scale(1)`;
        }
      }, [minimized, ui, offset, dragging]);

      // ---- 悬停计时恢复 ----
      const cancelHold = () => {
        if (holdRef.current.raf) cancelAnimationFrame(holdRef.current.raf);
        holdRef.current.raf = 0;
        const ring = ringRef.current;
        if (ring) ring.setAttribute("stroke-dashoffset", String(ring.dataset.circumference));
      };

      const startHold = () => {
        cancelHold();
        holdRef.current.start = performance.now();
        const tick = (now) => {
          const p = Math.min(1, (now - holdRef.current.start) / RESTORE_HOLD_MS);
          const ring = ringRef.current;
          if (ring) {
            const c = Number(ring.dataset.circumference);
            ring.setAttribute("stroke-dashoffset", String(c * (1 - p)));
          }
          if (p >= 1) {
            holdRef.current.raf = 0;
            setMinimized(false);
            return;
          }
          holdRef.current.raf = requestAnimationFrame(tick);
        };
        holdRef.current.raf = requestAnimationFrame(tick);
      };

      react.useEffect(() => () => cancelHold(), []);

      const elements = [
        react.createElement("style", { key: "style" }, STYLE),
        react.createElement("canvas", {
          key: "canvas",
          ref: canvasRef,
          "data-dsh-scifi-compass": TAG,
          "aria-hidden": "true",
          style: {
            position: "fixed",
            inset: 0,
            width: "100%",
            height: "100%",
            display: "block",
            pointerEvents: "none",
            zIndex: 0,
          },
        }),
      ];

      if (!minimized) {
        // 拖动钮：按住可以整体平移这张图，方便让开中间看对话
        elements.push(react.createElement("button", {
          key: "drag",
          type: "button",
          className: "halflab-btn",
          title: "Drag to move diagram",
          "aria-label": "Drag to move diagram",
          onPointerDown: onDragDown,
          onPointerMove: onDragMove,
          onPointerUp: onDragUp,
          onPointerCancel: onDragUp,
          style: ui.btn
            ? { left: (ui.btn.x - 40 + offset.x) + "px", top: (ui.btn.y + offset.y) + "px", cursor: "grab" }
            : { left: "50%", top: "50%", opacity: 0, pointerEvents: "none" },
        },
        // 四向箭头
        react.createElement("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" },
          react.createElement("path", { d: "M8 2v12M2 8h12" }),
          react.createElement("path", { d: "M6 4l2-2 2 2M6 12l2 2 2-2M4 6L2 8l2 2M12 6l2 2-2 2" }),
        )));

        elements.push(react.createElement("button", {
          key: "toggle",
          type: "button",
          className: "halflab-btn",
          title: "Minimize diagram",
          "aria-label": "Minimize diagram",
          onClick: () => {
            // 最小化前重新量一次：面板可能刚被拖动/切换过
            if (coreRef.current) setUi(measureLayout(coreRef.current));
            setMinimized(true);
          },
          style: ui.btn
            ? { left: (ui.btn.x + offset.x) + "px", top: (ui.btn.y + offset.y) + "px" }
            : { left: "50%", top: "50%", opacity: 0, pointerEvents: "none" },
        },
        // 向内收拢的双箭头
        react.createElement("svg", { viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" },
          react.createElement("path", { d: "M6 10 3 13M3 10v3h3" }),
          react.createElement("path", { d: "M10 6l3-3M13 9V6h-3" }),
        )));
      } else {
        const r = MINI_DIAMETER / 2 - 2;
        const circumference = 2 * Math.PI * r;
        const box = MINI_DIAMETER;
        elements.push(react.createElement("div", {
          key: "mini",
          className: "halflab-mini",
          role: "button",
          tabIndex: 0,
          title: "Hold to restore",
          "aria-label": "Hold to restore the chord diagram",
          onPointerEnter: startHold,
          onPointerLeave: cancelHold,
          onFocus: startHold,
          onBlur: cancelHold,
          style: { left: ui.mini.x + "px", top: ui.mini.y + "px", width: box + "px", height: box + "px" },
        },
        react.createElement("svg", { className: "ring", viewBox: `0 0 ${box} ${box}`, width: box, height: box },
          react.createElement("circle", { className: "track", cx: box / 2, cy: box / 2, r }),
          react.createElement("circle", {
            ref: ringRef,
            className: "prog",
            cx: box / 2,
            cy: box / 2,
            r,
            strokeDasharray: circumference,
            strokeDashoffset: circumference,
            "data-circumference": circumference,
          }),
        ),
        react.createElement("span", { className: "halflab-tip" }, "HOLD TO RESTORE")));
      }

      return react.createElement(react.Fragment, null, elements);
    }

    function apply(ctx) {
      clientCtx = ctx;
      try {
        ctx.slots.inject("shell.overlay", () =>
          ctx.slots.register(
            {
              name: "shell.overlay",
              id: "scifi-compass",
              order: -100,
              inject: () => ({}),
            },
            Stage
          )
        );
        console.log(LOG, "apply() done — registered shell.overlay (chord)");
      } catch (error) {
        console.error(LOG, "apply() failed:", error);
      }
    }

    // #endregion

    exports.inject = ["slots", "sessions"];
    exports.apply = apply;
    return module.exports;
  },
});
