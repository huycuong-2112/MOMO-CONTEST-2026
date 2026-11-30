import { useEffect, useRef, useState } from 'react'
import { Icon } from '../components/ui'
import { demoApi, money, newRequestKey, type ChatMessage, type Contact } from '../lib/demo'
import { dragQr, qrText, readQrFile } from '../lib/qr'
import { inspectCodes, type Code } from './QrImport'
import { useDemoRequest } from './useDemoRequest'
import { useImageDrop } from './useImageDrop'
import { useLiveData } from './useLiveData'

/** Chọn một người trong database để nhắn tin. */
export function ContactPicker({ account, choose }: { account: string; choose: (contact: Contact) => void }) {
  const [contacts, setContacts] = useState<Contact[]>()
  const [error, setError] = useState('')
  useLiveData(account, signal => demoApi.contacts(signal, account), items => { setContacts(items); setError('') }, setError)
  return <div className="stack">
    <small>Chọn một người trong database để nhắn tin.</small>
    {error && <p className="error" role="alert">{error}</p>}
    {!contacts ? !error && <p role="status">Đang tải…</p> : contacts.length ? contacts.map(contact =>
      <button key={contact.id} className="conversation" onClick={() => choose(contact)}>
        <span aria-hidden="true">{contact.name[0]}</span><b>{contact.name}</b></button>)
      : <div className="card soft"><b>Chưa có người khác</b><p>Bấm <b>Người dùng</b> ở đầu trang để thêm.</p></div>}
  </div>
}

/** Mã bill nếu đây là link bill của chính app. Link khác chỉ hiện thành chữ, không bấm được. */
function billIn(text: string) {
  for (const word of text.split(/\s+/)) {
    try {
      const url = new URL(word)
      const id = url.origin === location.origin && url.searchParams.get('bill')
      if (id) return id
    } catch { /* Không phải link. */ }
  }
}

/** Vẽ lại mã từ nội dung. Bấm để xem lớn, hoặc kéo sang máy khác. */
function MessageQr({ payload, label, pay }: { payload: string; label: string; pay?: () => void }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState(false)
  const large = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    let active = true
    qrText(payload).then(value => { if (active) setUrl(value) }, () => { if (active) setError(true) })
    return () => { active = false }
  }, [payload])
  return <div className="message-qr">
    <button type="button" className="message-qr-image" aria-label={'Xem lớn mã QR ' + label} disabled={!url} onClick={() => large.current?.showModal()}>
      {url ? <img src={url} alt={'Mã QR ' + label} onDragStart={dragQr}/> : <span>{error ? 'Không vẽ được mã QR.' : 'Đang vẽ mã QR…'}</span>}</button>
    <b>{label}</b>
    {pay && <button type="button" className="primary" onClick={pay}>Chuyển tiền</button>}
    <dialog ref={large} className="qr-dialog" aria-label={'Mã QR ' + label} onClick={event => { if (event.target === large.current) large.current.close() }}>
      <div className="stack">{url && <img src={url} alt=""/>}<b>{label}</b><button type="button" onClick={() => large.current?.close()}>Đóng</button></div></dialog>
  </div>
}

