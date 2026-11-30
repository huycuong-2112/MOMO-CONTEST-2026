// Câu của người dùng chỉ được gửi tới AI bên ngoài khi họ đồng ý. Backend cũng kiểm tra header này.
export type AiProvider = { name: string; label: string }
type Choice = 'yes' | 'no'
const storageKey = 'pay-agent-ai-consent-v1'
const labels: Record<string, string> = { groq: 'Groq', external: 'API AI của nhóm', rules: 'Bộ luật' }
export const providerLabel = (name: string) => labels[name] ?? name

let memory = ''
let loading: Promise<AiProvider> | undefined
let asking: { provider: AiProvider; promise: Promise<boolean>; answer: (choice?: Choice) => void } | undefined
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
// Lựa chọn gắn với tên provider, nên đổi sang dịch vụ khác thì phải hỏi lại.
export function savedChoice(provider: AiProvider): Choice | undefined {
  let saved = memory
  try { saved = localStorage.getItem(storageKey) ?? memory } catch { /* Dùng lựa chọn tạm trong bộ nhớ. */ }
  return saved === provider.name + ':yes' ? 'yes' : saved === provider.name + ':no' ? 'no' : undefined
}
/** Hỏi người dùng. Đóng bảng mà không chọn thì giữ lựa chọn cũ. Chưa từng chọn thì lần này dùng bộ luật. */
export function askConsent(provider: AiProvider): Promise<boolean> {
  if (asking) return asking.promise
  let resolve = (_: boolean) => {}
  const promise = new Promise<boolean>(done => { resolve = done })
  asking = { provider, promise, answer(choice) {
    if (choice) {
      memory = provider.name + ':' + choice
      try { localStorage.setItem(storageKey, memory) } catch { /* Chỉ nhớ tới khi tải lại trang. */ }
    }
    asking = undefined
    resolve(savedChoice(provider) === 'yes')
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
  return allowed ? { 'X-AI-Consent': provider.name } : {}
}
