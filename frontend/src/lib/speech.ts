import { aiProvider } from './consent'
import { api } from './api'

type SpeechResult = { results: ArrayLike<ArrayLike<{ transcript: string }>> }
type Recognition = {
  lang: string; interimResults: boolean
  onresult: ((event: SpeechResult) => void) | null
  onerror: ((event?: { error?: string }) => void) | null
  onend: (() => void) | null
  start(): void; stop(): void; abort(): void
}
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }
// Lỗi của dịch vụ giọng nói trong trình duyệt mà Groq làm thay được. Lỗi quyền mic thì Groq cũng không giúp được.
const serviceErrors = ['network', 'service-not-allowed', 'language-not-supported']
/** starting: xin quyền. listening: đang nghe. working: Groq đang chuyển thành chữ. */
export type MicState = 'idle' | 'starting' | 'listening' | 'working'
type Events = { text: (text: string) => void; error: (message: string) => void; state: (state: MicState) => void }

const maxSeconds = 30
const typed = ' Bạn có thể nhập bằng tay.'
const browserErrors: Record<string, string> = {
  network: 'Trình duyệt không kết nối được dịch vụ giọng nói (Brave thường chặn). Hãy bật Groq để dùng mic.',
  'service-not-allowed': 'Trình duyệt không cho dùng dịch vụ giọng nói. Hãy bật Groq để dùng mic.',
  'not-allowed': 'Quyền mic đang bị chặn. Hãy cho phép mic ở biểu tượng cạnh thanh địa chỉ.',
  'audio-capture': 'Không lấy được âm thanh. Kiểm tra mic của máy.',
  'no-speech': 'Không nghe thấy giọng nói. Hãy nói to, gần mic hơn.',
}
const deviceErrors: Record<string, string> = {
  NotAllowedError: browserErrors['not-allowed'],
  NotFoundError: 'Không tìm thấy mic trên máy này.',
  NotReadableError: 'Mic đang được ứng dụng khác dùng. Hãy đóng ứng dụng đó rồi thử lại.',
}

/** Ưu tiên giọng nói có sẵn của trình duyệt (Chrome, Edge): hiện chữ ngay khi nói, không cần key.
 * Trình duyệt không hỗ trợ, là Brave, hoặc dịch vụ giọng nói lỗi thì ghi âm rồi nhờ Groq chuyển thành chữ. */
export function listen(account: string, on: Events) {
  let cancelled = false
  let stop = () => { /* Chưa bắt đầu nghe. */ }
  let abort = () => { /* Chưa có gì để hủy. */ }
  const fail = (message: string) => { if (!cancelled) { on.state('idle'); on.error(message) } }

  function useBrowser(fallback?: () => void) {
    const browser = window as SpeechWindow
    const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition
    if (!Speech) return fail('Trình duyệt chưa hỗ trợ mic. Hãy bật Groq để dùng mic.' + typed)
    const mic = new Speech()
    let heard = false
    mic.lang = 'vi-VN'
    mic.interimResults = true
    mic.onresult = event => { heard = true; on.text(Array.from(event.results, item => item[0]?.transcript ?? '').join(' ').trim()) }
    mic.onerror = event => {
      const code = event?.error ?? ''
      if (fallback && !heard && serviceErrors.includes(code)) { abort(); return fallback() }
      fail((browserErrors[code] ?? 'Không nghe được từ mic.') + typed)
    }
    mic.onend = () => on.state('idle')
    stop = () => mic.stop()
    abort = () => { mic.onend = null; mic.onerror = null; mic.onresult = null; mic.abort() }
    on.state('listening')
    mic.start()
  }

  async function useGroq(provider: string) {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      return fail('Mic chỉ dùng được khi mở app bằng localhost hoặc HTTPS.' + typed)
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const release = () => stream.getTracks().forEach(track => track.stop())
    if (cancelled) return release()
    const controller = new AbortController()
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(item => MediaRecorder.isTypeSupported(item))
    const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
    const parts: Blob[] = []
    const timer = window.setTimeout(() => stop(), maxSeconds * 1000)
    recorder.ondataavailable = event => { if (event.data.size) parts.push(event.data) }
    recorder.onerror = () => { window.clearTimeout(timer); release(); fail('Không ghi âm được.' + typed) }
    recorder.onstop = async () => {
      window.clearTimeout(timer)
      release() // tắt mic ngay, trước khi chờ Groq
      if (cancelled) return
      on.state('working')
      try {
        // Đoạn ghi âm chỉ nằm trong bộ nhớ, gửi xong là bỏ.
        const result = await api<{ text: string }>(account, 'POST', '/agent/transcriptions', {
          raw: new Blob(parts, { type: recorder.mimeType }), signal: controller.signal,
          headers: { 'Content-Type': recorder.mimeType, 'X-AI-Voice-Consent': provider },
        })
        if (cancelled) return
        on.state('idle')
        on.text(result.text)
      } catch (error) { fail((error as Error).message) }
    }
    stop = () => { if (recorder.state !== 'inactive') recorder.stop() }
    abort = () => { window.clearTimeout(timer); controller.abort(); stop(); release() }
    recorder.start()
    on.state('listening')
  }

  on.state('starting')
  void (async () => {
    try {
      const provider = await aiProvider().catch(() => undefined)
      if (cancelled) return
      const browser = window as SpeechWindow & { navigator: Navigator & { brave?: unknown } }
      const native = !!(browser.SpeechRecognition ?? browser.webkitSpeechRecognition) && !browser.navigator.brave
      if (provider?.name !== 'groq') return useBrowser()
      const groq = () => { useGroq(provider.name).catch(error => fail((deviceErrors[(error as Error).name] ?? 'Không mở được mic.') + typed)) }
      if (native) return useBrowser(groq)
      await useGroq(provider.name)
    } catch (error) { fail((deviceErrors[(error as Error).name] ?? 'Không mở được mic.') + typed) }
  })()
  return { stop: () => stop(), cancel() { if (!cancelled) { cancelled = true; abort(); on.state('idle') } } }
}
