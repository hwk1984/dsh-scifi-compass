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
