import { useEffect, useRef, useState } from 'react'
import { AppHeader, Icon, Phone, Qr } from '../components/ui'
import { AgentSheet, ContextAgent, Inbox, Launcher, NoticeBanner, Wallet, WalletTabs, type WalletQuestion, type WalletTab } from './PhoneHome'
import { AgentTurns } from './AgentTurns'
import { Chat, ContactPicker } from './Chat'
import { BillManager } from './Owner'
import { QrImport } from './QrImport'
import { coffee, demoApi, money, paymentFor, payments, remaining, roleText, sameName, type AgentAnswer, type AgentTurn, type Bill, type Contact, type Conversation, type Debt, type Notice, type PreparedPayment, type Profile, type Sort, type Source } from '../lib/demo'
import { ApiError } from '../lib/api'
import { aiHeaders } from '../lib/consent'
import { parseDemoQr, qrFile, readQr, readQrFile } from '../lib/qr'
import { listen } from '../lib/speech'
import { RecipientNote } from './TransferCard'
import { useDemoRequest } from './useDemoRequest'
import { useLiveData } from './useLiveData'
import { WalletToolScreen, walletTools, type WalletTool } from './WalletTools'
import type { UpdateGuide } from '../routes/App'

type View = 'messages' | 'utilities' | 'bill' | 'share' | 'debts' | 'wallet' | 'launcher' | 'inbox' | 'receivables' | 'manage' | 'compose' | 'chat' | WalletTool
export type PhoneCommand = { serial: number; target: Source | 'debt' | 'shared' | 'group'; billId?: string }
/** Mã QR nhìn thấy trên màn trò chuyện lúc mở Agent. */
type ScreenQr = { src: string; label: string }
const sorts: Record<Sort, string> = { recent: 'Mới lưu trước', oldest: 'Chưa trả lâu nhất', amount: 'Số tiền lớn nhất', reminders: 'Được nhắc nhiều nhất' }

