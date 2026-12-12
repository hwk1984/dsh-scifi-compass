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
export function classifyTool(name) {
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
export function createDriver(sink, options = {}) {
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
