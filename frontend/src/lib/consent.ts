// Bản demo luôn dùng AI mà backend đang bật, không hỏi từng người. Mọi dữ liệu trong app là dữ liệu giả, và đầu trang
// ghi rõ câu nhắn được gửi cho AI. Backend vẫn chỉ gửi ra ngoài khi có các header bên dưới.
export type AiProvider = { name: string; label: string }
const labels: Record<string, string> = { groq: 'Groq', external: 'API AI của nhóm', rules: 'Bộ luật' }
export const providerLabel = (name: string) => labels[name] ?? name

let loading: Promise<AiProvider> | undefined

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

/** Header gửi kèm mọi câu có thể được chuyển cho AI. Không đọc được cấu hình thì không gửi ra ngoài. */
export async function aiHeaders(): Promise<Record<string, string>> {
  const provider = await aiProvider().catch(() => undefined)
  if (!provider || provider.name === 'rules') return {}
  return { 'X-AI-Consent': provider.name, ...(sendsData(provider) ? { 'X-AI-Data-Consent': provider.name } : {}) }
}
