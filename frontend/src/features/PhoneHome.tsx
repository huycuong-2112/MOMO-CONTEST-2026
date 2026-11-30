import { useEffect, useRef, useState } from 'react'
import { AppHeader, Icon } from '../components/ui'
import { demoApi, money, type Contact, type Conversation, type Notice, type Profile, type WalletSummary } from '../lib/demo'
import { listen } from '../lib/speech'
import { useDemoRequest } from './useDemoRequest'
import { useLiveData } from './useLiveData'
import { walletTools, type WalletTool } from './WalletTools'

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

/** Thông tin đã nhập khi tạo người dùng. Ô trống thì không hiện. */
export function ProfileDetails({ profile }: { profile?: Profile }) {
  if (!profile) return null
  const rows = [['Tên', profile.name], ['Số điện thoại', profile.phone], ['Email', profile.email], ['Ngân hàng', profile.bankName],
    ['Số tài khoản', profile.bankAccount], ...profile.extra.map(item => [item.label, item.value]), ['Ghi chú', profile.note]]
  return <section className="card soft profile" aria-label="Thông tin của tôi"><h4>Thông tin của tôi</h4>
    <dl>{rows.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>
}

export function Launcher({ profile, unread, wallet, inbox, utilities, agent }: { profile?: Profile; unread: number; wallet: () => void; inbox: () => void; utilities: () => void; agent: () => void }) {
  return <div className="launcher-content">
    <div className="launcher-clock"><strong>9:41</strong><span>Thứ tư, 2 tháng 12</span></div>
    <div className="launcher-apps">
      <button onClick={wallet}><span className="app-square launcher-pay"><Icon name="wallet"/></span>Pay Agent</button>
      <button onClick={inbox} aria-label={'Tin nhắn' + (unread ? ', ' + unread + ' tin mới' : '')}><span className="app-square"><Icon name="messages"/>{unread > 0 && <span className="badge">{unread}</span>}</span>Tin nhắn</button>
      <button onClick={utilities}><span className="app-square"><Icon name="power"/></span>Tiền điện nước</button>
    </div>
    {profile && <button className="launcher-profile" aria-label={'Thông tin của ' + profile.name} onClick={wallet}><span><b>{profile.name}</b>
      <small>{profile.bankAccount ? profile.bankName + ' · ' + profile.bankAccount : 'Chưa có tài khoản ngân hàng'}</small></span><strong>{money(profile.balance)}</strong></button>}
    <button className="agent-float launcher-float" aria-label="Mở Pay Agent" onClick={agent}><Icon name="wallet"/></button>
  </div>
}

export function Wallet({ account, profile, back, scan, ask, openBillTab, openTool, create }: { account: string; profile?: Profile; back: () => void; scan: () => void; ask: (question?: WalletQuestion) => void; openBillTab: (tab: WalletTab) => void; openTool: (tool: WalletTool) => void; create: () => void }) {
  const [summary, setSummary] = useState<WalletSummary>()
  const [error, setError] = useState('')
  useLiveData(account, signal => demoApi.walletSummary(signal, account), value => { setSummary(value); setError('') }, setError)
  const amount = (value?: number) => value === undefined ? '…' : money(value)
  return <>
    <AppHeader title="Pay Agent" subtitle="Ví của tôi" back={back}/>
    <div className="stack wallet-content">
      {error && <p className="error" role="alert">{error}</p>}
      <div className="wallet-balance"><div className="split"><small>Số dư ví</small><Icon name="wallet-ink"/></div>
        <strong>{amount(summary?.balance)}</strong><small>VND · Ví cá nhân</small></div>
      <div className="wallet-shortcuts" role="group" aria-label="Tiện ích ví">
        {(Object.keys(walletTools) as WalletTool[]).map(tool =>
          <button key={tool} onClick={() => openTool(tool)}><span><Icon name={tool}/></span>{walletTools[tool]}</button>)}
      </div>
      <button className="wallet-ask" onClick={() => ask()}><span><Icon name="wallet-ink"/></span><span><b>Hỏi Pay Agent</b><small>Nhắn hoặc nói với trợ lý</small></span><Icon name="mic"/></button>
      <div className="wallet-questions">{questions.map(question => <button key={question} onClick={() => ask(question)}>{question}</button>)}</div>
      <h4>Hóa đơn</h4>
      <div className="segments wallet-totals">
        <button onClick={() => openBillTab('receivables')}><small>Cần thu</small><strong>{amount(summary?.incoming)}</strong></button>
        <button onClick={() => openBillTab('debts')}><small>Cần trả</small><strong>{amount(summary?.outgoing)}</strong></button>
      </div>
      <button className="primary" onClick={create}>Tạo bill</button>
      <ProfileDetails profile={profile}/>
    </div>
    <WalletTabs active="home" home={() => {}} scan={scan} bills={() => openBillTab('receivables')}/>
  </>
}

export const noticeTitle = (notice: Notice) => notice.sender + (notice.kind === 'reminder' ? ' nhắc bạn trả tiền' : ' gửi bạn hóa đơn')

export function NoticeBanner({ notice, open, close }: { notice?: Notice; open: (notice: Notice) => void; close: (notice: Notice) => void }) {
  return <div className="notice-area" aria-live="polite">{notice && <div className="notice">
    <button className="notice-open" onClick={() => open(notice)}><Icon name="wallet-ink"/><span><b>{noticeTitle(notice)}</b>
      <span>{notice.title} · {money(notice.amount)}</span><small>Thông báo mô phỏng · Bấm để xem</small></span></button>
    <button className="icon-button" aria-label="Đóng thông báo" onClick={() => close(notice)}><Icon name="close"/></button>
  </div>}</div>
}

export function Inbox({ back, open, agent, notices = [], openNotice, conversations = [], openChat, compose }: { back: () => void; open: () => void; agent?: () => void; notices?: Notice[]; openNotice?: (notice: Notice) => void; conversations?: Conversation[]; openChat?: (contact: Contact) => void; compose?: () => void }) {
  return <>
    <AppHeader title="Tin nhắn" back={back} action={compose && <button className="icon-button" aria-label="Tin nhắn mới" title="Tin nhắn mới" onClick={compose}><Icon name="add"/></button>}/>
    <div className="stack">{notices.map(notice => <button key={notice.id} className={'conversation' + (notice.read || notice.paid ? '' : ' highlighted')} onClick={() => openNotice?.(notice)}>
      <span aria-hidden="true">{notice.sender[0]}</span><span><b>{noticeTitle(notice)}</b><small>{notice.title} · {notice.paid ? '✓ Đã thanh toán' : money(notice.amount)} · Mô phỏng</small></span>
      <time>{new Date(notice.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</time></button>)}
      {conversations.map(item => <button key={item.id} className={'conversation' + (item.unread ? ' highlighted' : '')} onClick={() => openChat?.(item)}>
        <span aria-hidden="true">{item.name[0]}</span><span><b>{item.name}</b><small className="preview">{item.mine && 'Bạn: '}{item.text}</small></span>
        <span className="conversation-side"><time>{new Date(item.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</time>
          {item.unread > 0 && <span className="badge" aria-label={item.unread + ' tin mới'}>{item.unread}</span>}</span></button>)}
      <button className="conversation" aria-label="Linh" onClick={open}><span aria-hidden="true">L</span><span><b>Linh</b><small>Bạn gửi mình 85.000 ₫…</small></span><time>9:38</time></button></div>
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

export function ContextAgent({ account, question, initialRequest, close, openBillTab, importQr }: { account: string; question?: WalletQuestion; initialRequest?: string; close: () => void; openBillTab: (tab: WalletTab) => void; importQr: () => void }) {
  const [input, setInput] = useState('')
  const [sent, setSent] = useState(question ?? '')
  const [reply, setReply] = useState('')
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const [listening, setListening] = useState(false)
  const mic = useRef<ReturnType<typeof listen> | null>(null)
  const request = useDemoRequest()
  useEffect(() => () => { mic.current?.cancel(); setListening(false) }, [])
  function send(value: string) {
    const text = value.trim()
    if (!text) return
    request.clear(); setSent(text); setReply(''); setLink(''); setCopied(false); setInput('')
    void request.run(signal => demoApi.ask(text, signal, account), answer => {
      setReply(answer.reply); setLink(answer.link ?? '')
    }, () => setInput(text))
  }
  const asked = useRef('')
  useEffect(() => {
    const first = question ?? initialRequest ?? ''
    // Không hỏi lại khi máy được hiện trở lại sau lúc chuyển tab.
    if (!first || first === asked.current) return
    asked.current = first
    send(first)
  }, [question, initialRequest])
  function record() {
    if (listening) { mic.current?.stop(); return }
    try { mic.current = listen(setInput, request.setError, () => setListening(false)); setListening(true) }
    catch (error) { request.setError((error as Error).message) }
  }
  return <AgentSheet close={close}>
    {sent ? <p className="bubble mine">{sent}</p> : <div className="card soft"><b>Chào bạn, mình có thể giúp gì?</b><p>Dùng ô chat hoặc mic để trò chuyện với mình.</p></div>}
    {request.busy && <p role="status">Đang trả lời…</p>}
    {reply && <div className="card soft stack"><p role="status">{reply}</p>{link && <><input aria-label="Link hóa đơn" readOnly value={link} onFocus={event => event.target.select()}/>
      <button onClick={async () => {
        try { await navigator.clipboard.writeText(link); setCopied(true) }
        catch { request.setError('Chọn đường dẫn trong ô để sao chép thủ công.') }
      }}>{copied ? 'Đã sao chép' : 'Sao chép'}</button></>}
      {question && question !== 'Thống kê' && <button onClick={() => openBillTab(question === 'Ai còn nợ tôi?' ? 'receivables' : 'debts')}>Xem hóa đơn</button>}
    </div>}
    {!sent && <div className="stack context-actions"><button onClick={() => send('Thử QR trên màn hình này')}><Icon name="scan"/>Thử QR trên màn hình này</button><button onClick={() => send('Lấy link bill vừa tạo')}><Icon name="wallet-ink"/>Lấy link bill vừa tạo</button><button className="dark-icon" onClick={importQr}><Icon name="scan"/>Đưa ảnh QR vào</button></div>}
    {request.error && <p role="alert" className="error">{request.error}</p>}
    <form className="compose" onSubmit={event => { event.preventDefault(); send(input) }}>
      <input aria-label="Nhắn Pay Agent" placeholder="Nhắn Pay Agent…" value={input} onChange={event => setInput(event.target.value)}/>
      <button type="button" className="icon-button" aria-label={listening ? 'Xong ghi âm' : 'Nói với Pay Agent'} onClick={record}>{listening ? 'Xong' : <Icon name="mic"/>}</button>
      <button className="icon-button" aria-label="Gửi tin nhắn" disabled={!input.trim() || request.busy}><Icon name="send"/></button>
    </form>
  </AgentSheet>
}
