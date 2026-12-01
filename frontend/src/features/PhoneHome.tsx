import { useEffect, useRef, useState } from 'react'
import { AppHeader, Icon } from '../components/ui'
import { AgentTurns } from './AgentTurns'
import { demoApi, money, type AgentTurn, type Contact, type Conversation, type Notice, type Profile, type WalletSummary } from '../lib/demo'
import type { BillActions } from './BillDraftCard'
import { useDemoRequest } from './useDemoRequest'
import { useLiveData } from './useLiveData'
import { MicButton, MicNote, useMic } from './useMic'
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

export function Launcher({ profile, unread, unreadNotices, wallet, inbox, notices, utilities, browser, agent }: { profile?: Profile; unread: number; unreadNotices: number; wallet: () => void; inbox: () => void; notices: () => void; utilities: () => void; browser: () => void; agent: () => void }) {
  return <div className="launcher-content">
    <div className="launcher-clock"><strong>9:41</strong><span>Thứ tư, 2 tháng 12</span></div>
    <div className="launcher-apps">
      <button onClick={wallet}><span className="app-square launcher-pay"><Icon name="wallet"/></span>Pay Agent</button>
      <button onClick={inbox} aria-label={'Tin nhắn' + (unread ? ', ' + unread + ' tin mới' : '')}><span className="app-square"><Icon name="messages"/>{unread > 0 && <span className="badge">{unread}</span>}</span>Tin nhắn</button>
      <button onClick={utilities}><span className="app-square"><Icon name="power"/></span>Tiền điện nước</button>
      <button onClick={browser}><span className="app-square"><Icon name="browser"/></span>Trình duyệt</button>
      <button onClick={notices} aria-label={'Thông báo' + (unreadNotices ? ', ' + unreadNotices + ' thông báo mới' : '')}><span className="app-square"><Icon name="bell"/>{unreadNotices > 0 && <span className="badge">{unreadNotices}</span>}</span>Thông báo</button>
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

/** Thông báo của app Pay Agent, tách riêng khỏi tin nhắn giữa mọi người. */
export function Notices({ back, notices, open }: { back: () => void; notices: Notice[]; open: (notice: Notice) => void }) {
  return <>
    <AppHeader title="Thông báo" subtitle="Từ app Pay Agent" back={back}/>
    <div className="stack">{notices.length ? notices.map(notice => <button key={notice.id} className={'conversation app-notice' + (notice.read || notice.paid ? '' : ' highlighted')} onClick={() => open(notice)}>
      <span><Icon name="bell"/></span><span><b>{noticeTitle(notice)}</b><small>{notice.title} · {notice.paid ? '✓ Đã thanh toán' : money(notice.amount)} · Mô phỏng</small></span>
      <time>{new Date(notice.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</time></button>)
      : <div className="card soft"><b>Chưa có thông báo</b><p>Khi có người nhắc trả tiền, thông báo sẽ hiện ở đây.</p></div>}</div>
  </>
}

/** Cho biết link bill nào sẽ được điền sẵn khi chọn người nhận. */
export function SharingNote({ title, choose }: { title?: string; choose?: () => void }) {
  return title === undefined ? null : <div className="card soft stack" role="note"><b>Gửi link bill {title}</b>
    <p>Chọn người nhận. Link được điền sẵn, bạn bấm gửi thì tin mới được gửi.</p>
    {choose && <button type="button" className="primary" onClick={choose}>Chọn người nhận</button>}</div>
}

export function Inbox({ back, open, agent, conversations, openChat, compose, sharing }: { back: () => void; open: () => void; agent: () => void; conversations: Conversation[]; openChat: (contact: Contact) => void; compose: () => void; sharing?: string }) {
  return <>
    <AppHeader title="Tin nhắn" back={back} action={<button className="icon-button" aria-label="Tin nhắn mới" title="Tin nhắn mới" onClick={compose}><Icon name="add"/></button>}/>
    <div className="stack"><SharingNote title={sharing} choose={compose}/>{conversations.map(item => <button key={item.id} className={'conversation' + (item.unread ? ' highlighted' : '')} onClick={() => openChat(item)}>
        <span aria-hidden="true">{item.name[0]}</span><span><b>{item.name}</b><small className="preview">{item.mine && 'Bạn: '}{item.text}</small></span>
        <span className="conversation-side"><time>{new Date(item.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</time>
          {item.unread > 0 && <span className="badge" aria-label={item.unread + ' tin mới'}>{item.unread}</span>}</span></button>)}
      {/* Linh là đoạn chat mẫu, không có ai nhận tin, nên không hiện khi gửi link bill. */}
      {sharing === undefined && <button className="conversation" aria-label="Linh" onClick={open}><span aria-hidden="true">L</span><span><b>Linh</b><small>Bạn gửi mình 85.000 ₫…</small></span><time>9:38</time></button>}</div>
    <button className="agent-float" aria-label="Mở Pay Agent" onClick={agent}><Icon name="wallet"/></button>
  </>
}

/** Có `clear` thì hiện nút xóa đoạn chat cạnh nút đóng. */
export function AgentSheet({ close, clear, busy, children }: { close: () => void; clear?: () => void; busy?: boolean; children: React.ReactNode }) {
  return <section className="agent-sheet" aria-label="Khay Pay Agent">
    <div className="handle"/><div className="split"><h4><Icon name="wallet-ink"/> Pay Agent</h4>
      {clear && <button type="button" className="clear-chat" disabled={busy} onClick={clear}>Xóa đoạn chat</button>}
      <button className="icon-button" aria-label="Đóng Pay Agent" onClick={close}><Icon name="close"/></button></div>
    {children}
  </section>
}

export function ContextAgent({ account, name, bills, turns, setTurns, chatError, question, initialRequest, hints, asked: markAsked, close, openBillTab, importQr }: { account: string; name: string; bills: BillActions; turns: AgentTurn[]; setTurns: (update: (items: AgentTurn[]) => AgentTurn[]) => void; chatError: string; question?: WalletQuestion; initialRequest?: string; hints: boolean; asked: () => void; close: () => void; openBillTab: (tab: WalletTab) => void; importQr: () => void }) {
  const [input, setInput] = useState('')
  const [pending, setPending] = useState(question ?? '')
  const request = useDemoRequest()
  const mic = useMic(account, setInput, request.setError)
  function send(value: string) {
    const text = value.trim()
    if (!text) return
    request.clear(); setPending(text); setInput(''); markAsked()
    void request.run(signal => demoApi.converse(text, turns, name, signal, account), turn => {
      setTurns(items => [...items, turn]); setPending('')
    }, () => { setPending(''); setInput(text) })
  }
  const asked = useRef('')
  useEffect(() => {
    const first = question ?? initialRequest ?? ''
    // Không hỏi lại khi máy được hiện trở lại sau lúc chuyển tab.
    if (!first || first === asked.current) return
    asked.current = first
    send(first)
  }, [question, initialRequest])
  return <AgentSheet close={close} busy={request.busy} clear={turns.length ? () => setTurns(() => []) : undefined}>
    {!turns.length && !pending && <div className="card soft"><b>Chào bạn, mình có thể giúp gì?</b><p>Dùng ô chat hoặc mic để trò chuyện, hỏi về ví hoặc tạo bill.</p></div>}
    <AgentTurns turns={turns} pending={pending} change={setTurns} bills={bills} openBillTab={openBillTab}/>
    {request.busy && <p role="status">Đang trả lời…</p>}
    {hints && !pending && <div className="stack context-actions"><button onClick={() => send('Thử QR trên màn hình này')}><Icon name="scan"/>Thử QR trên màn hình này</button><button onClick={() => send('Lấy link bill vừa tạo')}><Icon name="wallet-ink"/>Lấy link bill vừa tạo</button><button className="dark-icon" onClick={importQr}><Icon name="scan"/>Đưa ảnh QR vào</button></div>}
    <MicNote mic={mic}/>
    {(request.error || chatError) && <p role="alert" className="error">{request.error || chatError}</p>}
    <form className="compose" onSubmit={event => { event.preventDefault(); send(input) }}>
      <input aria-label="Nhắn Pay Agent" placeholder="Nhắn Pay Agent…" maxLength={1000} value={input} onChange={event => setInput(event.target.value)}/>
      <MicButton mic={mic}/>
      <button className="icon-button" aria-label="Gửi tin nhắn" disabled={!input.trim() || request.busy || mic.state === 'working'}><Icon name="send"/></button>
    </form>
  </AgentSheet>
}
