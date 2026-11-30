import { useEffect, useReducer, useRef, useState } from 'react'
import { aiProvider, askConsent, onConsentChange, pendingConsent, savedChoice, type AiProvider } from '../lib/consent'

/** Nút xem và đổi lựa chọn, kèm bảng hỏi trước khi gửi câu đầu tiên. Không có AI bên ngoài thì không hiện gì. */
export function AiConsent() {
  const [provider, setProvider] = useState<AiProvider>()
  const [, refresh] = useReducer((value: number) => value + 1, 0)
  useEffect(() => {
    let active = true
    const load = () => { refresh(); aiProvider().then(value => { if (active) setProvider(value) }, () => { /* Lần gửi sau sẽ thử lại. */ }) }
    load()
    const stop = onConsentChange(load)
    return () => { active = false; stop() }
  }, [])
  const asking = pendingConsent()
  return <>
    {provider && provider.name !== 'rules' && <button onClick={() => void askConsent(provider)}>
      AI: {savedChoice(provider) === 'yes' ? provider.label : 'Bộ luật'}</button>}
    {asking && <ConsentDialog provider={asking.provider} answer={asking.answer}/>}
  </>
}

function ConsentDialog({ provider, answer }: { provider: AiProvider; answer: (choice?: 'yes' | 'no') => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])
  const groq = provider.name === 'groq'
  return <dialog ref={dialog} className="consent-dialog" aria-labelledby="consent-title" onCancel={event => { event.preventDefault(); answer() }}>
    <h2 id="consent-title">Dùng {provider.label} để hiểu câu của bạn?</h2>
    <p>Nếu đồng ý, câu bạn <b>nhập hoặc nói với Pay Agent</b> sẽ được gửi tới {provider.label}{groq && ' (dịch vụ AI tại Mỹ)'}. Câu này có thể có tên người và số tiền, nên đừng nhập thông tin nhạy cảm. Khi trò chuyện, app gửi lại tối đa 4 lượt hỏi đáp gần nhất với {provider.label} để giữ mạch chuyện.</p>
    <ul>
      <li><b>Không gửi kèm:</b> số dư, tài khoản ngân hàng, dữ liệu QR, danh sách nợ và tin nhắn giữa người dùng.</li>
      {groq && <li>Mặc định Groq không lưu câu này. Groq có thể tạm ghi lại tối đa 30 ngày, hoặc lâu hơn nếu luật yêu cầu, để xử lý sự cố hay điều tra lạm dụng. <a href="https://console.groq.com/docs/your-data" target="_blank" rel="noreferrer">Xem chính sách</a></li>}
      <li>Nếu không đồng ý, app vẫn chạy bằng bộ luật có sẵn. Bạn có thể đổi lựa chọn ở nút <b>AI</b> đầu trang.</li>
    </ul>
    <div className="consent-actions"><button onClick={() => answer('no')}>Chỉ dùng bộ luật</button>
      <button className="primary" onClick={() => answer('yes')}>Đồng ý dùng {provider.label}</button></div>
  </dialog>
}
