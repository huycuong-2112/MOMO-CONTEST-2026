import { useEffect, useRef, useState } from 'react'
import { Icon } from '../components/ui'
import { demoApi, newRequestKey, type ChatMessage, type Contact } from '../lib/demo'
import { useDemoRequest } from './useDemoRequest'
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

export function Chat({ account, contact, openBill }: { account: string; contact: Contact; openBill: (id: string) => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>()
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  // Gửi lại đúng nội dung cũ thì dùng lại mã, để không thành hai tin. Sửa nội dung là tin khác.
  const [key, setKey] = useState(newRequestKey)
  const request = useDemoRequest()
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
    if (!text.trim()) return
    void request.run(signal => demoApi.sendMessage(contact.id, text, key, signal, account), () => change(''))
  }
  return <>
    <div className="stack message-screen" ref={list} role="log" aria-label={'Tin nhắn với ' + contact.name}>
      {!messages ? !error && <p role="status">Đang tải…</p> : !messages.length && <p className="timestamp">Hãy gửi tin nhắn đầu tiên cho {contact.name}.</p>}
      {messages?.map(item => {
        const bill = billIn(item.text)
        return <div key={item.id} className={'bubble chat-bubble' + (item.mine ? ' mine' : '')}>
          <span>{item.text}</span>{bill && <button onClick={() => openBill(bill)}>Mở hóa đơn</button>}
          <time>{new Date(item.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</time></div>
      })}
    </div>
    <div className="chat-bottom">
      {(request.error || error) && <p className="error" role="alert">{request.error || error}</p>}
      <form className="thread-compose" onSubmit={send}>
        <input aria-label={'Nhắn cho ' + contact.name} placeholder="Tin nhắn" maxLength={1000} autoComplete="off" readOnly={request.busy}
          value={text} onChange={event => change(event.target.value)}/>
        <button className="icon-button" aria-label="Gửi tin nhắn" disabled={request.busy || !text.trim()}><Icon name="send"/></button>
      </form>
    </div>
  </>
}
