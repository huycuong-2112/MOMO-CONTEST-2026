import { useEffect, useRef, useState } from 'react'
import { AppHeader, Icon, Phone } from '../components/ui'
import { demoApi, money, newDraft, type Bill } from '../lib/demo'
import { listen } from '../lib/speech'
import { useDemoRequest } from './useDemoRequest'
import type { UpdateGuide } from '../routes/App'

export function Owner({ active, mobileHidden, launch, update }: { active: boolean; mobileHidden: boolean; launch: number; update: UpdateGuide }) {
  const [view, setView] = useState<'draft' | 'review' | 'bill' | 'list'>('draft')
  const [draft, setDraft] = useState<Bill>(newDraft)
  const [bills, setBills] = useState<Bill[]>([])
  const [link, setLink] = useState('')
  const [linkOpen, setLinkOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [voice, setVoice] = useState(false)
  const [listening, setListening] = useState(false)
  const [said, setSaid] = useState('')
  const [message, setMessage] = useState('')
  const mic = useRef<ReturnType<typeof listen> | null>(null)
  const request = useDemoRequest()
  useEffect(() => () => mic.current?.cancel(), [])
  useEffect(() => {
    if (!launch) return
    request.clear(); setView(draft.id ? 'bill' : 'draft'); setLinkOpen(false); setMessage('')
  }, [launch])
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
    setVoice(false); setMessage('Đã đưa nội dung vào bản nháp. Kiểm tra lại cách chia.')
    update('group', 1, 'Kiểm tra thông tin rồi bấm Xem cách chia.')
  }
  function record() {
    if (listening) { mic.current?.stop(); return }
    try { mic.current = listen(setSaid, request.setError, () => setListening(false)); setListening(true) }
    catch (error) { request.setError((error as Error).message) }
  }
  function createBill() {
    update('group', 3, 'Đang lưu hóa đơn…')
    void request.run(signal => demoApi.createBill(draft, signal), item => {
      setDraft(item); setBills(previous => [...previous.filter(bill => bill.id !== item.id), item]); setView('bill')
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
      setCopied(true)
    } catch { request.setError('Chọn đường dẫn trong ô để sao chép thủ công.') }
  }
  function remind(personId: string) {
    setMessage('')
    void request.run(signal => demoApi.remind(draft.id, personId, signal), item => {
      setDraft(item); setBills(previous => previous.map(bill => bill.id === item.id ? item : bill))
      setMessage('Đã nhắc trả · Mô phỏng'); update('group', 6, 'Đã gửi lời nhắc mô phỏng.')
    }, () => update('group', 5, 'Thử nhắc lại.', true))
  }
  return <Phone role="owner" active={active} hiddenOnMobile={mobileHidden} view={view}>
    <div className="screen-content">
      <AppHeader title={({ draft: 'Tạo bill', review: 'Kiểm tra cách chia', bill: 'Chi tiết bill', list: 'Hóa đơn' })[view]}
        back={() => { request.clear(); setMessage(''); setLinkOpen(false); setView(view === 'review' ? 'draft' : 'list') }} />
      {view === 'list' && <div className="stack"><button className="primary" onClick={() => { setDraft(newDraft()); setView('draft') }}>Tạo bill</button>
        {bills.map(item => <button key={item.id} className="entry" onClick={() => { setDraft(item); setView('bill') }}>{item.title} · {money(item.total)}</button>)}
      </div>}
      {view === 'draft' && <form className="stack" onSubmit={review}>
        <button type="button" className="voice" onClick={() => setVoice(!voice)}><Icon name="mic" /> Dùng giọng nói</button>
        {voice && <div className="card stack"><label>Yêu cầu chia tiền<textarea value={said} onChange={event => setSaid(event.target.value)} /></label>
          <button type="button" onClick={record}>{listening ? 'Xong ghi âm' : 'Bấm mic'}</button>
          <button type="button" onClick={() => setSaid('Tạo bill Ăn tối, 360.000 đồng chia cho Mai, Lan và Minh')}>Dùng câu mẫu</button>
          <button type="button" disabled={!said.trim()} onClick={applyVoice}>Dùng bản nháp</button></div>}
        <label>Tên bill<input required value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })}/></label>
        <label>Khoản chi · Ghi chú<input value={draft.note} onChange={event => setDraft({ ...draft, note: event.target.value })}/></label>
        <label>Người chia<input key={draft.id} defaultValue={draft.people.map(person => person.name).join(', ')} required onBlur={event => {
          if (event.target.value === draft.people.map(person => person.name).join(', ')) return
          const names = event.target.value.split(',').map(name => name.trim()).filter(Boolean)
          if (names.length > 1 && new Set(names.map(name => name.toLowerCase())).size === names.length) setDraft(previous => ({ ...previous, people: names.map((name, index) => ({
            id: name.toLowerCase() === 'lan' ? 'lan' : 'person-' + index, name, amount: 0, reminders: 0, paid: index === 0,
          })) }))
          else { event.target.value = draft.people.map(person => person.name).join(', '); request.setError('Nhập ít nhất hai tên khác nhau, cách nhau bằng dấu phẩy.') }
        }}/></label>
        <button className="primary">Xem cách chia</button>
      </form>}
      {view === 'review' && <div className="stack">
        <div className="card soft"><h4>{draft.title}</h4><label>Tổng bill (₫)<input type="number" min="1" value={draft.total} onChange={event => setDraft({ ...draft, total: Number(event.target.value) })} /></label><p>{draft.note}</p></div>
        {draft.people.map((person, index) => <label key={person.id}>{person.name}<input type="number" min="1" value={person.amount}
          onChange={event => setDraft({ ...draft, people: draft.people.map((item, i) => i === index ? { ...item, amount: Number(event.target.value) } : item) })}/></label>)}
        <small>Tổng phần chia {money(allocated)} / {money(draft.total)}</small>
        {allocated !== draft.total && <p role="status" className="error">Tổng phần chia cần khớp với tổng bill.</p>}
        <button className="primary" disabled={request.busy || allocated !== draft.total || draft.total < 1} onClick={createBill}>{request.busy ? 'Đang lưu…' : 'Xác nhận tạo bill'}</button>
      </div>}
      {view === 'bill' && <div className="stack">
        <div className="card soft"><h4>{draft.title}</h4><small>Tổng bill</small><p className="amount">{money(draft.total)}</p><p>Chủ bill · {draft.owner}</p></div>
        <button className="primary" disabled={request.busy} onClick={getLink}>Hỏi AI lấy link</button>
        {draft.people.map(person => <div className="card" key={person.id}><div className="split"><b>{person.name}</b><b>{money(person.amount)}</b></div>
          <small>{person.paid ? '✓ Đã trả' : '○ Chưa trả'}{person.reminders > 0 ? ' · ' + person.reminders + ' lần nhắc' : ''}</small>
          {!person.paid && <button className="remind" aria-label={'Nhắc trả ' + person.name} disabled={request.busy} onClick={() => remind(person.id)}>Nhắc trả</button>}</div>)}
      </div>}
      {message && <p role="status" className="screen-error success">{message}</p>}
      {request.error && <p role="alert" className="screen-error error">{request.error}</p>}
      {linkOpen && <section className="agent-sheet" aria-label="Khay Pay Agent">
        <div className="handle"/><div className="split"><h4>Pay Agent</h4><button className="icon-button" aria-label="Đóng Pay Agent" onClick={() => setLinkOpen(false)}><Icon name="close"/></button></div>
        <p className="bubble mine">Lấy link bill vừa tạo</p>
        {link && <div className="card soft stack"><b>Đây là link bill của bạn.</b><input aria-label="Link hóa đơn" readOnly value={link} onFocus={event => event.target.select()} />
          <button onClick={copyLink}>{copied ? 'Đã sao chép' : 'Sao chép'}</button><a href={link} target="_blank" rel="noreferrer">Mở link hóa đơn</a></div>}
        {request.busy && !link && <p role="status">Đang lấy link…</p>}
        {request.error && <p role="alert" className="error">{request.error}</p>}
      </section>}
    </div>
  </Phone>
}
