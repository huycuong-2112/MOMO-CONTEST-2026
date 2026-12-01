// Câu của người dùng chỉ được gửi tới AI bên ngoài khi họ đồng ý. Backend cũng kiểm tra header này.
export type AiProvider = { name: string; label: string }
type Choice = 'yes' | 'no'
// v2: Groq nhận cả dữ liệu ví để trả lời. Lựa chọn v1 chỉ đồng ý gửi câu chữ nên phải hỏi lại.
const storageKey = 'pay-agent-ai-consent-v2'
// Đồng ý gửi chữ không bao gồm giọng nói. Chỉ nhớ khi đồng ý, nên lần sau bấm mic vẫn hỏi lại nếu chưa đồng ý.
const voiceKey = 'pay-agent-voice-consent-v1'
const labels: Record<string, string> = { groq: 'Groq', external: 'API AI của nhóm', rules: 'Bộ luật' }
export const providerLabel = (name: string) => labels[name] ?? name

let memory = ''
let voiceMemory = ''
let loading: Promise<AiProvider> | undefined
let asking: { voice: boolean; provider: AiProvider; promise: Promise<boolean>; answer: (choice?: Choice) => void } | undefined
const listeners = new Set<() => void>()
const changed = () => listeners.forEach(listener => listener())
export function onConsentChange(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Provider đang chạy. Lỗi thì lần sau hỏi lại, và lần này không gửi gì ra ngoài. */
export function aiProvider(): Promise<AiProvider> {
  loading ??= fetch('/api/v1/health', { signal: AbortSignal.timeout(5000) }).then(async response => {
    if (!response.ok) throw new Error('Chưa đọc được cấu hình AI.')
    const name = (await response.json() as { agentProvider: string }).agentProvider
    return { name, label: providerLabel(name) }
  }).catch(error => { loading = undefined; throw error })
  return loading
}
/** Chỉ Groq gọi tool và nhận dữ liệu. API AI của nhóm chỉ nhận câu chữ. */
export const sendsData = (provider: AiProvider) => provider.name === 'groq'
// Lựa chọn gắn với tên provider, nên đổi sang dịch vụ khác thì phải hỏi lại.
export function savedChoice(provider: AiProvider): Choice | undefined {
  let saved = memory
  try { saved = localStorage.getItem(storageKey) ?? memory } catch { /* Dùng lựa chọn tạm trong bộ nhớ. */ }
  return saved === provider.name + ':yes' ? 'yes' : saved === provider.name + ':no' ? 'no' : undefined
}
function saveVoice(value: string) {
  voiceMemory = value
  try {
    if (value) localStorage.setItem(voiceKey, value)
    else localStorage.removeItem(voiceKey)
  } catch { /* Chỉ nhớ tới khi tải lại trang. */ }
}
function voiceAllowed(provider: AiProvider) {
  let saved = voiceMemory
  try { saved = localStorage.getItem(voiceKey) ?? voiceMemory } catch { /* Dùng lựa chọn tạm trong bộ nhớ. */ }
  return saved === provider.name
}
/** Hỏi trước khi ghi âm lần đầu. */
export async function askVoiceConsent(provider: AiProvider): Promise<boolean> {
  if (asking) await asking.promise // đang hỏi việc khác thì chờ xong
  return voiceAllowed(provider) || ask(provider, true)
}
/** Hỏi người dùng. Đóng bảng mà không chọn thì giữ lựa chọn cũ. Chưa từng chọn thì lần này dùng bộ luật. */
export async function askConsent(provider: AiProvider): Promise<boolean> {
  if (asking?.voice) await asking.promise
  return ask(provider, false)
}
function ask(provider: AiProvider, voice: boolean): Promise<boolean> {
  if (asking) return asking.promise
  let resolve = (_: boolean) => {}
  const promise = new Promise<boolean>(done => { resolve = done })
  asking = { voice, provider, promise, answer(choice) {
    if (voice) {
      if (choice === 'yes') saveVoice(provider.name)
    } else if (choice) {
      if (choice === 'no') saveVoice('') // tắt AI thì rút luôn đồng ý gửi giọng nói
      memory = provider.name + ':' + choice
      try { localStorage.setItem(storageKey, memory) } catch { /* Chỉ nhớ tới khi tải lại trang. */ }
    }
    asking = undefined
    resolve(voice ? voiceAllowed(provider) : savedChoice(provider) === 'yes')
    changed()
  } }
  changed()
  return promise
}
export const pendingConsent = () => asking

/** Header gửi kèm mọi câu có thể được chuyển cho AI. */
export async function aiHeaders(): Promise<Record<string, string>> {
  const provider = await aiProvider().catch(() => undefined)
  if (!provider || provider.name === 'rules') return {}
  const choice = savedChoice(provider)
  const allowed = choice ? choice === 'yes' : await askConsent(provider)
  if (!allowed) return {}
  return { 'X-AI-Consent': provider.name, ...(sendsData(provider) ? { 'X-AI-Data-Consent': provider.name } : {}) }
}
