import { useEffect, useRef, useState } from 'react'
import { AppHeader, Icon } from '../components/ui'
import { demoApi, money, type Role } from '../lib/demo'
import { listen } from '../lib/speech'
import { useDemoRequest } from './useDemoRequest'

export type WalletQuestion = 'Ai còn nợ tôi?' | 'Tôi nợ ai?' | 'Thống kê'
const questions: WalletQuestion[] = ['Ai còn nợ tôi?', 'Tôi nợ ai?', 'Thống kê']
export type WalletTab = 'receivables' | 'debts'

export function WalletTabs({ active, home, scan, bills }: { active: 'home' | 'bills'; home: () => void; scan: () => void; bills: () => void }) {
  return <nav className="phone-tabs wallet-tabs" aria-label="Điều hướng ví">
    <button aria-current={active === 'home' ? 'page' : undefined} onClick={home}><Icon name="home"/>Trang chủ</button>
    <button className="scan-tab" onClick={scan}><span><Icon name="scan"/></span>Quét QR</button>
    <button aria-current={active === 'bills' ? 'page' : undefined} onClick={bills}><Icon name="bill"/>Hóa đơn</button>
  </nav>
}

export function Launcher({ wallet, inbox, utilities, agent }: { wallet: () => void; inbox: () => void; utilities: () => void; agent: () => void }) {
  return <div className="launcher-content">
    <div className="launcher-clock"><strong>9:41</strong><span>Thứ tư, 2 tháng 12</span></div>
    <div className="launcher-apps">
      <button onClick={wallet}><span className="app-square launcher-pay"><Icon name="wallet"/></span>Pay Agent</button>
      <button onClick={inbox}><span className="app-square"><Icon name="messages"/></span>Tin nhắn</button>
      <button onClick={utilities}><span className="app-square"><Icon name="power"/></span>Tiền điện nước</button>
    </div>
    <button className="agent-float launcher-float" aria-label="Mở Pay Agent" onClick={agent}><Icon name="wallet"/></button>
  </div>
}

export function Wallet({ role, back, ask, openBillTab, create }: { role: Role; back: () => void; ask: (question?: WalletQuestion) => void; openBillTab: (tab: WalletTab) => void; create: () => void }) {
  const [summary, setSummary] = useState({ incoming: 0, outgoing: 180000, balance: 1250000 })
  useEffect(() => { setSummary(demoApi.walletSummary(role)) }, [role])
  return <>
    <AppHeader title="Pay Agent" subtitle="Ví của tôi" back={back}/>
    <div className="stack wallet-content">
      <div className="wallet-balance"><div className="split"><small>Số dư ví</small><Icon name="wallet-ink"/></div>
        <strong>{money(summary.balance)}</strong><small>VND · Ví cá nhân</small></div>
      <div className="wallet-shortcuts" aria-label="Tiện ích ví minh họa">
        {([['transfer','Chuyển tiền'], ['receive','Nhận tiền'], ['add','Nạp tiền'], ['history','Lịch sử']] as const).map(([icon,title]) =>
          <div key={icon}><span><Icon name={icon}/></span>{title}</div>)}
      </div>
      <button className="wallet-ask" onClick={() => ask()}><span><Icon name="wallet-ink"/></span><span><b>Hỏi Pay Agent</b><small>Nhắn hoặc nói với trợ lý</small></span><Icon name="mic"/></button>
      <div className="wallet-questions">{questions.map(question => <button key={question} onClick={() => ask(question)}>{question}</button>)}</div>
      <h4>Hóa đơn</h4>
      <div className="segments wallet-totals">
        <button onClick={() => openBillTab('receivables')}><small>Cần thu</small><strong>{money(summary.incoming)}</strong></button>
        <button onClick={() => openBillTab('debts')}><small>Cần trả</small><strong>{money(summary.outgoing)}</strong></button>
      </div>
      <button className="primary" onClick={create}>Tạo bill</button>
    </div>
    <WalletTabs active="home" home={() => {}} scan={() => ask()} bills={() => openBillTab('receivables')}/>
  </>
}

