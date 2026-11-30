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
const voiceSample = 'Ăn tối 360.000 đồng, chia đều Mai, Lan và Minh.'
function splitEvenly(bill: Bill): Bill {
  const base = Math.floor(bill.total / bill.people.length)
  const extra = bill.total % bill.people.length
  return { ...bill, people: bill.people.map((person, index) => ({ ...person, amount: base + (index < extra ? 1 : 0) })) }
}
function voiceDraft(text: string, previous: Bill): Bill | undefined {
  const match = text.trim().match(/^(.*?)\s+(\d+(?:[., ]\d{3})*)\s*(đồng|₫|vnd|nghìn|ngàn|k)?\s*[,;.\s]*chia\s+(?:đều\s+)?(?:cho\s+)?(.+?)[.!?]*$/iu)
  if (!match) return
  const title = match[1].replace(/^(?:tạo bill|tạo hóa đơn)\s*/iu, '').replace(/[,;]\s*$/, '').trim()
  const total = Number(match[2].replace(/[., ]/g, '')) * (/^(nghìn|ngàn|k)$/iu.test(match[3] ?? '') ? 1000 : 1)
  const names = match[4].split(/,\s*|\s+và\s+/iu).map(name => name.trim()).filter(Boolean)
  if (!title || !Number.isSafeInteger(total) || total < names.length || names.length < 2 ||
    new Set(names.map(name => name.toLocaleLowerCase('vi'))).size !== names.length) return
  const owner = names.find(name => name.toLocaleLowerCase('vi') === previous.owner.toLocaleLowerCase('vi')) ?? names[0]
  const sample = newDraft()
  const note = title === previous.title && total === previous.total && previous.note
    ? previous.note : title === sample.title && total === sample.total ? sample.note : ''
  return splitEvenly({ ...previous, title, owner, total, note, people: names.map((name, index) => ({
    id: name.toLocaleLowerCase('vi') === 'lan' ? 'lan' : 'person-' + index,
    name, amount: 0, paid: name === owner, reminders: 0,
  })) })
}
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
    if (view === 'draft' && voice) { mic.current?.cancel(); setListening(false); setVoice(false) }
    else if (view === 'draft' || view === 'bill') back()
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
    if (allocated !== draft.total) setDraft(splitEvenly(draft))
    showReview()
  }
  function showReview() {
    setView('review'); setVoice(false); setChoosingInput(false); setMessage(''); request.setError('')
    update('group', 2, 'Kiểm tra từng phần tiền rồi xác nhận tạo bill.')
  }
  function applyVoice() {
    const parsed = voiceDraft(said, draft)
    if (!parsed) {
      request.setError('Nhập tên bill, tổng tiền và ít nhất hai tên. Bạn có thể dùng câu mẫu bên dưới.')
      return
    }
    mic.current?.cancel()
    setListening(false); setDraft(parsed); showReview()
  }
  function record() {
    request.setError('')
    if (listening) {
      mic.current?.stop(); setListening(false)
      return
    }
    mic.current?.cancel()
    try {
      mic.current = listen(setSaid, message => { setListening(false); request.setError(message) }, () => setListening(false))
      setListening(true)
    } catch (error) { request.setError((error as Error).message) }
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
  async function copyLink(url = link) {
    try {
      await navigator.clipboard.writeText(url)
      setLink(url)
      setCopied(true); setLinkOpen(false); setView('copied')
    } catch {
      setLink(url); setLinkOpen(true); request.setError('Chọn đường dẫn trong ô để sao chép thủ công.')
    }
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
      {view === 'draft' && voice && <div className="stack bill-voice">
        <button className="voice" type="button" onClick={record}><Icon name="mic"/>{listening ? 'Xong ghi âm' : 'Bấm mic'}</button>
        {listening && <small role="status">Đang nghe… Bấm Xong ghi âm khi bạn nói xong.</small>}
        <div className="card soft"><small>Câu nói mẫu</small><p>“{voiceSample}”</p><button type="button" onClick={() => {
          mic.current?.cancel(); setListening(false); request.setError(''); setSaid(voiceSample)
        }}>Dùng câu mẫu</button></div>
        <label>Yêu cầu chia tiền<textarea placeholder="Nội dung bạn vừa nói…" value={said} onChange={event => setSaid(event.target.value)}/></label>
        <button className="primary" type="button" disabled={!said.trim() || listening} onClick={applyVoice}>Xem cách chia</button>
        <button type="button" onClick={goBack}>Quay lại nhập tay</button>
      </div>}
      {view === 'draft' && !voice && <form className="stack" onSubmit={review}>
        <button type="button" className="voice" onClick={() => { setVoice(true); request.setError('') }}><Icon name="mic" /> Dùng giọng nói</button>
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
      {(view === 'review' || view === 'bill') && <div className="stack bill-overview">
        <h4 className="bill-title">{draft.title}</h4>
        <div className="card soft bill-summary">
          {view === 'review' ? <><small>Tổng bill</small><strong className="amount">{money(draft.total)}</strong>
            <div><small>Ghi chú khoản chi</small><p>{draft.note || '—'}</p></div></> : <>
            <div className="split"><span>Tổng bill</span><strong className="amount">{money(draft.total)}</strong></div>
            <div className="split"><span>Còn phải thu</span><strong>{money(outstanding)}</strong></div></>}
          <div className="split"><span>Chủ bill</span><b>{draft.owner} (bạn)</b></div>
          <div className="split"><span>Thời gian chi</span><b>{displayField('occurredAt')}</b></div>
        </div>
        <div className="split"><h4>{view === 'review' ? 'Phần từng người' : 'Thành viên'}</h4>{view === 'review' && <small>{draft.people.length} người</small>}</div>
        {draft.people.map(person => <div className="card bill-person" key={person.id}>
          <div className="split"><b>{person.name}</b><strong>{money(person.amount)}</strong></div>
          {view === 'bill' && <small>{person.paid ? '✓ Đã trả' + (person.name === draft.owner ? ' · Phần của bạn' : '') : '○ Chưa trả'}{person.reminders > 0 ? ' · ' + person.reminders + ' lần nhắc' : ''}</small>}
          <div className="split"><small>{person.amount === Math.floor(draft.total / draft.people.length) || person.amount === Math.ceil(draft.total / draft.people.length) ? 'Chia đều từ tổng bill.' : 'Đã chỉnh phần tiền.'}</small>
            {view === 'review' ? <button className="remind" onClick={() => { setAdjusting(person.id); setEditedValue(String(person.amount)) }} aria-label={'Sửa phần của ' + person.name}>Sửa</button>
              : !person.paid && <button className="remind" aria-label={'Nhắc trả ' + person.name} disabled={request.busy} onClick={() => { setRecipient(person.id); setView('remind') }}>Nhắc trả</button>}
          </div>
        </div>)}
        {view === 'review' ? <>
          {allocated !== draft.total && <p role="status" className="error">Tổng phần chia cần khớp với tổng bill.</p>}
          <button className="primary" disabled={request.busy || allocated !== draft.total || draft.total < 1} onClick={createBill}>{request.busy ? 'Đang lưu…' : 'Xác nhận tạo bill'}</button>
          <button onClick={() => { setField(undefined); setView('edit') }}>Sửa thông tin bill</button>
        </> : <div className="bill-share-actions">
          <button disabled={request.busy} onClick={() => void request.run(signal => demoApi.link(draft.id, signal), url => { void copyLink(url) })}>Sao chép link</button>
          <button className="icon-button" aria-label="Hỏi AI lấy link" disabled={request.busy} onClick={getLink}><Icon name="wallet-ink"/></button>
        </div>}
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
          <button onClick={() => void copyLink()}>{copied ? 'Đã sao chép' : 'Sao chép'}</button><a href={link} target="_blank" rel="noreferrer">Mở link hóa đơn</a></div>}
        {request.busy && !link && <p role="status">Đang lấy link…</p>}
        {request.error && <p role="alert" className="error">{request.error}</p>}
      </AgentSheet>}
  </>
}
