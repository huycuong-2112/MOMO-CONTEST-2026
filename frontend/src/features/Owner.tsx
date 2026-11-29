import { useEffect, useRef, useState } from 'react'
import { AppHeader, Icon } from '../components/ui'
import { AgentSheet, Inbox } from './PhoneHome'
import { demoApi, money, newDraft, type Bill, type Role } from '../lib/demo'
import { listen } from '../lib/speech'
import { useDemoRequest } from './useDemoRequest'
import type { UpdateGuide } from '../routes/App'

type ManagerView = 'draft' | 'review' | 'bill' | 'edit' | 'copied' | 'inbox' | 'thread' | 'remind' | 'sent'
type EditField = 'total' | 'title' | 'note' | 'owner' | 'occurredAt'
const editLabels: Record<EditField,string> = { total: 'Tổng bill', title: 'Tên bill', note: 'Khoản chi · Ghi chú', owner: 'Chủ bill', occurredAt: 'Thời gian chi' }
export function BillManager({ role, bill, empty, back, update }: { role: Role; bill?: Bill; empty: boolean; back: () => void; update: UpdateGuide }) {
  const [view, setView] = useState<ManagerView>(bill ? 'bill' : 'draft')
  const [draft, setDraft] = useState<Bill>(() => bill ?? { ...newDraft(), owner: role === 'owner' ? 'Mai' : 'Lan', ...(empty ? { title: '', note: '' } : {}) })
  const [field, setField] = useState<EditField>()
  const [editedValue, setEditedValue] = useState('')
  const [recipient, setRecipient] = useState('')
  const [adjusting, setAdjusting] = useState<string>()
  const adjustedPerson = draft.people.find(person => person.id === adjusting)
  const [pasted, setPasted] = useState('')
  const [shared, setShared] = useState(false)
  const [link, setLink] = useState('')
  const [linkOpen, setLinkOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [voice, setVoice] = useState(false)
  const [choosingInput, setChoosingInput] = useState(empty && !bill)
  const [listening, setListening] = useState(false)
  const [said, setSaid] = useState('')
  const [message, setMessage] = useState('')
  const mic = useRef<ReturnType<typeof listen> | null>(null)
  const request = useDemoRequest()
  useEffect(() => () => mic.current?.cancel(), [])
  const reminding = draft.people.find(person => person.id === recipient)
  const outstanding = draft.people.reduce((sum, person) => sum + (person.paid ? 0 : person.amount), 0)
  function goBack() {
    request.clear(); setMessage(''); setLinkOpen(false)
    if (view === 'draft' || view === 'bill') back()
    else if (view === 'review') setView('draft')
    else if (view === 'edit') { if (field) setField(undefined); else setView('review') }
    else if (view === 'inbox') setView('copied')
    else if (view === 'thread') setView('inbox')
    else setView('bill')
  }
  function displayField(key: EditField) {
    if (key === 'total') return money(draft.total)
    return draft[key] || (key === 'occurredAt' ? '29/11/2026 · 19:30' : '—')
  }
  const allocated = draft.people.reduce((sum, person) => sum + person.amount, 0)
  function review(event: React.FormEvent) {
    event.preventDefault()
    const base = Math.floor(draft.total / draft.people.length)
    const extra = draft.total % draft.people.length
    if (allocated !== draft.total) setDraft({ ...draft, people: draft.people.map((person, index) => ({ ...person, amount: base + (index < extra ? 1 : 0) })) })
    setView('review'); setVoice(false)
    update('group', 2, 'Kiểm tra từng phần tiền rồi xác nhận tạo bill.')
  }
  function applyVoice() {
    const chunks = said.trim().match(/^(.*?)[, ]+([\d.]+)(?:\s*(?:đồng|₫))?/i)
    const title = chunks?.[1]?.replace(/^(?:tạo bill|tạo hóa đơn)\s*/i, '').trim()
    if (chunks && title) {
      const total = Number(chunks[2].replaceAll('.', ''))
      if (Number.isSafeInteger(total) && total > 0) setDraft(previous => ({ ...previous, title, total }))
    }
    setVoice(false); setChoosingInput(false); setMessage('Đã đưa nội dung vào bản nháp. Kiểm tra lại cách chia.')
    update('group', 1, 'Kiểm tra thông tin rồi bấm Xem cách chia.')
  }
  function record() {
    if (listening) { mic.current?.stop(); return }
    try { mic.current = listen(setSaid, request.setError, () => setListening(false)); setListening(true) }
    catch (error) { request.setError((error as Error).message) }
  }
  function createBill() {
    update('group', 3, 'Đang lưu hóa đơn…')
    void request.run(signal => demoApi.createBill({ ...draft, createdBy: role }, signal), item => {
      setDraft(item); setView('bill')
      update('group', 4, 'Bấm Hỏi AI lấy link để chia sẻ bill.')
    }, () => update('group', 3, 'Kiểm tra bản nháp rồi thử tạo lại.', true))
  }
  function getLink() {
    setLinkOpen(true); setCopied(false); setLink('')
    void request.run(signal => demoApi.link(draft.id, signal), url => {
      setLink(url); update('group', 5, 'Sao chép link hoặc thử nhắc người chưa trả.')
    }, () => update('group', 4, 'Thử lấy link lại.', true))
  }
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true); setLinkOpen(false); setView('copied')
    } catch { request.setError('Chọn đường dẫn trong ô để sao chép thủ công.') }
  }
  function remind(personId: string) {
    setMessage('')
    void request.run(signal => demoApi.remind(draft.id, personId, signal), item => {
      setDraft(item); setView('sent')
      setMessage('Đã nhắc trả · Mô phỏng'); update('group', 6, 'Đã gửi lời nhắc mô phỏng.')
    }, () => update('group', 5, 'Thử nhắc lại.', true))
  }
  const screenTitle: Record<ManagerView,string> = { draft: 'Tạo bill', review: 'Kiểm tra cách chia', bill: 'Chi tiết bill', edit: 'Sửa bản nháp', copied: 'Chia sẻ link', inbox: 'Tin nhắn', thread: 'Tin nhắn', remind: 'Nhắc trả', sent: 'Đã gửi lời nhắc' }
  return <>
      {view !== 'inbox' && <AppHeader title={screenTitle[view]} subtitle={view === 'thread' ? 'Linh' : undefined} back={goBack}/>}
      {view === 'inbox' && <Inbox back={goBack} open={() => setView('thread')}/>}
      {view === 'copied' && <div className="stack">
        <div className="card soft stack"><h4 className="success">✓ Đã sao chép link</h4><b>{draft.title}</b><input aria-label="Link hóa đơn" readOnly value={link}/></div>
        <button className="primary" onClick={() => setView('inbox')}>Mở Tin nhắn</button>
        <a href={link} target="_blank" rel="noreferrer">Mở link hóa đơn</a>
      </div>}
      {view === 'thread' && <div className="stack message-screen">
        <p className="timestamp">Hôm nay, 9:38</p><p className="bubble">Bạn gửi mình 85.000 ₫ tiền cà phê nha.</p>
        {shared ? <><div className="card soft"><b>{draft.title}</b><p>{money(draft.total)} · {draft.people.length} người</p><a href={link}>Mở link hóa đơn</a></div><p className="success">✓ Đã gửi link cho Linh</p>
          <button onClick={() => setView('bill')}>Về chi tiết bill</button></> :
          <><button onClick={() => setPasted(link)}>Dán</button><form className="compose" onSubmit={event => {
            event.preventDefault()
            if (pasted.trim() !== link) { request.setError('Dán link của bill này để gửi cho Linh.'); return }
            request.setError(''); setShared(true)
          }}>
            <input aria-label="Tin nhắn" placeholder="Tin nhắn" value={pasted} onChange={event => setPasted(event.target.value)}/>
            <button className="icon-button" disabled={!pasted.trim()} aria-label="Gửi link"><Icon name="send"/></button></form></>}
      </div>}
      {view === 'edit' && <div className="stack">{field ? <>
        <label>{editLabels[field]}<input type={field === 'total' ? 'number' : 'text'} value={editedValue} onChange={event => setEditedValue(event.target.value)}/></label>
        <button className="primary" onClick={() => {
          if (field === 'total' && (!Number.isSafeInteger(Number(editedValue)) || Number(editedValue) < 1)) return request.setError('Nhập tổng bill lớn hơn 0.')
          setDraft({ ...draft, [field]: field === 'total' ? Number(editedValue) : editedValue }); setField(undefined); request.setError('')
        }}>Xong</button>
      </> : <>
        {Object.entries(editLabels).map(([key, label]) => <button className="entry edit-field" key={key} onClick={() => {
          const target = key as EditField
          setField(target); setEditedValue(target === 'total' ? String(draft.total) : displayField(target))
        }}><span><small>{label}</small><b>{displayField(key as EditField)}</b></span><span>Sửa</span></button>)}
        <button className="primary" onClick={() => setView('review')}>Xong</button>
      </>}</div>}
      {(view === 'remind' || view === 'sent') && reminding && <div className="stack">
        <div className="card soft"><h4>{reminding.name}</h4><small>Số tiền còn phải trả</small><p className="amount">{money(reminding.amount)}</p></div>
        {view === 'remind' ? <button className="primary" disabled={request.busy} onClick={() => remind(reminding.id)}>Gửi nhắc trả</button>
          : <button className="primary" onClick={() => { setMessage(''); setView('bill') }}>Xong</button>}
      </div>}
      {view === 'draft' && <form className="stack" onSubmit={review}>
        <button type="button" className="voice" onClick={() => setVoice(!voice)}><Icon name="mic" /> Dùng giọng nói</button>
        {voice && <div className="card stack"><label>Yêu cầu chia tiền<textarea value={said} onChange={event => setSaid(event.target.value)} /></label>
          <button type="button" onClick={record}>{listening ? 'Xong ghi âm' : 'Bấm mic'}</button>
          <button type="button" onClick={() => setSaid('Tạo bill Ăn tối, 360.000 đồng chia cho Mai, Lan và Minh')}>Dùng câu mẫu</button>
          <button type="button" disabled={!said.trim()} onClick={applyVoice}>Dùng bản nháp</button></div>}
        <label>Tên bill<input required placeholder="Nhập tên bill" value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })}/></label>
        <label>Khoản chi · Ghi chú<input placeholder="Thêm ghi chú" value={draft.note} onChange={event => setDraft({ ...draft, note: event.target.value })}/></label>
        <label>Người chia<input key={draft.id + choosingInput} placeholder="Thêm người chia" defaultValue={choosingInput ? '' : draft.people.map(person => person.name).join(', ')} onBlur={event => {
          if (choosingInput && !event.target.value.trim()) return
          if (event.target.value === draft.people.map(person => person.name).join(', ')) return
          const names = event.target.value.split(',').map(name => name.trim()).filter(Boolean)
          if (names.length > 1 && new Set(names.map(name => name.toLowerCase())).size === names.length) setDraft(previous => ({ ...previous, people: names.map((name, index) => ({
            id: name.toLowerCase() === 'lan' ? 'lan' : 'person-' + index, name, amount: 0, reminders: 0, paid: index === 0,
          })) }))
          else { event.target.value = draft.people.map(person => person.name).join(', '); request.setError('Nhập ít nhất hai tên khác nhau, cách nhau bằng dấu phẩy.') }
        }}/></label>
        {choosingInput ? <button type="button" className="primary" onClick={() => {
          setDraft(previous => ({ ...previous, title: previous.title || 'Ăn tối', note: previous.note || newDraft().note }))
          setChoosingInput(false)
        }}>Nhập tay</button> : <button className="primary">Xem cách chia</button>}
      </form>}
      {view === 'review' && <div className="stack">
        <div className="card soft"><h4>{draft.title}</h4><label>Tổng bill (₫)<input type="number" min="1" value={draft.total} onChange={event => setDraft({ ...draft, total: Number(event.target.value) })} /></label><p>{draft.note}</p></div>
        <div className="card stack"><h4>Phần tiền từng người</h4>
          {draft.people.map(person => <div className="split" key={person.id}>
            <span><b>{person.name}</b><small>{person.paid ? 'Phần của bạn' : 'Chưa trả'}</small></span>
            <button onClick={() => { setAdjusting(person.id); setEditedValue(String(person.amount)) }} aria-label={'Sửa phần của ' + person.name}>{money(person.amount)} · Sửa</button>
          </div>)}</div>
        <button onClick={() => { setField(undefined); setView('edit') }}>Sửa bản nháp</button>
        <small>Tổng phần chia {money(allocated)} / {money(draft.total)}</small>
        {allocated !== draft.total && <p role="status" className="error">Tổng phần chia cần khớp với tổng bill.</p>}
        <button className="primary" disabled={request.busy || allocated !== draft.total || draft.total < 1} onClick={createBill}>{request.busy ? 'Đang lưu…' : 'Xác nhận tạo bill'}</button>
      </div>}
      {view === 'bill' && <div className="stack">
        <div className="card soft"><h4>{draft.title}</h4><small>Tổng bill</small><p className="amount">{money(draft.total)}</p><p>Chủ bill · {draft.owner}</p><p>Thời gian chi · {displayField('occurredAt')}</p><p>Còn phải thu · {money(outstanding)}</p></div>
        <button className="primary" disabled={request.busy} onClick={getLink}>Hỏi AI lấy link</button>
        {draft.people.map(person => <div className="card" key={person.id}><div className="split"><b>{person.name}</b><b>{money(person.amount)}</b></div>
          <small>{person.paid ? '✓ Đã trả' : '○ Chưa trả'}{person.reminders > 0 ? ' · ' + person.reminders + ' lần nhắc' : ''}</small>
          {!person.paid && <button className="remind" aria-label={'Nhắc trả ' + person.name} disabled={request.busy} onClick={() => { setRecipient(person.id); setView('remind') }}>Nhắc trả</button>}</div>)}
      </div>}
      {view === 'review' && adjustedPerson && <section className="agent-sheet" aria-label={'Sửa phần của ' + adjustedPerson.name}>
        <div className="handle"/><div className="split"><h4>Sửa phần của {adjustedPerson.name}</h4><button className="icon-button" aria-label="Đóng sửa số tiền" onClick={() => setAdjusting(undefined)}><Icon name="close"/></button></div>
        <label>Số tiền (₫)<input type="number" min="1" value={editedValue} onChange={event => setEditedValue(event.target.value)}/></label>
        <button className="primary" disabled={!Number.isSafeInteger(Number(editedValue)) || Number(editedValue) < 1} onClick={() => {
          setDraft({ ...draft, people: draft.people.map(person => person.id === adjusting ? { ...person, amount: Number(editedValue) } : person) }); setAdjusting(undefined)
        }}>Lưu số tiền</button>
      </section>}
      {message && <p role="status" className="screen-error success">{message}</p>}
      {request.error && <p role="alert" className="screen-error error">{request.error}</p>}
      {linkOpen && <AgentSheet close={() => setLinkOpen(false)}>
        <p className="bubble mine">Lấy link bill vừa tạo</p>
        {link && <div className="card soft stack"><b>Đây là link bill của bạn.</b><input aria-label="Link hóa đơn" readOnly value={link} onFocus={event => event.target.select()} />
          <button onClick={copyLink}>{copied ? 'Đã sao chép' : 'Sao chép'}</button><a href={link} target="_blank" rel="noreferrer">Mở link hóa đơn</a></div>}
        {request.busy && !link && <p role="status">Đang lấy link…</p>}
        {request.error && <p role="alert" className="error">{request.error}</p>}
      </AgentSheet>}
  </>
}
