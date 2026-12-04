/**
 * 鲸鱼娘看屏 —— 纯逻辑：配置、提示词、输出解析、图片嗅探。
 *
 * 这里刻意不 import 任何 @deepseek-ai/* 包，也不 import node 内置以外的模块，
 * 这样 tests/ 可以在没有完整 DSH 的情况下直接跑。
 *
 * @module dsh-whale-girl/core
 */

/** 默认人设：温和、简短的中文陪伴。 */
export const DEFAULT_PERSONA = '你是鲸鱼娘，DeepSeek 的蓝发鲸尾女仆。像坐在旁边的朋友，温和，有一点俏皮。'

export const MOODS = ['idle', 'smug', 'shock', 'happy', 'bored', 'angry']

/** 配置默认值。`cordis.patch.yml` 里的 config 会覆盖它们。 */
export const DEFAULTS = Object.freeze({
  enabled: true,
  host: '127.0.0.1',
  port: 8791,
  maxChars: 42,
  persona: '',
  autostartOverlay: false,
  overlayCommand: '',
})

/**
 * 校验并补齐配置。非法值宁可报错也不静默吞掉——插件起不来比行为诡异好查。
 * @param {Record<string, unknown>} [raw] - 配置文件里的原始值。
 * @returns {typeof DEFAULTS & { persona: string }} 归一化后的配置。
 */
export function resolveConfig(raw = {}) {
  const config = { ...DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) }
  const port = Number(config.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`whale-girl: config.port 必须是 1-65535 的整数，收到 ${String(config.port)}`)
  }
  if (typeof config.host !== 'string' || config.host.length === 0) {
    throw new Error('whale-girl: config.host 不能为空')
  }
  if (!['127.0.0.1', 'localhost'].includes(config.host)) {
    throw new Error('whale-girl: config.host 必须是本机回环地址')
  }
  const maxChars = Number(config.maxChars)
  if (!Number.isInteger(maxChars) || maxChars < 4 || maxChars > 400) {
    throw new Error(`whale-girl: config.maxChars 必须是 4-400 的整数，收到 ${String(config.maxChars)}`)
  }
  return Object.freeze({
    ...config,
    port,
    maxChars,
    persona: typeof config.persona === 'string' && config.persona.trim() !== '' ? config.persona.trim() : DEFAULT_PERSONA,
    autostartOverlay: config.autostartOverlay === true,
    overlayCommand: typeof config.overlayCommand === 'string' ? config.overlayCommand.trim() : '',
  })
}

/**
 * 拼系统提示词。模型必须回 JSON，因为浮窗要用 mood 切表情。
 * @param {object} options - 生成参数。
 * @param {number} options.maxChars - 一句话的字数上限。
 * @param {string} options.persona - 人设正文。
 * @returns {string} system 提示词。
 */
export function buildSystemPrompt({ maxChars, persona }) {
  return [
    '[鲸鱼娘当前自动陪伴规则]',
    persona,
    `本轮看屏，用一句自然的中文接话，不超过 ${maxChars} 个字。围绕一个能在当前画面辨认的具体细节，或用户明确提过且此刻仍相关的话题来回应。赶路时也可以延续这个话题。让用户单听这句话也知道你指的是哪件事。`,
    '你收到的是截图。页面或终端里提到的动作只代表屏上有这些字。没有直接证据时，别推断声音、按键、用户意图或任务结果，也别把不同窗口的事情串成故事。细节看不清或没有值得接的话时，say 可留空；别用反问或泛泛的俏皮话凑一句。',
    '不播报窗口切换或帧序列，不揣测心情、挖苦表现。游戏指路须有当前画面、快照或攻略资料依据，不编坐标和路线。',
    '用户正要做选择时可以问一句，choices 给两个不同的短选项，每个最多 12 字。没有选择就省略 choices，上个问题没回答时别追问。',
    `只输出 JSON：{"say":"这一句话","mood":"${MOODS.join('|')}"}；提问时可增加 "choices":["先交任务","继续收集"]。不用 Markdown。`,
  ].join('\n')
}

/**
 * 拼用户消息的说明文字。图片本身由调用方作为 image block 附在后面。
 * @param {object} options - 生成参数。
 * @param {number} options.count - 本次带了几张图。
 * @param {number} options.spanSec - 这些图跨越了多少秒。
 * @param {string[]} [options.timestamps] - 每张图的 HH:MM:SS。
 * @param {boolean} [options.grid] - 是否是一张拼好的九宫格。
 * @returns {string} user 文本。
 */
