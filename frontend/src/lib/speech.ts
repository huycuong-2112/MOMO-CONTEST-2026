type SpeechResult = { results: ArrayLike<ArrayLike<{ transcript: string }>> }
type Recognition = {
  lang: string; interimResults: boolean
  onresult: ((event: SpeechResult) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start(): void; stop(): void; abort(): void
}
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }
export function listen(onText: (text: string) => void, onError: (message: string) => void, onEnd: () => void) {
  const browser = window as SpeechWindow
  const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition
  if (!Speech) throw new Error('Trình duyệt chưa hỗ trợ mic. Bạn có thể nhập hoặc dùng câu mẫu.')
  const mic = new Speech()
  mic.lang = 'vi-VN'
  mic.interimResults = true
  mic.onresult = event => onText(Array.from(event.results, item => item[0]?.transcript ?? '').join(' ').trim())
  mic.onerror = () => onError('Không nghe được từ mic. Bạn có thể nhập hoặc dùng câu mẫu.')
  mic.onend = onEnd
  mic.start()
  return { stop: () => mic.stop(), cancel: () => { mic.onend = null; mic.onerror = null; mic.onresult = null; mic.abort() } }
}