export function Inbox({ back, open, agent }: { back: () => void; open: () => void; agent?: () => void }) {
  return <>
    <AppHeader title="Tin nhắn" back={back}/>
    <div className="stack"><button className="conversation" aria-label="Linh" onClick={open}><span aria-hidden="true">L</span><span><b>Linh</b><small>Bạn gửi mình 85.000 ₫…</small></span><time>9:38</time></button></div>
    {agent && <button className="agent-float" aria-label="Mở Pay Agent" onClick={agent}><Icon name="wallet"/></button>}
  </>
}

export function AgentSheet({ close, children }: { close: () => void; children: React.ReactNode }) {
  return <section className="agent-sheet" aria-label="Khay Pay Agent">
    <div className="handle"/><div className="split"><h4><Icon name="wallet-ink"/> Pay Agent</h4>
      <button className="icon-button" aria-label="Đóng Pay Agent" onClick={close}><Icon name="close"/></button></div>
    {children}
  </section>
}

export function ContextAgent({ role, question, initialRequest, close, openBillTab }: { role: Role; question?: WalletQuestion; initialRequest?: string; close: () => void; openBillTab: (tab: WalletTab) => void }) {
  const [input, setInput] = useState('')
  const [sent, setSent] = useState(question ?? '')
  const [reply, setReply] = useState(() => question ? demoApi.walletAnswer(role, question) : '')
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const [listening, setListening] = useState(false)
  const mic = useRef<ReturnType<typeof listen> | null>(null)
  const request = useDemoRequest()
  useEffect(() => () => mic.current?.cancel(), [])
  function send(value: string) {
    const text = value.trim()
    if (!text) return
    request.clear(); setSent(text); setReply(''); setLink(''); setCopied(false); setInput('')
    if (/link/i.test(text)) {
      const bill = demoApi.recentBill(role)
      if (!bill) { setReply('Bạn chưa có bill vừa tạo.'); return }
      void request.run(signal => demoApi.link(bill.id, signal), url => {
        setLink(url); setReply('Đây là link bill của bạn. ' + bill.title)
      })
    } else if (/QR/i.test(text)) {
      setReply('Mình chưa thấy mã QR trên màn hình này. Bạn mở màn hình có mã QR rồi gọi mình lại nhé.')
    } else {
      setReply(demoApi.walletAnswer(role, text))
    }
  }
  useEffect(() => { if (initialRequest) send(initialRequest) }, [initialRequest])
  function record() {
    if (listening) { mic.current?.stop(); return }
    try { mic.current = listen(setInput, request.setError, () => setListening(false)); setListening(true) }
    catch (error) { request.setError((error as Error).message) }
  }
  return <AgentSheet close={close}>
    {sent ? <p className="bubble mine">{sent}</p> : <div className="card soft"><b>Chào bạn, mình có thể giúp gì?</b><p>Dùng ô chat hoặc mic để trò chuyện với mình.</p></div>}
    {reply && <div className="card soft stack"><p role="status">{reply}</p>{link && <><input aria-label="Link hóa đơn" readOnly value={link} onFocus={event => event.target.select()}/>
      <button onClick={async () => {
        try { await navigator.clipboard.writeText(link); setCopied(true) }
        catch { request.setError('Chọn đường dẫn trong ô để sao chép thủ công.') }
      }}>{copied ? 'Đã sao chép' : 'Sao chép'}</button></>}
      {question && question !== 'Thống kê' && <button onClick={() => openBillTab(question === 'Ai còn nợ tôi?' ? 'receivables' : 'debts')}>Xem hóa đơn</button>}
    </div>}
    {!sent && <div className="stack context-actions"><button onClick={() => send('Thử QR trên màn hình này')}><Icon name="scan"/>Thử QR trên màn hình này</button><button onClick={() => send('Lấy link bill vừa tạo')}><Icon name="wallet-ink"/>Lấy link bill vừa tạo</button></div>}
    {request.error && <p role="alert" className="error">{request.error}</p>}
    <form className="compose" onSubmit={event => { event.preventDefault(); send(input) }}>
      <input aria-label="Nhắn Pay Agent" placeholder="Nhắn Pay Agent…" value={input} onChange={event => setInput(event.target.value)}/>
      <button type="button" className="icon-button" aria-label={listening ? 'Xong ghi âm' : 'Nói với Pay Agent'} onClick={record}>{listening ? 'Xong' : <Icon name="mic"/>}</button>
      <button className="icon-button" aria-label="Gửi tin nhắn" disabled={!input.trim() || request.busy}><Icon name="send"/></button>
    </form>
  </AgentSheet>
}