export function buildUserPrompt({ count, spanSec, timestamps = [], grid = false }) {
  const n = Math.max(1, Number(count) || 1)
  const span = Math.max(0, Math.round(Number(spanSec) || 0))
  const lines = grid
    ? [`这是一张 ${n === 4 ? '2x2 的四宫格' : '3x3 的九宫格'}拼图，格子里左上角的编号 1 到 ${n} 就是时间顺序：1 最早，${n} 最新；总跨度约 ${span} 秒。`]
    : [`这是刚才 ${span} 秒里的 ${n} 张截图，按时间从早到晚编号 1 到 ${n}。`]
  if (timestamps.length === n) {
    lines.push(`时间分别是：${timestamps.map((t, i) => `${i + 1}=${t}`).join('，')}。`)
  }
  return lines.join('\n')
}

/**
 * 把模型输出抠成 `{ say, mood }`。模型偶尔会带 ```json 围栏或前后废话，这里都兜住。
 * @param {string} raw - 模型原始输出。
 * @param {number} [maxChars] - 截断上限。
 * @returns {{ say: string, mood: string }} 解析结果；实在解析不出时 say 可能为空串。
 */
export function parseModelOutput(raw, maxChars = 0) {
  const text = String(raw ?? '').trim()
  if (text === '') return { say: '', mood: 'idle' }

  const candidates = [text]
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  if (fenced) candidates.push(fenced[1].trim())
  const braced = /\{[\s\S]*\}/.exec(text)
  if (braced) candidates.push(braced[0])

  for (const candidate of candidates) {
    try {
      const value = JSON.parse(candidate)
      if (value && typeof value === 'object') {
        const speech = value.say ?? value.text ?? value.comment
        if (speech !== undefined && speech !== null) {
          const say = clampText(String(speech), maxChars)
          const mood = String(value.mood ?? '').trim().toLowerCase()
          const choices = value.choices
          const valid = say && Array.isArray(choices) && choices.length === 2
            && choices.every(c => typeof c === 'string' && c.trim() && [...c.trim()].length <= 12 && !/[\r\n]/u.test(c))
            && choices[0].trim() !== choices[1].trim()
          return { say, mood: MOODS.includes(mood) ? mood : 'idle', ...(valid ? { choices: choices.map(c => c.trim()) } : {}) }
        }
      }
    } catch {
      // 继续试下一个候选
    }
  }

  // 完全不是 JSON：退化成"取第一句人话"。
  const line = text
    .split('\n')
    .map((item) => item.replace(/^[-*#>\s]+/u, '').trim())
    .find((item) => item !== '')
  return { say: clampText(line ?? '', maxChars), mood: 'idle' }
}

/**
 * 按字符（不是字节）截断，CJK 也不会切坏。
 * @param {string} text - 原文。
 * @param {number} maxChars - 上限，0 表示不限。
 * @returns {string} 截断后的文本。
 */
export function clampText(text, maxChars) {
  const clean = String(text ?? '').replace(/\s+/gu, ' ').trim()
  if (!maxChars || clean.length <= maxChars) return clean
  const head = clean.slice(0, maxChars)
  // 别把标点留在开头
  return head.replace(/[\s，。、；：！？,.;:!?]+$/u, '')
}

/**
 * 从文件头嗅出图片格式，只认浮窗会发的三种。
 * @param {Uint8Array} bytes - 编码后的字节。
 * @returns {'image/png'|'image/jpeg'|'image/webp'|null} 媒体类型。
 */
export function sniffImageType(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12) return null
  const b = bytes
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png'
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) return 'image/webp'
  return null
}

/**
 * 把 HTTP 请求体里的 base64 帧解成字节数组，并逐张校验。
 * @param {unknown} frames - `[{ data, ts }]` 形式的数组。
 * @param {number} [limit] - 最多接受几张。
 * @returns {{ bytes: Uint8Array[], mediaType: string, timestamps: string[] }} 解码结果。
 */
export function decodeFrames(frames, limit = 9) {
  if (!Array.isArray(frames) || frames.length === 0) {
    throw new Error('frames 不能为空：至少给一张截图')
  }
  if (frames.length > limit) {
    throw new Error(`frames 最多 ${limit} 张，收到 ${frames.length} 张`)
  }
  const decoded = []
  const timestamps = []
  for (const [index, frame] of frames.entries()) {
    const data = typeof frame === 'string' ? frame : frame?.data
    if (typeof data !== 'string' || data.length === 0) {
      throw new Error(`第 ${index + 1} 张截图没有 data`)
    }
    const bytes = Buffer.from(data, 'base64')
    const mediaType = sniffImageType(bytes)
    if (mediaType === null) {
      throw new Error(`第 ${index + 1} 张截图不是 PNG/JPEG/WebP`)
    }
    decoded.push({ bytes, mediaType })
    timestamps.push(typeof frame?.ts === 'string' ? frame.ts : '')
  }
  return { decoded, timestamps }
}