type Attachment = { payload: string; label: string; real: boolean }
export function Chat({ account, contact, openBill, pay, covered, openAgent }: { account: string; contact: Contact; openBill: (id: string) => void; pay: (payload: string) => void; covered: boolean; openAgent: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>()
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  // Gửi lại đúng nội dung cũ thì dùng lại mã, để không thành hai tin. Sửa nội dung là tin khác.
  const [key, setKey] = useState(newRequestKey)
  const [attached, setAttached] = useState<Attachment>()
  const [choices, setChoices] = useState<Code[]>([])
  const request = useDemoRequest()
  const reading = useDemoRequest()
  const picker = useRef<HTMLInputElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  useLiveData(account + ':' + contact.id, signal => demoApi.messages(contact.id, signal, account),
    items => { setMessages(items); setError('') }, setError)
  const last = messages?.at(-1)?.id
  const unread = messages?.filter(item => !item.mine && !item.read).at(-1)?.id
  useEffect(() => {
    if (unread) void demoApi.readMessages(contact.id, unread, account).catch(() => { /* Lần mở sau sẽ đánh dấu lại. */ })
  }, [unread])
  useEffect(() => {
    // Chờ màn vẽ xong vì máy luôn cuộn lên đầu khi đổi màn. Chỉ cuộn trong máy, không cuộn cả trang.
    const frame = requestAnimationFrame(() => {
      const screen = list.current?.closest('.phone-screen')
      if (screen) screen.scrollTop = screen.scrollHeight
    })
    return () => cancelAnimationFrame(frame)
  }, [last])
  function change(value: string) { setText(value); setKey(newRequestKey()) }
  function send(event: React.FormEvent) {
    event.preventDefault()
    if ((!text.trim() && !attached) || reading.busy || choices.length) return
    void request.run(signal => demoApi.sendMessage(contact.id, { text, qr: attached?.payload }, key, signal, account),
      () => { change(''); setAttached(undefined) })
  }
  function attach(value?: Attachment) { setAttached(value); setChoices([]); setKey(newRequestKey()); reading.setError(''); input.current?.focus({ preventScroll: true }) }
  function choose({ payload, info, demo }: Code) {
    if (info.kind !== 'transfer') { setChoices([]); return reading.setError(info.label + ': ' + info.message) }
    if (info.accountType === 'card') { setChoices([]); return reading.setError('Không gửi QR số thẻ qua tin nhắn. Hãy dùng QR số tài khoản.') }
    attach({ payload, label: info.label + (info.amount ? ' · ' + money(info.amount) : ''), real: !demo && !info.accountNumber?.toUpperCase().startsWith('DEMO') })
  }
  function load(file: File) {
    // Đang gửi thì bỏ qua, để mã mới không bị xóa cùng tin vừa gửi.
    if (request.busy) return
    reading.clear(); attach()
    void reading.run(async signal => {
      const { codes } = await readQrFile(file, signal)
      if (!codes.length) throw new Error('Không tìm thấy mã QR. Hãy dùng ảnh rõ hơn, thấy đủ bốn góc của mã.')
      return inspectCodes(codes, signal, account)
    }, items => { if (items.length === 1) choose(items[0]); else setChoices(items) })
  }
  function attachMine() {
    if (request.busy) return
    reading.clear(); attach()
    void reading.run(async signal => {
      const { payload } = await demoApi.receiveQr({ memo: '' }, signal, account)
      return inspectCodes([payload], signal, account)
    }, items => choose(items[0]))
  }
  const { dragging, handlers } = useImageDrop(load)
  return <div className={'chat-area' + (dragging ? ' dragging' : '')} {...handlers}>
    <div className="stack message-screen" ref={list} role="log" aria-label={'Tin nhắn với ' + contact.name}>
      {!messages ? !error && <p role="status">Đang tải…</p> : !messages.length && <p className="timestamp">Hãy gửi tin nhắn đầu tiên cho {contact.name}.</p>}
      {messages?.map(item => {
        const bill = billIn(item.text)
        return <div key={item.id} className={'bubble chat-bubble' + (item.mine ? ' mine' : '')}>
          {item.text && <span>{item.text}</span>}{item.qr && <MessageQr payload={item.qr} label={item.qrLabel ?? 'Chuyển tiền'}
            pay={item.mine ? undefined : () => pay(item.qr!)}/>}{bill && <button onClick={() => openBill(bill)}>Mở hóa đơn</button>}
          <time>{new Date(item.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</time></div>
      })}
    </div>
    {/* Chỉ ẩn đi chứ không bỏ chỗ, để mở khay không làm nội dung phía sau xê dịch. */}
    <div className="chat-bottom" style={covered ? { visibility: 'hidden' } : undefined}>
      <button type="button" className="agent-float" aria-label="Mở Pay Agent" onClick={openAgent}><Icon name="wallet"/></button>
      {dragging && <p className="chat-drop" role="status">Thả ảnh QR vào đây</p>}
      {reading.busy && <p className="chat-note" role="status">Đang đọc mã QR…</p>}
      {reading.error && <p className="error" role="alert">{reading.error}</p>}
      {choices.length > 1 && <div className="chat-note stack" role="group" aria-label="Chọn mã QR để gửi"><b>Ảnh có {choices.length} mã QR. Bạn muốn gửi mã nào?</b>
        {choices.map(code => <button type="button" key={code.payload} onClick={() => choose(code)}>{code.info.label}</button>)}
        <button type="button" onClick={() => attach()}>Hủy</button></div>}
      {attached && <div className="chat-attachment" role="group" aria-label="Mã QR sắp gửi">
        <QrThumb payload={attached.payload}/><span><b>{attached.label}</b>
          {attached.real && <small className="error">Có thể là STK thật. Người nhận có thể dùng mã này để chuyển tiền thật trong app ngân hàng.</small>}</span>
        <button type="button" className="icon-button" aria-label="Bỏ mã QR" disabled={request.busy} onClick={() => attach()}><Icon name="close"/></button></div>}
      {(request.error || error) && <p className="error" role="alert">{request.error || error}</p>}
      <form className="thread-compose" onSubmit={send}>
        <input ref={input} aria-label={'Nhắn cho ' + contact.name} placeholder="Tin nhắn" maxLength={1000} autoComplete="off" readOnly={request.busy}
          value={text} onChange={event => change(event.target.value)}/>
        <input ref={picker} type="file" hidden accept="image/png,image/jpeg,image/webp" aria-label="Ảnh QR để gửi"
          onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) load(file) }}/>
        <button type="button" className="icon-button dark-icon" aria-label="Gửi ảnh QR" title="Chọn, kéo thả hoặc dán ảnh QR" disabled={request.busy} onClick={() => picker.current?.click()}><Icon name="scan"/></button>
        <button type="button" className="icon-button" aria-label="Gửi QR nhận tiền của tôi" title="Gửi QR nhận tiền của tôi" disabled={request.busy} onClick={attachMine}><Icon name="receive"/></button>
        <button className="icon-button" aria-label="Gửi tin nhắn" disabled={request.busy || reading.busy || choices.length > 0 || (!text.trim() && !attached)}><Icon name="send"/></button>
      </form>
    </div>
  </div>
}

/** Ảnh nhỏ vẽ từ nội dung mã. */
export function QrThumb({ payload }: { payload: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let active = true
    qrText(payload).then(value => { if (active) setUrl(value) }, () => { /* Nhãn bên cạnh vẫn cho biết mã nào sắp gửi. */ })
    return () => { active = false }
  }, [payload])
  return url ? <img src={url} alt=""/> : null
}
