import { useEffect, useRef, useState } from 'react'
import { AppHeader, Icon, Phone, Qr } from '../components/ui'
import { coffee, demoApi, money, paymentFor, payments, type Bill, type Debt, type Payment, type Sort, type Source } from '../lib/demo'
import { readQr } from '../lib/qr'
import { listen } from '../lib/speech'
import { useDemoRequest } from './useDemoRequest'
import type { UpdateGuide } from '../routes/App'

type View = 'messages' | 'utilities' | 'bill' | 'share' | 'debts' | 'home' | 'inbox'
export type PayerCommand = { serial: number; target: Source | 'debt' | 'shared'; billId?: string }
const sorts: Record<Sort, string> = { recent: 'Mới lưu trước', oldest: 'Chưa trả lâu nhất', amount: 'Số tiền lớn nhất', reminders: 'Được nhắc nhiều nhất' }

export function Payer({ active, mobileHidden, command, update }: { active: boolean; mobileHidden: boolean; command?: PayerCommand; update: UpdateGuide }) {
  const [view, setView] = useState<View>('messages')
  const [bill, setBill] = useState<Bill>(coffee)
  const [personId, setPersonId] = useState('lan')
  const [sort, setSort] = useState<Sort>('recent')
  const [sortOpen, setSortOpen] = useState(false)
  const [debts, setDebts] = useState<Debt[]>([])
  const [highlight, setHighlight] = useState('')
  const [drawer, setDrawer] = useState(false)
  const [message, setMessage] = useState('')
  const [sent, setSent] = useState('')
  const [transfer, setTransfer] = useState<Payment>()
  const [paid, setPaid] = useState(false)
  const [listening, setListening] = useState(false)
  const request = useDemoRequest()
  const phoneContent = useRef<HTMLDivElement>(null)
  const mic = useRef<ReturnType<typeof listen> | null>(null)
  useEffect(() => () => mic.current?.cancel(), [])
  const share = bill.people.find(person => person.id === personId)
  const payment = view === 'share' && share ? paymentFor(bill, share) : view === 'utilities' ? payments.utilities : payments.messages
  function clearAgent() {
    mic.current?.cancel()
    setListening(false); setMessage(''); setSent(''); setTransfer(undefined); setPaid(false)
  }
  function navigate(next: View) { request.clear(); clearAgent(); setDrawer(false); setView(next) }
  function openBill(id: string) {
    navigate('bill')
    update('debt', 0, 'Đang mở hóa đơn…')
    void request.run(signal => demoApi.bill(id, signal), item => {
      setBill(item); update('debt', 1, 'Chọn tên Lan để xem phần cần trả.')
    }, () => update('debt', 0, 'Thử mở lại hóa đơn.', true))
  }
  useEffect(() => {
    if (!command) return
    if (command.target === 'debt' || command.target === 'shared') openBill(command.billId ?? coffee.id)
    else {
      navigate(command.target); setDrawer(true)
      update('qr', 1, 'Bấm mic hoặc nhập yêu cầu chuyển tiền.')
    }
  }, [command])
  function showDebts(nextSort: Sort = sort) {
    setSort(nextSort); setSortOpen(false)
    void request.run(signal => demoApi.debts(nextSort, signal), items => {
      setDebts(items); setView('debts')
      if (nextSort !== 'recent') update('debt', 6, 'Đã đổi thứ tự các khoản cần trả.')
    })
  }
  function save() {
    if (!share || request.busy) return
    update('debt', 3, 'Đang lưu khoản vào Cần trả…')
    void request.run(async signal => {
      const saved = await demoApi.saveDebt(bill.id, share.id, signal)
      return { saved, items: await demoApi.debts('recent', signal) }
    }, ({ saved, items }) => {
      setHighlight(saved.id); setDebts(items); setSort('recent'); setView('debts')
      update('debt', 5, 'Đã lưu khoản. Bấm Sắp xếp để thử đổi thứ tự.')
    }, () => update('debt', 3, 'Thử lưu lại khoản này.', true))
  }
  function openDebt(debt: Debt) {
    void request.run(signal => demoApi.bill(debt.billId, signal), item => {
      setBill(item); setPersonId(debt.personId); setView('share')
    })
  }
  function openAgent() { setDrawer(true); update('qr', 1, 'Bấm mic hoặc nhập yêu cầu chuyển tiền.') }
  function record() {
    if (listening) { mic.current?.stop(); return }
    request.setError('')
    try {
      mic.current = listen(setMessage, request.setError, () => setListening(false))
      setListening(true)
    } catch (reason) { request.setError((reason as Error).message) }
  }
  function send(event: React.FormEvent) {
    event.preventDefault()
    const text = message.trim()
    const image = phoneContent.current?.querySelector<HTMLImageElement>('[data-payment-qr]')
    if (!text || request.busy || !image) return
    setSent(text); setMessage(''); setTransfer(undefined); setPaid(false)
    update('qr', 2, 'Đang đọc QR và kiểm tra yêu cầu…')
    void request.run(async signal => {
      const parsed = await readQr(image)
      signal.throwIfAborted()
      return demoApi.preparePayment(parsed, text, signal)
    }, item => { setTransfer(item); update('qr', 4, 'Kiểm tra thông tin rồi bấm Xác nhận chuyển.') },
    () => { setMessage(text); update('qr', 2, 'Kiểm tra yêu cầu rồi gửi lại.', true) })
  }
  function confirm() {
    if (!transfer || request.busy || paid) return
    update('qr', 5, 'Đang xử lý giao dịch mô phỏng…')
    void request.run(signal => demoApi.confirmPayment(transfer, signal), () => {
      setPaid(true); update('qr', 6, 'Đã chuyển tiền mô phỏng. Xem kết quả trong chat.')
    }, () => update('qr', 5, 'Thử xác nhận lại.', true))
  }
  const titles: Record<View, string> = { messages: 'Tin nhắn', utilities: 'Tiền điện nước', bill: 'Bill Linh gửi', share: 'Phần của ' + (share?.name ?? 'bạn'), debts: 'Hóa đơn', home: 'Pay Agent', inbox: 'Tin nhắn' }
  const hasQr = view === 'messages' || view === 'utilities' || (view === 'share' && !share?.paid)
  return <Phone role="payer" active={active} hiddenOnMobile={mobileHidden} view={view}>
    <div ref={phoneContent} className="screen-content">
      <AppHeader title={titles[view]} subtitle={view === 'messages' ? 'Linh' : undefined}
        back={view === 'home' ? undefined : () => navigate(view === 'share' ? 'bill' : view === 'messages' ? 'inbox' : 'home')} />
      {view === 'messages' && <div className="stack message-screen">
        <p className="timestamp">Hôm nay, 9:38</p><div className="bubble">Bạn gửi mình 85.000 ₫ tiền cà phê nha.</div>
        <div className="qr-card"><Qr payment={payments.messages}/><b>Linh · 85.000 ₫</b></div>
        <button className="bill-preview" onClick={() => openBill(coffee.id)}><strong><Icon name="bill" /> Cà phê</strong><small>Bill chia tiền · 255.000 ₫ · 3 người</small><b>Mở link hóa đơn</b></button>
      </div>}
      {view === 'utilities' && <div className="stack"><div className="card soft"><h4>Điện nước An Bình</h4><small>HÓA ĐƠN THÁNG 11</small><p className="amount">{money(payment.amount)}</p><p>{paid ? '✓ Đã thanh toán' : '○ Chưa thanh toán'}</p><p>Hạn 10/12</p></div><div className="qr-card large"><Qr payment={payment}/><b>{money(payment.amount)}</b></div><div className="card">Tiền điện 306.000 ₫<br/>Tiền nước 122.000 ₫</div></div>}
      {view === 'home' && <div className="stack"><div className="balance">Số dư ví<strong>1.250.000 ₫</strong></div><button onClick={() => navigate('inbox')}>Tin nhắn</button><button onClick={() => navigate('utilities')}>Tiền điện nước</button><button onClick={() => showDebts()}>Hóa đơn · Cần trả</button></div>}
      {view === 'inbox' && <div className="stack"><button onClick={() => navigate('messages')}>Linh · Tin nhắn mới</button></div>}
      {view === 'bill' && <div className="stack">
        {request.busy ? <p role="status">Đang mở hóa đơn…</p> : request.error ? <button onClick={() => openBill(command?.billId ?? coffee.id)}>Thử mở lại</button> : <>
          <div className="card soft"><h4>{bill.title}</h4><small>Tổng hóa đơn</small><p className="amount">{money(bill.total)}</p><p>{bill.owner} nhận tiền · {bill.people.length} người chia</p></div>
          <h4>Chọn tên của bạn</h4>
          {bill.people.map(person => <button key={person.id} className="entry" onClick={() => {
            setPersonId(person.id); setView('share'); update('debt', 2, 'Bấm Ghi nợ dưới mã QR để lưu khoản này.')
          }}><b>{person.name}</b><span>{money(person.amount)}</span><small>{person.paid ? '✓ Đã trả' : '○ Chưa trả'}</small></button>)}
        </>}
      </div>}
      {view === 'share' && share && <div className="stack">
        <div className="card soft"><h4>{bill.title}</h4><p className="amount">{money(share.amount)}</p><p>{bill.note} · {bill.owner} nhận tiền</p></div>
        {share.paid ? <p className="success">✓ Đã thanh toán</p> : <><div className="qr-card large"><Qr payment={payment}/><b>{money(share.amount)}</b></div>
        <button className="primary" disabled={request.busy} onClick={save}>{request.busy ? 'Đang lưu…' : 'Ghi nợ'}</button><button onClick={openAgent}>Trả qua Pay Agent</button></>}
        <button onClick={() => showDebts()}>Mở Cần trả</button>
      </div>}
      {view === 'debts' && <div className="stack">
        <div className="segments"><button onClick={() => navigate('home')}>Cần thu</button><button className="primary" aria-current="page">Cần trả</button></div>
        <div className="split"><div><h4>Khoản cần trả</h4><small>{sorts[sort]}</small></div><button onClick={() => setSortOpen(!sortOpen)} aria-expanded={sortOpen}>Sắp xếp</button></div>
        {sortOpen && <div className="sort-list">{Object.entries(sorts).map(([key, label]) => <button key={key} onClick={() => showDebts(key as Sort)}>{label}</button>)}</div>}
        {debts.map(debt => <button key={debt.id} className={'debt-card' + (highlight === debt.id ? ' highlighted' : '')} onClick={() => openDebt(debt)}>
          <b>{debt.title}</b><strong>{money(debt.amount)}</strong><small>{debt.recipient} nhận · {Math.max(0, Math.floor((Date.now() - debt.savedAt) / 86400000)) || 'Hôm nay'}{Date.now() - debt.savedAt >= 86400000 ? ' ngày' : ''} · {debt.reminders ? debt.reminders + ' lần nhắc' : 'Chưa được nhắc'}</small>
        </button>)}
      </div>}
      {view === 'debts' && <nav className="phone-tabs" aria-label="Điều hướng ví">
        <button onClick={() => navigate('home')}><Icon name="home"/>Trang chủ</button>
        <button className="scan-tab" onClick={() => { navigate('messages'); openAgent() }}><span><Icon name="scan"/></span>Quét QR</button>
        <button aria-current="page" onClick={() => showDebts()}><Icon name="bill"/>Hóa đơn</button>
      </nav>}
      {request.error && !drawer && <p className="error screen-error" role="alert">{request.error}</p>}
      {view === 'messages' && !drawer && <div className="thread-compose">Tin nhắn <Icon name="send" /></div>}
      {hasQr && !drawer && <button className={'agent-float' + (view === 'messages' ? ' above-compose' : '')} aria-label="Mở Pay Agent" onClick={openAgent}><Icon name="wallet" /></button>}
      {drawer && <section className="agent-sheet" aria-label="Khay Pay Agent">
        <div className="handle"/><div className="split"><h4>Pay Agent</h4><button className="icon-button" aria-label="Đóng Pay Agent" onClick={() => { mic.current?.cancel(); setListening(false); setDrawer(false) }}><Icon name="close" /></button></div>
        {!sent && <p className="bubble">Mình có thể đọc QR trên màn hình này.</p>}
        {sent && <p className="bubble mine">{sent}</p>}
        {transfer && <div className="card soft receipt"><h4 className={paid ? 'success' : ''}>{paid ? '✓ Đã chuyển tiền' : 'Xác nhận chuyển khoản'}</h4>
          <p>Người nhận <b>{transfer.to}</b></p><p>Số tiền <b>{money(transfer.amount)}</b></p><p>Nội dung <b>{transfer.memo}</b></p>
          {paid ? <small>Mô phỏng</small> : <button className="primary" disabled={request.busy} onClick={confirm}>{request.busy ? 'Đang chuyển…' : 'Xác nhận chuyển'}</button>}
        </div>}
        {request.error && <p className="error" role="alert">{request.error}</p>}
        {request.busy && !transfer && <small role="status">Đang đọc QR…</small>}
        <button className="sample" disabled={request.busy} onClick={() => setMessage('Chuyển ' + money(payment.amount) + ' cho ' + payment.to + ' theo QR.')}>Dùng câu mẫu</button>
        <form className="compose" onSubmit={send}><input aria-label="Nhắn Pay Agent" placeholder="Nhắn Pay Agent…" value={message} onChange={event => setMessage(event.target.value)} />
          <button type="button" className="icon-button" aria-label={listening ? 'Xong ghi âm' : 'Nói với Pay Agent'} onClick={record} disabled={request.busy}>{listening ? 'Xong' : <Icon name="mic" />}</button>
          <button className="icon-button" aria-label="Gửi tin nhắn" disabled={request.busy || !message.trim()}><Icon name="send" /></button></form>
      </section>}
    </div>
  </Phone>
}
