import { useEffect, useReducer, useRef, useState } from 'react'
import { aiProvider, askConsent, onConsentChange, pendingConsent, savedChoice, sendsData, type AiProvider } from '../lib/consent'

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
    {asking?.voice && <VoiceDialog answer={asking.answer}/>}
    {asking && !asking.voice && <ConsentDialog provider={asking.provider} answer={asking.answer}/>}
  </>
}

function VoiceDialog({ answer }: { answer: (choice?: 'yes' | 'no') => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className="consent-dialog" aria-labelledby="voice-title" onCancel={event => { event.preventDefault(); answer() }}>
    <h2 id="voice-title">Gửi giọng nói cho Groq?</h2>
    <p>Khi bạn bấm mic, app ghi âm tối đa <b>30 giây</b> rồi gửi đoạn ghi âm tới Groq (dịch vụ AI tại Mỹ) để chuyển thành chữ. <b>Giọng nói là dữ liệu cá nhân</b>, nên đừng nói thông tin nhạy cảm và tránh thu tiếng người khác.</p>
    <ul>
      <li>Mic chỉ bật sau khi bạn bấm, và tắt khi bạn bấm <b>Xong</b>. App không lưu đoạn ghi âm.</li>
      <li>Bạn xem và sửa chữ trước khi gửi. Giọng nói không tự chuyển tiền.</li>
      <li>Mặc định Groq không lưu đoạn ghi âm. Groq có thể tạm ghi lại tối đa 30 ngày, hoặc lâu hơn nếu luật yêu cầu, để xử lý sự cố hay điều tra lạm dụng. <a href="https://console.groq.com/docs/your-data" target="_blank" rel="noreferrer">Xem chính sách</a></li>
      <li>Muốn rút lại, bấm nút <b>AI</b> đầu trang rồi chọn <b>Chỉ dùng bộ luật</b>.</li>
    </ul>
    <div className="consent-actions"><button onClick={() => answer('no')}>Không, tôi sẽ nhập tay</button>
      <button className="primary" onClick={() => answer('yes')}>Đồng ý gửi giọng nói</button></div>
  </dialog>
}

function ConsentDialog({ provider, answer }: { provider: AiProvider; answer: (choice?: 'yes' | 'no') => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])
  const groq = provider.name === 'groq'
  return <dialog ref={dialog} className="consent-dialog" aria-labelledby="consent-title" onCancel={event => { event.preventDefault(); answer() }}>
    <h2 id="consent-title">{sendsData(provider) ? 'Cho ' + provider.label + ' đọc dữ liệu để trả lời?' : 'Dùng ' + provider.label + ' để hiểu câu của bạn?'}</h2>
    <p>Nếu đồng ý, câu bạn <b>nhập hoặc nói với Pay Agent</b> sẽ được gửi tới {provider.label}{groq && ' (dịch vụ AI tại Mỹ)'}. {sendsData(provider) ? <>Để trả lời, app cũng gửi <b>dữ liệu liên quan của người dùng máy này</b>. Khi trò chuyện, app gửi lại tối đa 4 lượt hỏi đáp gần nhất, gồm cả câu trả lời có số liệu.</>
      : <>Câu này có thể có tên người và số tiền, nên đừng nhập thông tin nhạy cảm. Khi trò chuyện, app gửi lại tối đa 4 lượt hỏi đáp gần nhất với {provider.label} để giữ mạch chuyện.</>}</p>
    <ul>
      {sendsData(provider) ? <>
        <li><b>Có thể gửi:</b> số dư, giao dịch, bill, khoản nợ, thông báo, hồ sơ (số điện thoại, email, số tài khoản), và tin nhắn của bạn, kể cả tin người khác gửi cho bạn.</li>
        <li><b>Không gửi:</b> ảnh màn hình, dữ liệu QR, mã đăng nhập, và dữ liệu riêng của người khác mà máy này không xem được.</li>
        <li><b>Đây là app demo. Chỉ dùng dữ liệu giả</b>, đừng nhập thông tin thật của bạn hay người khác.</li>
      </> : <li><b>Không gửi kèm:</b> số dư, tài khoản ngân hàng, dữ liệu QR, danh sách nợ và tin nhắn giữa người dùng.</li>}
      {groq && <li>Mặc định Groq không lưu nội dung này. Groq có thể tạm ghi lại tối đa 30 ngày, hoặc lâu hơn nếu luật yêu cầu, để xử lý sự cố hay điều tra lạm dụng. <a href="https://console.groq.com/docs/your-data" target="_blank" rel="noreferrer">Xem chính sách</a></li>}
      <li>Nếu không đồng ý, app vẫn chạy bằng bộ luật có sẵn. Bạn có thể đổi lựa chọn ở nút <b>AI</b> đầu trang.</li>
    </ul>
    <div className="consent-actions"><button onClick={() => answer('no')}>Chỉ dùng bộ luật</button>
      <button className="primary" onClick={() => answer('yes')}>Đồng ý dùng {provider.label}</button></div>
  </dialog>
}