export function DemoPhone({ account, name, others, active, command, update }: { account: string; name: string; others: string[]; active: boolean; command?: PhoneCommand; update: UpdateGuide }) {
  const [view, setView] = useState<View>('launcher')
  const [profile, setProfile] = useState<Profile>()
  const [managedBill, setManagedBill] = useState<Bill>()
  const [managerKey, setManagerKey] = useState(0)
  const [emptyDraft, setEmptyDraft] = useState(false)
  const [shareBack, setShareBack] = useState<View>('bill')
  const [billBack, setBillBack] = useState<View>('messages')
  const [context, setContext] = useState<{ question?: WalletQuestion; initialRequest?: string }>()
  const [threadInput, setThreadInput] = useState('')
  const [threadLinks, setThreadLinks] = useState<string[]>([])
  const [bill, setBill] = useState<Bill>(coffee)
  const [billId, setBillId] = useState(coffee.id)
  const [notices, setNotices] = useState<Notice[]>([])
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [contact, setContact] = useState<Contact>()
  const [personId, setPersonId] = useState('lan')
  const [sort, setSort] = useState<Sort>('recent')
  const [sortOpen, setSortOpen] = useState(false)
  const [debts, setDebts] = useState<Debt[]>([])
  const [incoming, setIncoming] = useState<Bill[]>()
  const [incomingError, setIncomingError] = useState('')
  const [highlight, setHighlight] = useState('')
  const [drawer, setDrawer] = useState(false)
  const [importing, setImporting] = useState(false)
  const [messageQr, setMessageQr] = useState<string>()
  const [message, setMessage] = useState('')
  const [sent, setSent] = useState('')
  const [turns, setTurns] = useState<AgentTurn[]>([])
  const [screenQrs, setScreenQrs] = useState<ScreenQr[]>([])
  const [pickedQr, setPickedQr] = useState<ScreenQr>()
  // Lệnh đang chờ người dùng chọn mã, hoặc đang chờ bổ sung số tiền.
  const [waiting, setWaiting] = useState<{ for: 'qr' | 'amount'; text: string }>()
  const [transfer, setTransfer] = useState<PreparedPayment>()
  const [paid, setPaid] = useState(false)
  const [listening, setListening] = useState(false)
  const request = useDemoRequest()
  const phoneContent = useRef<HTMLDivElement>(null)
  const mic = useRef<ReturnType<typeof listen> | null>(null)
  const handledCommand = useRef(0)
  useEffect(() => () => { mic.current?.cancel(); setListening(false) }, [])
  const share = bill.people.find(person => person.id === personId)
  const payment = view === 'share' && share ? paymentFor(bill, share) : view === 'utilities' ? payments.utilities : payments.messages
  // Cập nhật màn đang mở khi máy kia trả tiền, ghi nợ hoặc nhắc trả.
  useLiveData(view === 'bill' || view === 'share' ? account + ':' + bill.id : '', signal => demoApi.bill(bill.id, signal, account),
    item => setBill(previous => previous.id === item.id ? item : previous))
  useLiveData(view === 'debts' ? account + ':' + sort : '', signal => demoApi.debts(sort, signal, account), setDebts)
  useLiveData(account, signal => demoApi.profile(signal, account), setProfile)
  useLiveData(account, signal => demoApi.notices(signal, account), setNotices)
  useLiveData(account, signal => demoApi.conversations(signal, account), setConversations)
  useLiveData(view === 'receivables' ? account : '', signal => demoApi.receivedBills(signal, account),
    items => { setIncoming(items); setIncomingError('') }, setIncomingError)
  function clearAgent() {
    mic.current?.cancel()
    setListening(false); setMessage(''); setSent(''); setTurns([]); resetTransfer(); setScreenQrs([])
  }
  function resetTransfer() { setTransfer(undefined); setPaid(false); setWaiting(undefined); setPickedQr(undefined) }
  function navigate(next: View) { request.clear(); clearAgent(); setDrawer(false); setImporting(false); setContext(undefined); setView(next) }
  function openContext(value: { question?: WalletQuestion }) { setImporting(false); setContext(value) }
  function importQr() { request.clear(); clearAgent(); setDrawer(false); setContext(undefined); setMessageQr(undefined); setImporting(true) }
  function payFromMessage(payload: string) { importQr(); setMessageQr(payload) }
  function manage(item?: Bill, sample = false) { setManagedBill(item); setEmptyDraft(!item && !sample); setManagerKey(value => value + 1); navigate('manage') }
  function openRecentBill() {
    request.clear()
    void request.run(signal => demoApi.receivedBills(signal, account), items => manage(items.at(-1), true),
      () => update('group', 0, 'Bấm Thử tạo và chia bill để mở lại.', true))
  }
  function openBill(id: string, source: View = 'messages') {
    setBillBack(source); setBillId(id)
    navigate('bill')
    update('debt', 0, 'Đang mở hóa đơn…')
    void request.run(signal => demoApi.bill(id, signal, account), item => {
      setBill(item); update('debt', 1, 'Chọn tên ' + name + ' để xem phần cần trả.')
    }, () => update('debt', 0, 'Thử mở lại hóa đơn.', true))
  }
  useEffect(() => {
    // Hiện lại máy sau khi chuyển tab cũng chạy effect này, nên mỗi lệnh chỉ xử lý một lần.
    if (!command || command.serial === handledCommand.current) return
    handledCommand.current = command.serial
    if (command.target === 'group') openRecentBill()
    else if (command.target === 'debt' || command.target === 'shared') openBill(command.billId ?? coffee.id, 'launcher')
    else {
      navigate(command.target); setDrawer(true)
      update('qr', 1, 'Bấm mic hoặc nhập yêu cầu chuyển tiền.')
    }
  }, [command])
  function showDebts(nextSort: Sort = sort) {
    setSort(nextSort); setSortOpen(false)
    void request.run(signal => demoApi.debts(nextSort, signal, account), items => {
      setDebts(items); setView('debts')
      if (nextSort !== 'recent') update('debt', 6, 'Đã đổi thứ tự các khoản cần trả.')
    })
  }
  function save() {
    if (!share || request.busy) return
    update('debt', 3, 'Đang lưu khoản vào Cần trả…')
    void request.run(async signal => {
      const saved = await demoApi.saveDebt(bill.id, share.id, signal, account)
      return { saved, items: await demoApi.debts('recent', signal, account) }
    }, ({ saved, items }) => {
      setHighlight(saved.id); setDebts(items); setSort('recent'); setView('debts')
      update('debt', 5, 'Đã lưu khoản. Bấm Sắp xếp để thử đổi thứ tự.')
    }, () => update('debt', 3, 'Thử lưu lại khoản này.', true))
  }
  function openDebt(debt: Debt) {
    void request.run(signal => demoApi.bill(debt.billId, signal, account), item => {
      setBill(item); setBillId(item.id); setPersonId(debt.personId); setShareBack('debts'); setView('share')
    })
  }
  function closeNotice(notice: Notice) {
    setNotices(items => items.map(item => item.id === notice.id ? { ...item, read: true } : item))
    void demoApi.readNotice(notice.id, account).catch(() => { /* Lần tải sau sẽ hiện lại thông báo. */ })
  }
  function openNotice(notice: Notice) {
    const source = view === 'inbox' ? 'inbox' : 'launcher'
    request.clear()
    void request.run(signal => demoApi.bill(notice.billId, signal, account), item => {
      navigate('share')
      setBill(item); setBillId(item.id); setPersonId(notice.personId); setShareBack(source)
      if (!notice.read) closeNotice(notice)
      update('debt', 2, 'Bấm Ghi nợ dưới mã QR, hoặc Trả qua Pay Agent.')
    })
  }
  function openChat(value: Contact) { setContact(value); navigate('chat') }
  /** Chỉ lấy mã có phần giữa nằm trong vùng đang nhìn thấy của máy. Nhiều mã giống nhau chỉ tính một. */
  function visibleQrs(): ScreenQr[] {
    const screen = phoneContent.current?.closest('.phone-screen')?.getBoundingClientRect()
    const bottom = phoneContent.current?.querySelector('.chat-bottom')?.getBoundingClientRect().top
    const top = phoneContent.current?.querySelector('.app-header')?.getBoundingClientRect().bottom
    if (!screen) return []
    const found = new Map<string, ScreenQr>()
    for (const image of phoneContent.current!.querySelectorAll<HTMLImageElement>('img[data-chat-qr]')) {
      const box = image.getBoundingClientRect()
      const middle = box.top + box.height / 2
      if (box.height && middle > (top ?? screen.top) && middle < (bottom ?? screen.bottom)) found.set(image.src, { src: image.src, label: image.dataset.chatQr! })
    }
    return [...found.values()]
  }
  function openChatAgent() {
    // Đang xử lý thì chỉ mở lại khay, để không mất kết quả đang chờ.
    if (request.busy) return setDrawer(true)
    const found = visibleQrs()
    if (!found.length) return openContext({})
    request.clear(); setSent(''); resetTransfer(); setScreenQrs(found)
    if (found.length === 1) setPickedQr(found[0])
    openAgent()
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
    if (!text || request.busy) return
    // Đang chờ số tiền thì ghép với lệnh trước. Chỉ gõ số thì hiểu là đồng.
    const answersAmount = waiting?.for === 'amount' && /\d/.test(text)
    submit(text, answersAmount ? waiting.text + '. ' + (/^\d+$/.test(text) ? text + ' đồng' : text) : text, pickedQr)
  }
  function pickQr(item: ScreenQr) {
    setPickedQr(item)
    if (waiting?.for === 'qr') submit(waiting.text, waiting.text, item)
  }
  /** `text` là câu hiện trong chat, `command` là câu đầy đủ để kiểm tra lệnh. */
  function submit(text: string, command: string, picked?: ScreenQr) {
    const source = view === 'share' ? 'bill' : view === 'utilities' ? 'utilities' : 'messages'
    const image = view === 'chat' ? undefined : phoneContent.current?.querySelector<HTMLImageElement>('[data-payment-qr]')
    if (view !== 'chat' && !image) return
    setSent(text); setMessage(''); setTransfer(undefined); setPaid(false); setWaiting(undefined)
    update('qr', 2, 'Đang đọc QR và kiểm tra yêu cầu…')
    const say = (reply: string): AgentAnswer => ({ kind: 'other', provider: 'rules', reply })
    type Result = { prepared?: PreparedPayment; answer?: AgentAnswer; wait?: 'qr' | 'amount' }
    void request.run(async (signal): Promise<Result> => {
      const consent = await aiHeaders() // một câu chỉ hỏi đồng ý một lần, dù có thể gọi hai API
      signal.throwIfAborted()
      let label = screenQrs.map(item => item.label).join(' và ')
      try {
        if (image) {
          const parsed = await readQr(image)
          label = parsed.to + ', ' + money(parsed.amount)
          return { prepared: await demoApi.preparePayment(parsed, command, source, signal, account, consent) }
        }
        if (!picked) {
          await demoApi.checkTransferRequest(command, signal, account, consent)
          return { answer: say('Mình thấy ' + screenQrs.length + ' mã QR trên màn hình. Bạn muốn dùng mã nào?'), wait: 'qr' }
        }
        label = picked.label
        const file = qrFile(picked.src)
        const payload = file && (await readQrFile(file, signal)).codes[0]
        if (!payload) throw new Error('Không đọc được mã QR trên màn hình. Hãy thử lại.')
        const demo = parseDemoQr(payload)
        return { prepared: demo ? await demoApi.preparePayment(demo, command, source, signal, account, consent)
          : await demoApi.prepareExternal({ payload, request: command }, signal, account, consent) }
      } catch (reason) {
        if (reason instanceof ApiError && reason.code === 'AMOUNT_REQUIRED') {
          return { answer: say('QR này chưa có số tiền. Bạn muốn chuyển bao nhiêu?'), wait: 'amount' }
        }
        if (!(reason instanceof ApiError) || reason.code !== 'INTENT_UNCLEAR') throw reason
        // Không phải lệnh chuyển tiền thì trò chuyện như bình thường. Chưa tạo giao dịch nào.
        const answer = await demoApi.ask(text, turns, signal, account, consent)
        // Bộ luật không trò chuyện được, nên giữ hướng dẫn cách chuyển tiền.
        if (answer.kind === 'other' && answer.provider === 'rules') throw reason
        return { answer: answer.kind === 'read_qr'
          ? { ...answer, reply: 'Mình thấy mã QR: ' + label + '. Nhắn "Chuyển tiền" để mình hiện thẻ xác nhận.' } : answer }
      }
    }, ({ prepared, answer, wait }) => {
      if (prepared) { setTransfer(prepared); update('qr', 4, 'Kiểm tra thông tin rồi bấm Xác nhận chuyển.') }
      else if (answer) {
        setTurns(items => [...items, { text, answer }]); setSent('')
        if (wait) setWaiting({ for: wait, text: command })
        update('qr', wait ? 2 : 1, wait === 'qr' ? 'Chọn mã QR muốn dùng.' : wait ? 'Nhập số tiền cần chuyển.' : 'Bấm mic hoặc nhập yêu cầu chuyển tiền.')
      }
    },
    () => { setSent(''); setMessage(text); update('qr', 2, 'Kiểm tra yêu cầu rồi gửi lại.', true) })
  }
  function cancelTransfer() {
    if (request.busy) return
    setTurns(items => [...items, { text: sent, answer: { kind: 'other', provider: 'rules', reply: 'Đã hủy thẻ này. Chưa có tiền nào được chuyển.' } }])
    setSent(''); setTransfer(undefined); request.setError('')
    update('qr', 1, 'Bấm mic hoặc nhập yêu cầu chuyển tiền.')
  }
  function confirm() {
    if (!transfer || request.busy || paid) return
    update('qr', 5, 'Đang xử lý giao dịch mô phỏng…')
    void request.run(signal => demoApi.confirmPayment(transfer, signal, account), () => {
      setPaid(true)
      if (view === 'share') setBill(previous => ({ ...previous, people: previous.people.map(person => person.id === personId ? { ...person, paid: true } : person) }))
      update('qr', 6, 'Đã chuyển tiền mô phỏng. Xem kết quả trong chat.')
    }, () => update('qr', 5, 'Thử xác nhận lại.', true))
  }
  const tool = view in walletTools ? view as WalletTool : undefined
  // Người kia có thể vừa được đổi tên trong database.
  const chatContact = contact && { id: contact.id, name: conversations.find(item => item.id === contact.id)?.name ?? contact.name }
  const unread = notices.filter(notice => !notice.read && !notice.paid).length + conversations.reduce((sum, item) => sum + item.unread, 0)
  const titles: Partial<Record<View, string>> = { ...walletTools, compose: 'Tin nhắn mới', chat: chatContact?.name, messages: 'Tin nhắn', utilities: 'Tiền điện nước', bill: 'Bill ' + bill.owner + ' gửi', share: 'Phần của ' + (share?.name ?? 'bạn'), debts: 'Hóa đơn', receivables: 'Hóa đơn' }
  const hasQr = view === 'messages' || view === 'utilities' || (view === 'share' && !share?.paid)
  function openBillTab(tab: WalletTab) {
    if (tab === 'debts') { setContext(undefined); showDebts() }
    else navigate('receivables')
  }
  return <Phone account={account} name={name} active={active} view={view} goHome={() => navigate('launcher')}>
    <div ref={phoneContent} className={'screen-content' + (view === 'launcher' ? ' launcher' : '')}>
      <NoticeBanner notice={notices.find(notice => !notice.read && !notice.paid)} open={openNotice} close={closeNotice}/>
      {titles[view] && <AppHeader title={titles[view]!} subtitle={view === 'messages' ? 'Linh' : undefined}
        back={() => navigate(view === 'share' ? shareBack : view === 'bill' ? billBack : view === 'messages' || view === 'compose' || view === 'chat' ? 'inbox' : view === 'debts' || view === 'receivables' || tool ? 'wallet' : 'launcher')}/>}
      {view === 'manage' && <BillManager key={managerKey} account={account} name={name} others={others} bill={managedBill} empty={emptyDraft} back={() => navigate('receivables')} update={update}/>}
      {view === 'launcher' && <Launcher profile={profile} unread={unread} wallet={() => navigate('wallet')} inbox={() => navigate('inbox')} utilities={() => navigate('utilities')} agent={() => openContext({})}/>}
      {view === 'wallet' && <Wallet account={account} profile={profile} scan={importQr} back={() => navigate('launcher')} ask={question => openContext({ question })} openBillTab={openBillTab} openTool={navigate} create={() => manage()}/>}
      {tool && <WalletToolScreen key={tool} tool={tool} account={account} profile={profile}/>}
      {view === 'inbox' && <Inbox back={() => navigate('launcher')} open={() => navigate('messages')} agent={() => openContext({})} notices={notices} openNotice={openNotice}
        conversations={conversations} openChat={openChat} compose={() => navigate('compose')}/>}
      {view === 'compose' && <ContactPicker account={account} choose={openChat}/>}
      {view === 'chat' && chatContact && <Chat key={chatContact.id} account={account} contact={chatContact} openBill={id => openBill(id, 'chat')}
        pay={payFromMessage} covered={importing || drawer || !!context} openAgent={openChatAgent}/>}
      {view === 'receivables' && <div className="stack">
        <div className="segments"><button className="primary" aria-current="page">Cần thu</button><button onClick={() => openBillTab('debts')}>Cần trả</button></div>
        <button className="primary" onClick={() => manage()}>Tạo bill</button>
        {incomingError && <p className="error" role="alert">{incomingError}</p>}
        {!incoming ? !incomingError && <p role="status">Đang tải hóa đơn…</p> : incoming.length ? incoming.map(item => <button key={item.id} className="debt-card" onClick={() => manage(item)}>
          <b>{item.title}</b><strong>{money(item.people.reduce((total, person) => total + remaining(person), 0))}</strong><small>Còn phải thu · {item.people.filter(person => person.paid).length}/{item.people.length} người đã trả</small>
        </button>) : <div className="card"><b>Chưa có bill cần thu</b><p>Tạo bill để chia tiền với bạn bè.</p></div>}
      </div>}
      {view === 'messages' && <div className="stack message-screen">
        <p className="timestamp">Hôm nay, 9:38</p><div className="bubble">Bạn gửi mình 85.000 ₫ tiền cà phê nha.</div>
        <div className="qr-card"><Qr payment={payments.messages}/><b>Linh · 85.000 ₫</b></div>
        {coffee.people.some(person => sameName(person.name, name)) && <button className="bill-preview" onClick={() => openBill(coffee.id)}><strong><Icon name="bill" /> Cà phê</strong><small>Bill chia tiền · 255.000 ₫ · 3 người</small><b>Mở link hóa đơn</b></button>}
      </div>}
      {view === 'utilities' && <div className="stack"><div className="card soft"><h4>Điện nước An Bình</h4><small>HÓA ĐƠN THÁNG 11</small><p className="amount">{money(payment.amount)}</p><p>{paid ? '✓ Đã thanh toán' : '○ Chưa thanh toán'}</p><p>Hạn 10/12</p></div><div className="qr-card large"><Qr payment={payment}/><b>{money(payment.amount)}</b></div><div className="card">Tiền điện 306.000 ₫<br/>Tiền nước 122.000 ₫</div></div>}
      {view === 'bill' && <div className="stack">
        {request.busy ? <p role="status">Đang mở hóa đơn…</p> : request.error || bill.id !== billId ? <button onClick={() => openBill(billId, billBack)}>Thử mở lại</button> : <>
          <div className="card soft"><h4>{bill.title}</h4><small>Tổng hóa đơn</small><p className="amount">{money(bill.total)}</p><p>{bill.owner} nhận tiền · {bill.people.length} người chia</p>{bill.myRole && <p><span className="role">{roleText[bill.myRole]}</span></p>}</div>
          <h4>Chọn tên của bạn</h4>
          {bill.people.map(person => <button key={person.id} className="entry" onClick={() => {
            setPersonId(person.id); setShareBack('bill'); setView('share'); update('debt', 2, 'Bấm Ghi nợ dưới mã QR để lưu khoản này.')
          }}><b>{person.name}</b><span>{money(person.amount)}</span><small>{person.paid ? '✓ Đã trả' : '○ Chưa trả'}</small></button>)}
        </>}
      </div>}
      {view === 'share' && share && <div className="stack">
        <div className="card soft"><h4>{bill.title}</h4><p className="amount">{money(payment.amount)}</p><p>{bill.note} · {bill.owner} nhận tiền</p>{bill.myRole && <p><span className="role">{roleText[bill.myRole]}</span></p>}</div>
        {share.paid ? <p className="success">✓ Đã thanh toán</p> : <><div className="qr-card large"><Qr payment={payment}/><b>{money(payment.amount)}</b></div>
        <button className="primary" disabled={request.busy} onClick={save}>{request.busy ? 'Đang lưu…' : 'Ghi nợ'}</button><button onClick={openAgent}>Trả qua Pay Agent</button></>}
        <button onClick={() => showDebts()}>Mở Cần trả</button>
      </div>}
      {view === 'debts' && <div className="stack">
        <div className="segments"><button onClick={() => navigate('receivables')}>Cần thu</button><button className="primary" aria-current="page">Cần trả</button></div>
        <div className="split"><div><h4>Khoản cần trả</h4><small>{sorts[sort]}</small></div><button onClick={() => setSortOpen(!sortOpen)} aria-expanded={sortOpen}>Sắp xếp</button></div>
        {sortOpen && <div className="sort-list">{Object.entries(sorts).map(([key, label]) => <button key={key} onClick={() => showDebts(key as Sort)}>{label}</button>)}</div>}
        {debts.map(debt => <button key={debt.id} className={'debt-card' + (highlight === debt.id ? ' highlighted' : '')} onClick={() => openDebt(debt)}>
          <b>{debt.title}</b><strong>{money(debt.amount)}</strong><small>{debt.recipient} nhận · {Math.max(0, Math.floor((Date.now() - debt.savedAt) / 86400000)) || 'Hôm nay'}{Date.now() - debt.savedAt >= 86400000 ? ' ngày' : ''} · {debt.reminders ? debt.reminders + ' lần nhắc' : 'Chưa được nhắc'}</small>
        </button>)}
      </div>}
      {(view === 'debts' || view === 'receivables') && <WalletTabs active="bills" home={() => navigate('wallet')} scan={importQr} bills={() => {}}/>}
      {request.error && !drawer && <p className="error screen-error" role="alert">{request.error}</p>}
      {view === 'messages' && threadLinks.length > 0 && <div className="stack thread-links">{threadLinks.map((item, index) => <a className="bubble mine" key={index} href={item}>✓ Đã gửi link hóa đơn</a>)}</div>}
      {view === 'messages' && !drawer && !importing && <form className="thread-compose" onSubmit={event => {
        event.preventDefault()
        try { const url = new URL(threadInput); if (url.origin !== location.origin || !url.searchParams.has('bill')) return request.setError('Hãy dán link hóa đơn Pay Agent.'); setThreadLinks(items => [...items, url.href]); setThreadInput(''); request.setError('') }
        catch { request.setError('Hãy dán link hóa đơn Pay Agent.') }
      }}><input aria-label="Tin nhắn" value={threadInput} onChange={event => setThreadInput(event.target.value)} placeholder="Tin nhắn"/>
      <button type="button" className="icon-button dark-icon" aria-label="Gửi ảnh QR" onClick={importQr}><Icon name="scan"/></button>
      <button className="icon-button" aria-label="Gửi tin nhắn Linh" disabled={!threadInput.trim()}><Icon name="send"/></button></form>}
      {importing && <QrImport key={messageQr} account={account} initial={messageQr} close={() => setImporting(false)}/>}
      {context && !importing && <ContextAgent account={account} question={context.question} initialRequest={context.initialRequest} close={() => setContext(undefined)} openBillTab={openBillTab} importQr={importQr}/>}

      {hasQr && !drawer && !context && !importing && <button className={'agent-float' + (view === 'messages' ? ' above-compose' : '')} aria-label="Mở Pay Agent" onClick={openAgent}><Icon name="wallet" /></button>}
      {drawer && !context && <AgentSheet close={() => { mic.current?.cancel(); setListening(false); setDrawer(false) }}>
        {!sent && !turns.length && <p className="bubble">{pickedQr ? 'Mình thấy mã QR: ' + pickedQr.label + '. Bạn muốn chuyển tiền theo mã này không?' : 'Mình có thể đọc QR trên màn hình này và trò chuyện với bạn.'}</p>}
        <AgentTurns turns={turns} pending={sent} openBillTab={openBillTab}/>
        {screenQrs.length > 1 && !transfer && <div className="stack" role="group" aria-label="Chọn mã QR trên màn hình"><small>Mã QR trên màn hình</small>
          {screenQrs.map(item => <button type="button" key={item.src} aria-pressed={pickedQr === item} disabled={request.busy} onClick={() => pickQr(item)}>{item.label}</button>)}</div>}
        {transfer && <div className="card soft receipt"><h4 className={paid ? 'success' : ''}>{paid ? '✓ Đã chuyển tiền' : 'Xác nhận chuyển khoản'}</h4>
          <p>Người nhận <b>{transfer.to}</b></p>{transfer.bankName && <><p>Ngân hàng <b>{transfer.bankName}</b></p><p>Số tài khoản <b>{transfer.accountNumber}</b></p></>}<p>Số tiền <b>{money(transfer.amount)}</b></p><p>Nội dung <b>{transfer.memo}</b></p>
          <RecipientNote transfer={transfer}/>
          {paid ? <small>Mô phỏng</small> : <><button className="primary" disabled={request.busy} onClick={confirm}>{request.busy ? 'Đang chuyển…' : 'Xác nhận chuyển'}</button>
            <button type="button" disabled={request.busy} onClick={cancelTransfer}>Hủy</button></>}
        </div>}
        {request.error && <p className="error" role="alert">{request.error}</p>}
        {request.busy && !transfer && <small role="status">Đang xử lý…</small>}
        <div className="agent-suggestions">
          <button className="sample" aria-label="Dùng câu mẫu" disabled={request.busy} onClick={() => setMessage(view === 'chat' ? 'Chuyển tiền theo mã QR này' : 'Chuyển ' + money(payment.amount) + ' cho ' + payment.to + ' theo QR.')}>Thử QR trên màn hình này</button>
          <button className="sample" disabled={request.busy} onClick={importQr}>Đưa ảnh QR vào</button>
          <button className="sample" disabled={request.busy} onClick={() => setContext({ initialRequest: 'Lấy link bill vừa tạo' })}>Lấy link bill vừa tạo</button>
        </div>
        <form className="compose" onSubmit={send}><input aria-label="Nhắn Pay Agent" placeholder="Nhắn Pay Agent…" maxLength={1000} value={message} onChange={event => setMessage(event.target.value)} />
          <button type="button" className="icon-button" aria-label={listening ? 'Xong ghi âm' : 'Nói với Pay Agent'} onClick={record} disabled={request.busy}>{listening ? 'Xong' : <Icon name="mic" />}</button>
          <button className="icon-button" aria-label="Gửi tin nhắn" disabled={request.busy || !message.trim()}><Icon name="send" /></button></form>
      </AgentSheet>}
    </div>
  </Phone>
}
