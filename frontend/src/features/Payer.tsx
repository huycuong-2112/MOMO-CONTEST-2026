import { Activity, useEffect, useRef, useState } from 'react'
import { AppHeader, Icon, Phone, Qr } from '../components/ui'
import { AgentSheet, ContextAgent, Inbox, Launcher, NoticeBanner, Notices, SharingNote, Wallet, WalletTabs, type WalletQuestion, type WalletTab } from './PhoneHome'
import { AgentTurns } from './AgentTurns'
import { BillPage, BrowserFrame, WebHeader } from './BrowserApp'
import { Chat, ContactPicker, QrThumb } from './Chat'
import type { BillActions } from './BillDraftCard'
import { BillManager } from './Owner'
import { inspectCodes, isUnknown, QrImport, type Code } from './QrImport'
import { demoApi, money, paymentFor, payments, remaining, roleText, sameName, sampleBill, type AgentAnswer, type AgentTurn, type Bill, type BillDraft, type Contact, type Conversation, type Debt, type Notice, type PreparedPayment, type Profile, type Sort, type Source } from '../lib/demo'
import { ApiError } from '../lib/api'
import { aiHeaders } from '../lib/consent'
import { billStages, fromTrace, journeys, moneyStages, qrStages, type Notes } from './journeys'
import { readQrFile } from '../lib/qr'
import { billIdIn } from '../lib/links'
import { captureScreen } from '../lib/screen'
import { ProviderNote, RecipientNote, ShareLine } from './TransferCard'
import { useAgentChat } from './useAgentChat'
import { useDemoRequest } from './useDemoRequest'
import { useFirstHints } from './useFirstHints'
import { useLiveData } from './useLiveData'
import { MicButton, MicNote, useMic } from './useMic'
import { WalletToolScreen, walletTools, type WalletTool } from './WalletTools'
import type { UpdateGuide } from '../routes/App'

type View = 'utilities' | 'share' | 'debts' | 'wallet' | 'launcher' | 'inbox' | 'notices' | 'receivables' | 'manage' | 'compose' | 'chat' | 'browser' | WalletTool
/** Chỗ để quay lại, gồm cả khay Agent đang mở và câu đang gõ dở. */
type Place = { view: View; agent?: 'screen' | 'general'; typed?: string; contact?: Contact }
export type PhoneCommand = { serial: number; target: Source | 'debt' | 'shared' | 'group' | 'home' | 'ask'; billId?: string; question?: string }
/** Mã QR chuyển tiền đọc được ở lần quét màn hình gần nhất. */
type ScreenQr = Code & { label: string }
/** Giao dịch bị từ chối vì các lý do này thì Agent giải thích ngay trong chat. Lỗi mạng hay lỗi khác vẫn báo đỏ để gửi lại. */
const explained = ['AMOUNT_MISMATCH', 'RECIPIENT_NOT_FOUND', 'SELF_TRANSFER', 'SHARE_CLOSED', 'QR_MISMATCH']
const billLink = (id: string) => location.origin + '/?bill=' + encodeURIComponent(id)
const messageViews: View[] = ['inbox', 'compose', 'chat']
const sorts: Record<Sort, string> = { recent: 'Mới lưu trước', oldest: 'Chưa trả lâu nhất', amount: 'Số tiền lớn nhất', reminders: 'Được nhắc nhiều nhất' }

export function DemoPhone({ account, name, others, active, command, update }: { account: string; name: string; others: string[]; active: boolean; command?: PhoneCommand; update: UpdateGuide }) {
  const [view, setView] = useState<View>('launcher')
  const [profile, setProfile] = useState<Profile>()
  const [preparedBill, setPreparedBill] = useState<BillDraft>()
  const [managedBill, setManagedBill] = useState<Bill>()
  const [managerKey, setManagerKey] = useState(0)
  const [emptyDraft, setEmptyDraft] = useState(false)
  const [voiceStart, setVoiceStart] = useState(false)
  const [shareBack, setShareBack] = useState<Place>({ view: 'launcher' })
  const [browserBack, setBrowserBack] = useState<Place>({ view: 'launcher' })
  const [manageBack, setManageBack] = useState<Place>({ view: 'receivables' })
  const [inboxBack, setInboxBack] = useState<Place>({ view: 'launcher' })
  // Link bill đang chờ gửi. `offered` là những người đã được điền sẵn link, để không điền lại sau khi gửi.
  const [sharing, setSharing] = useState<{ link: string; title: string; offered: string[] }>()
  const [prefill, setPrefill] = useState<{ id: string; link: string }>()
  // `serial` đổi mỗi lần bảng hướng dẫn gửi câu hỏi, để gửi lại được cùng một câu.
  const [context, setContext] = useState<{ question?: WalletQuestion; initialRequest?: string; serial?: number }>()
  const [bill, setBill] = useState<Bill>(sampleBill)
  const [notices, setNotices] = useState<Notice[]>([])
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [contact, setContact] = useState<Contact>()
  // Đoạn chat đã mở chỉ được ẩn đi khi rời màn, để giữ tin đang soạn, QR đính kèm và chỗ đang đọc.
  const [chats, setChats] = useState<Contact[]>([])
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
  const { turns, setTurns, error: chatError } = useAgentChat(account)
  /** Thêm lượt chat, rồi cho bảng hướng dẫn thấy các bước backend đã chạy cho câu đó. */
  const addTurns = (change: (items: AgentTurn[]) => AgentTurn[]) => setTurns(items => {
    const next = change(items)
    const turn = next.length > items.length ? next.at(-1) : undefined
    if (turn) queueMicrotask(() => showTrace(turn))
    return next
  })
  function showTrace({ text, answer, draft }: AgentTurn) {
    const trace = answer.trace ?? []
    if (draft && trace.some(step => step.stage === 'extract')) {
      const { notes } = fromTrace(trace, billStages, text, 3)
      return update('group', 3, 'Kiểm tra bản nháp rồi bấm Xác nhận tạo bill.', false, { notes })
    }
    // Câu hỏi về dữ liệu, hoặc câu bị dừng ở bước xét quyền.
    if (!trace.some(step => step.stage === 'data' || !step.ok)) return
    const { notes, step, stop } = fromTrace(trace, moneyStages, text, 6)
    update('debt', step, stop ? 'MoCare dừng ở bước ' + journeys.debt.steps[step][0] + '. Không có dữ liệu nào bị lộ.'
      : 'Xong. Thử câu còn lại, hoặc hỏi "So sánh tháng 11 với tháng 12".', false, { notes, stop })
  }
  const [address, setAddress] = useState('')
  const [screenQrs, setScreenQrs] = useState<ScreenQr[]>([])
  const [pickedQr, setPickedQr] = useState<ScreenQr>()
  // Lệnh đang chờ người dùng chọn mã, hoặc đang chờ số tiền cho đúng mã đã hỏi.
  const [waiting, setWaiting] = useState<{ for: 'qr' | 'amount'; text: string; qr?: ScreenQr }>()
  const [scanning, setScanning] = useState(false)
  const [transfer, setTransfer] = useState<PreparedPayment>()
  const [paid, setPaid] = useState(false)
  const [asked, setAsked] = useState(false) // đã gửi tin cho Agent, kể cả tin bị lỗi
  const hints = useFirstHints(account, drawer || !!context, asked || turns.length > 0)
  const request = useDemoRequest()
  const phoneContent = useRef<HTMLDivElement>(null)
  const handledCommand = useRef(0)
  const mic = useMic(account, setMessage, request.setError)
  const share = bill.people.find(person => person.id === personId)
  const payment = view === 'share' && share ? paymentFor(bill, share) : payments.utilities
  // Cập nhật màn đang mở khi máy kia trả tiền, ghi nợ hoặc nhắc trả.
  useLiveData(view === 'share' ? account + ':' + bill.id : '', signal => demoApi.bill(bill.id, signal, account),
    item => setBill(previous => previous.id === item.id ? item : previous))
  useLiveData(view === 'debts' ? account + ':' + sort : '', signal => demoApi.debts(sort, signal, account), setDebts)
  useLiveData(account, signal => demoApi.profile(signal, account), setProfile)
  useLiveData(account, signal => demoApi.notices(signal, account), setNotices)
  useLiveData(account, signal => demoApi.conversations(signal, account), setConversations)
  useLiveData(view === 'receivables' ? account : '', signal => demoApi.receivedBills(signal, account),
    items => { setIncoming(items); setIncomingError('') }, setIncomingError)
  function clearAgent() {
    mic.cancel()
    setMessage(''); setSent(''); resetTransfer(); setScreenQrs([])
  }
  function resetTransfer() { setTransfer(undefined); setPaid(false); setWaiting(undefined); setPickedQr(undefined) }
  function navigate(next: View) { if (!messageViews.includes(next)) { setSharing(undefined); setPrefill(undefined) } request.clear(); clearAgent(); setDrawer(false); setImporting(false); setContext(undefined); setView(next) }
  const inChat = view === 'chat'
  const here = (): Place => ({ view, agent: drawer ? 'screen' : context ? 'general' : undefined, typed: message, contact })
  function goTo(place: Place) {
    navigate(place.view)
    if (place.view === 'chat' && place.contact) setContact(place.contact)
    if (place.agent === 'screen') { setDrawer(true); setMessage(place.typed ?? '') }
    if (place.agent === 'general') setContext({})
  }
  function openContext(value: { question?: WalletQuestion }) { setImporting(false); setContext(value) }
  function importQr() { request.clear(); clearAgent(); setDrawer(false); setContext(undefined); setMessageQr(undefined); setImporting(true) }
  function payFromMessage(payload: string) { importQr(); setMessageQr(payload) }
  function manage(item?: Bill, sample = false, prepared?: BillDraft, from: Place = { view: 'receivables' }, voice = false) { setVoiceStart(voice); setManageBack(from); setManagedBill(item); setPreparedBill(prepared); setEmptyDraft(!item && !sample); setManagerKey(value => value + 1); navigate('manage') }

  /** Link bill luôn mở bằng app Trình duyệt trong máy. Bấm Quay lại thì về đúng chỗ vừa mở link. */
  function openLink(link: string, from: Place = here()) {
    setBrowserBack(from); setAddress(link); navigate('browser')
  }
  useEffect(() => {
    // Hiện lại máy sau khi chuyển tab cũng chạy effect này, nên mỗi lệnh chỉ xử lý một lần.
    if (!command || command.serial === handledCommand.current) return
    handledCommand.current = command.serial
    // Bảng hướng dẫn mở form trống ở chế độ giọng nói, để người thử tự nói hoặc dùng câu mẫu.
    if (command.target === 'group') manage(undefined, false, undefined, { view: 'launcher' }, true)
    else if (command.target === 'home') navigate('launcher')
    else if (command.target === 'ask') { setImporting(false); setContext({ initialRequest: command.question, serial: command.serial }) }
    else if (command.target === 'debt' || command.target === 'shared') openLink(billLink(command.billId ?? sampleBill.id), { view: 'launcher' })
    else {
      navigate(command.target); setDrawer(true)
      qrStep(0, 'Bấm mic hoặc nhập yêu cầu chuyển tiền.')
    }
  }, [command])
  function showDebts(nextSort: Sort = sort) {
    setSort(nextSort); setSortOpen(false)
    void request.run(signal => demoApi.debts(nextSort, signal, account), items => {
      setDebts(items); setView('debts')
    })
  }
  function save() {
    if (!share || request.busy) return
    void request.run(async signal => {
      const saved = await demoApi.saveDebt(bill.id, share.id, signal, account)
      return { saved, items: await demoApi.debts('recent', signal, account) }
    }, ({ saved, items }) => {
      setHighlight(saved.id); setDebts(items); setSort('recent'); setView('debts')
    })
  }
  function openDebt(debt: Debt) {
    void request.run(signal => demoApi.bill(debt.billId, signal, account), item => {
      setBill(item); setPersonId(debt.personId); setShareBack({ view: 'debts' }); setView('share')
    })
  }
  function closeNotice(notice: Notice) {
    setNotices(items => items.map(item => item.id === notice.id ? { ...item, read: true } : item))
    void demoApi.readNotice(notice.id, account).catch(() => { /* Lần tải sau sẽ hiện lại thông báo. */ })
  }
  function openNotice(notice: Notice) {
    // Đang xem hóa đơn thì giữ chỗ quay lại cũ, để vẫn về được đoạn chat đã mở link.
    const from: Place = view === 'browser' || webShare ? browserBack : view === 'share' ? shareBack
      : inChat || view === 'notices' ? here() : { view: 'launcher' }
    request.clear()
    void request.run(signal => demoApi.bill(notice.billId, signal, account), item => {
      navigate('share')
      setBill(item); setPersonId(notice.personId); setShareBack(from)
      if (!notice.read) closeNotice(notice)
    })
  }
  const bills: BillActions = {
    account,
    edit: draft => manage(undefined, false, draft, inChat ? here() : undefined),
    open: id => {
      const from = inChat ? here() : undefined
      request.clear(); void request.run(signal => demoApi.bill(id, signal, account), item => manage(item, false, undefined, from))
    },
  }
  /** Chia sẻ link bill bằng app Tin nhắn thật. Bấm Quay lại ở Tin nhắn thì về đúng bill này. */
  function openMessages(item: Bill, link: string) {
    setManagedBill(item); setInboxBack({ view: 'manage' })
    navigate('inbox'); setSharing({ link, title: item.title, offered: [] })
  }
  function leaveInbox() { setInboxBack({ view: 'launcher' }); goTo(inboxBack) } // chỉ về bill một lần, để không quay vòng
  function openChat(value: Contact) {
    if (sharing && !sharing.offered.includes(value.id)) {
      setPrefill({ id: value.id, link: sharing.link }); setSharing({ ...sharing, offered: [...sharing.offered, value.id] })
    }
    setContact(value); setChats(items => items.some(item => item.id === value.id) ? items : [...items, value])
    navigate('chat')
  }
  function openChatAgent() {
    // Đang xử lý thì chỉ mở lại khay, để không mất kết quả đang chờ.
    if (!request.busy) { request.clear(); setSent(''); resetTransfer(); setScreenQrs([]) }
    openAgent()
  }
  /** Ảnh được lấy ngay khi gọi, nên đúng với những gì đang hiện lúc bấm gửi. */
  function shoot() {
    const screen = phoneContent.current?.closest<HTMLElement>('.phone-screen')
    return screen ? captureScreen(screen) : Promise.reject(new Error('Không tìm thấy màn hình để quét.'))
  }
  async function readShot(shot: Promise<File>, signal: AbortSignal) {
    const codes = await inspectCodes((await readQrFile(await shot, signal)).codes, signal, account)
    return {
      found: codes.filter(code => code.info.kind === 'transfer' && !isUnknown(code))
        .map((code): ScreenQr => ({ ...code, label: code.info.label + (code.info.amount ? ' · ' + money(code.info.amount) : '') })),
      refused: codes.filter(isUnknown).map(code => code.info.label),
      skipped: codes.filter(code => code.info.kind !== 'transfer').map(code => code.info.label),
    }
  }
  function openAgent() { setDrawer(true); qrStep(0, 'Bấm mic hoặc nhập yêu cầu chuyển tiền.') }
  // Các dòng chi tiết của hành trình QR, cộng dồn qua nhiều lần gọi backend. Về bước đầu thì xóa.
  const qrNotes = useRef<Notes>({})
  function qrStep(step: number, hint: string, add: Notes = {}, error = false, stop = false) {
    qrNotes.current = step === 0 ? {} : { ...qrNotes.current, ...add }
    update('qr', step, hint, error, { notes: qrNotes.current, stop })
  }
  function send(event: React.FormEvent) {
    event.preventDefault()
    const text = message.trim()
    if (!text || request.busy) return
    // Đang chờ số tiền thì ghép với lệnh trước. Chỉ gõ số thì hiểu là đồng.
    const answersAmount = waiting?.for === 'amount' && /\d/.test(text)
    if (answersAmount) submit(text, { command: waiting.text + '. ' + (/^\d+$/.test(text) ? text + ' đồng' : text), qr: waiting.qr })
    else submit(text)
  }
  function pickQr(item: ScreenQr) {
    setPickedQr(item)
    submit('Dùng mã ' + item.label, { command: waiting?.for === 'qr' ? waiting.text : 'Chuyển tiền theo mã QR này', qr: item, tapped: true })
  }
  /**
   * Câu nhập hoặc nói: AI hiểu yêu cầu trước, rồi app mới quét hoặc kiểm tra giao dịch.
   * Lệnh chuyển tiền luôn quét những gì đang hiện rồi chờ người dùng bấm chọn mã, kể cả khi chỉ có một mã.
   * `scan`: người dùng bấm nút quét. `command`: nối tiếp lệnh chuyển tiền đang chờ, với mã `qr` đã chọn.
   * Hai trường hợp này đã rõ yêu cầu nên không cần hỏi AI lại. `tapped`: `text` là nhãn của mã, không phải câu người dùng nhập.
   */
  function submit(text: string, known: { scan?: true; command?: string; qr?: ScreenQr; tapped?: true } = {}) {
    const command = known.command ?? text
    const source = view === 'share' ? 'bill' : view === 'utilities' ? 'utilities' : 'messages'
    const before = waiting
    const shot = shoot()
    shot.catch(() => { /* Lỗi được báo khi cần dùng ảnh. */ })
    setScanning(!!known.scan)
    setAsked(true); setSent(text); setMessage(''); setTransfer(undefined); setPaid(false); setWaiting(undefined)
    qrStep(known.scan ? 1 : known.tapped ? 3 : 2, known.scan ? 'Đang quét màn hình…' : known.tapped ? 'Đang kiểm tra mã QR…' : 'Đang hiểu yêu cầu…',
      known.tapped ? {} : { 0: { text: '“' + text + '”', ok: true } })
    const say = (reply: string, understood?: AgentAnswer): AgentAnswer => ({ kind: understood?.kind ?? 'other', provider: understood?.provider ?? 'rules', reply })
    type Result = { prepared?: PreparedPayment; answer?: AgentAnswer; turn?: AgentTurn; wait?: { for: 'qr' | 'amount'; text: string; qr?: ScreenQr }; found?: ScreenQr[]; stopped?: true }
    const refuse = (labels: string[]) => labels.length ? ' Từ chối chuyển tiền tới ' + labels.join(', ') + ': người nhận chưa được khai báo trong database.' : ''
    async function scanScreen(signal: AbortSignal, understood?: AgentAnswer): Promise<Result> {
      setScanning(true)
      const { found, refused, skipped } = await readShot(shot, signal)
      const ignored = refuse(refused) + (skipped.length ? ' Mình bỏ qua mã không dùng để chuyển tiền: ' + skipped.join(', ') + '.' : '')
      if (!found.length) return { found, answer: say('Mình đã quét màn hình nhưng không thấy mã QR chuyển tiền. Hãy cuộn để thấy đủ mã rồi quét lại.' + ignored, understood) }
      // Quét xong chưa tạo thẻ. Người dùng bấm vào mã thì mới kiểm tra giao dịch.
      return { found, wait: { for: 'qr', text: 'Chuyển tiền theo mã QR này' },
        answer: say((found.length === 1 ? 'Mình đã quét màn hình và thấy 1 mã QR. Bấm vào mã để chuyển tiền.'
          : 'Mình đã quét màn hình và thấy ' + found.length + ' mã QR. Bấm vào mã bạn muốn dùng.') + ignored, understood) }
    }
    void request.run(async (signal): Promise<Result> => {
      if (known.scan) return scanScreen(signal)
      const consent = await aiHeaders() // một câu chỉ hỏi đồng ý một lần, dù có thể gọi hai API
      signal.throwIfAborted()
      /** Trả lời cho mọi yêu cầu không phải chuyển tiền. Không có kết quả nghĩa là chuyển tiền. */
      async function understand(): Promise<Result | undefined> {
        const turn = await demoApi.converse(text, turns, name, signal, account, consent)
        const { answer } = turn
        if (answer.kind === 'transfer') return undefined
        if (answer.kind === 'read_qr') return scanScreen(signal, answer)
        // Bộ luật không trò chuyện được, nên hướng dẫn câu có thể dùng trên màn có mã.
        if (answer.topic === 'unclear' && hasQr) return { turn: { text, answer: { ...answer, reply: 'Mình chưa rõ ý bạn. Muốn dùng mã QR trên màn hình, hãy nhắn "Chuyển tiền theo QR". Bạn cũng có thể hỏi về khoản nợ, số dư hoặc giao dịch gần đây.' } }, answer }
        return { answer, turn }
      }
      if (!known.command) {
        const result = await understand()
        if (result) return result
      }
      if (view === 'share' && share?.paid) return { answer: say('Phần này đã thanh toán nên không cần trả nữa. Mình chưa tạo giao dịch mới nào.') }
      if (isOwner) return { answer: say('Bạn là người nhận tiền của bill này nên không thể tự trả cho mình. Mình chưa tạo giao dịch nào. Hãy gửi link bill cho người cần trả.') }
      const { qr } = known
      let found = screenQrs
      try {
        if (qr?.demo) return { prepared: await demoApi.preparePayment(qr.demo, command, source, signal, account, consent) }
        if (qr) return { prepared: await demoApi.prepareExternal({ payload: qr.payload, request: command }, signal, account, consent) }
        // Câu từ chối phải dừng ở đây, trước khi quét và hỏi chọn mã.
        await demoApi.checkTransferRequest(command, signal, account, consent)
        setScanning(true)
        const scan = await readShot(shot, signal)
        found = scan.found
        return found.length ? { found, wait: { for: 'qr', text: command }, answer: say((found.length === 1 ? 'Mình thấy 1 mã QR trên màn hình. Bấm vào mã để kiểm tra trước khi chuyển.'
          : 'Mình thấy ' + found.length + ' mã QR trên màn hình. Bấm vào mã bạn muốn dùng.') + refuse(scan.refused)) }
          : { found, answer: say('Mình đã quét màn hình nhưng không thấy mã QR chuyển tiền. Hãy cuộn để thấy đủ mã rồi nhắn lại.' + refuse(scan.refused)) }
      } catch (reason) {
        if (reason instanceof ApiError && reason.code === 'AMOUNT_REQUIRED') {
          return { found, answer: say('QR này chưa có số tiền. Bạn muốn chuyển bao nhiêu?'), wait: { for: 'amount', text: command, qr } }
        }
        if (reason instanceof ApiError && explained.includes(reason.code)) return { found, answer: say(reason.message), stopped: true }
        if (!(reason instanceof ApiError) || reason.code !== 'INTENT_UNCLEAR') throw reason
        // AI hiểu là chuyển tiền nhưng bước kiểm tra không đồng ý, ví dụ câu từ chối: dừng lại, không đoán thêm.
        const result = known.command && !known.tapped ? await understand() : undefined
        return result ?? { found, answer: say('Mình chưa rõ bạn có muốn chuyển tiền không nên chưa tạo giao dịch nào. Nếu muốn chuyển, hãy nhắn "Chuyển tiền theo QR".') }
      }
    }, ({ prepared, answer, turn, wait, found, stopped }) => {
      if (found && found !== screenQrs) { setScreenQrs(found); setPickedQr(undefined) }
      const scanned: Notes = found ? { 1: { text: found.length ? 'Đọc ảnh màn hình ngay trong trình duyệt, thấy ' + found.length + ' mã: ' + found.map(item => item.label).join(', ') + '.'
        : 'Đọc ảnh màn hình, không thấy mã QR chuyển tiền.', ok: !!found.length } } : {}
      if (prepared) { setTransfer(prepared); qrStep(4, 'Kiểm tra thông tin rồi bấm Xác nhận chuyển.', { ...scanned, ...fromTrace(prepared.trace ?? [], qrStages, '', 4).notes }) }
      else if (answer) {
        addTurns(items => [...items, turn ?? { text, answer }]); setSent(''); setWaiting(wait)
        if (stopped) qrStep(3, 'MoCare dừng ở bước Code kiểm tra. Chưa tạo giao dịch nào.', { ...scanned, 3: { text: answer.reply, ok: false } }, false, true)
        else if (wait?.for === 'qr') qrStep(1, 'Chọn mã QR muốn dùng.', scanned)
        else if (wait) qrStep(3, 'Nhập số tiền cần chuyển.', { 3: { text: 'QR không có số tiền, chờ bạn nhập.', ok: true } })
        else qrStep(found ? 1 : 0, found ? 'Cuộn để thấy mã rồi nhắn lại.' : 'Bấm mic hoặc nhập yêu cầu chuyển tiền.', scanned)
      }
    },
    // Gửi lỗi thì giữ lệnh đang chờ. Bấm chọn mã thì chỉ cần bấm lại, không điền nhãn của mã vào ô chat.
    () => { setSent(''); setWaiting(before); if (!known.tapped) setMessage(text); qrStep(known.tapped ? 3 : 2, known.tapped ? 'Bấm lại mã QR.' : 'Kiểm tra yêu cầu rồi gửi lại.', {}, true) })
  }
  function cancelTransfer() {
    if (request.busy) return
    setTurns(items => [...items, { text: sent, answer: { kind: 'other', provider: 'rules', reply: 'Đã hủy thẻ này. Chưa có tiền nào được chuyển.' } }])
    setSent(''); setTransfer(undefined); request.setError('')
    qrStep(0, 'Bấm mic hoặc nhập yêu cầu chuyển tiền.')
  }
  function confirm() {
    if (!transfer || request.busy || paid) return
    qrStep(5, 'Đang xử lý giao dịch mô phỏng…')
    void request.run(signal => demoApi.confirmPayment(transfer, signal, account), receipt => {
      // Biên lai nằm trong đoạn chat, nên tải lại trang vẫn xem được.
      setTurns(items => [...items, { text: sent, answer: { kind: 'transfer', provider: transfer.provider ?? 'rules', reply: 'Giao dịch mô phỏng đã hoàn tất.' },
        receipt: { ...receipt, shareOf: transfer.shareOf, helping: transfer.helping } }])
      setSent(''); setTransfer(undefined)
      // Trả xong thì bỏ mã đã quét, để lệnh sau không dùng lại mã này.
      setPaid(true); setScreenQrs([]); setPickedQr(undefined)
      if (view === 'share') setBill(previous => ({ ...previous, people: previous.people.map(person => person.id === personId ? { ...person, paid: true } : person) }))
      qrStep(6, 'Đã chuyển tiền mô phỏng. Xem kết quả trong chat.', fromTrace(receipt.trace ?? [], qrStages, '', 6).notes)
    }, () => qrStep(5, 'Thử xác nhận lại.', {}, true))
  }
  const tool = view in walletTools ? view as WalletTool : undefined
  // Người kia có thể vừa được đổi tên trong database.
  const current = (value: Contact) => ({ id: value.id, name: conversations.find(item => item.id === value.id)?.name ?? value.name })
  const unreadNotices = notices.filter(notice => !notice.read && !notice.paid).length
  const unread = conversations.reduce((sum, item) => sum + item.unread, 0)
  // Phần tiền mở từ link vẫn nằm trong trang web.
  const webShare = view === 'share' && shareBack.view === 'browser'
  const titles: Partial<Record<View, string>> = { ...walletTools, browser: 'Trình duyệt', compose: 'Tin nhắn mới', chat: contact && current(contact).name, utilities: 'Tiền điện nước', share: webShare ? 'Trình duyệt' : 'Phần của ' + (share?.name ?? 'bạn'), debts: 'Hóa đơn', receivables: 'Hóa đơn' }
  const isOwner = view === 'share' && bill.myRole === 'owner'
  const hasQr = view === 'utilities' || (view === 'share' && !share?.paid)
  function openBillTab(tab: WalletTab) {
    if (tab === 'debts') { setContext(undefined); showDebts() }
    else navigate('receivables')
  }
  // Tên trong bill chỉ là chữ. Ai ghi nợ phần chưa có người nhận thì tên đổi thành tên của họ, mỗi người một phần trong bill.
  const myShare = bill.people.find(person => person.linked && sameName(person.name, name))
  const namedShare = bill.people.find(person => !person.linked && sameName(person.name, name))
  const canSave = !!share && (share.linked ? share === myShare : !myShare && (!namedShare || sameName(share.name, name)))
  const shareNote = !share ? '' : share.linked ? canSave ? '' : 'Phần này đã thuộc về ' + share.name + '. Bạn có thể trả giúp.'
    : myShare ? 'Bạn đã nhận phần ' + myShare.name + ' trong bill này. Với phần của ' + share.name + ', bạn có thể trả giúp.'
    : sameName(share.name, name) ? 'Khi bạn ghi nợ hoặc trả tiền, phần này sẽ gắn với tài khoản của bạn.'
    : namedShare ? 'Bill có phần ghi tên ' + namedShare.name + (namedShare.paid ? ' và đã được trả.' : '. Nếu đó là phần của bạn, hãy quay lại và chọn phần đó.') + ' Với phần của ' + share.name + ', bạn có thể trả giúp.'
    : 'Nếu đây là phần của bạn, hãy bấm Ghi nợ. Tên trong bill sẽ đổi từ ' + share.name + ' thành ' + name + '. Trả mà chưa ghi nợ thì được tính là trả giúp ' + share.name + '.'
  const shareDetail = share && <>
    <div className="card soft"><h4>{bill.title}</h4><p className="amount">{money(payment.amount)}</p><p>{bill.note ? bill.note + ' · ' : ''}{bill.owner} nhận tiền</p>{bill.myRole && <p><span className="role">{roleText[bill.myRole]}</span></p>}</div>
    {share.paid ? <p className="success">✓ Đã thanh toán</p> : <><div className="qr-card large"><Qr payment={payment}/><b>{money(payment.amount)}</b></div>
    {!isOwner && shareNote && <small>{shareNote}</small>}
    {isOwner ? <small>Bạn là người nhận tiền của bill này nên không tự trả được. Hãy gửi link hoặc mã QR này cho {share.name}.</small>
      : <>{canSave && <button className="primary" disabled={request.busy} onClick={save}>{request.busy ? 'Đang lưu…' : 'Ghi nợ'}</button>}<button onClick={openAgent}>Trả qua MoCare</button></>}</>}
    <button onClick={() => showDebts()}>Mở Cần trả</button>
  </>
  return <Phone account={account} name={name} active={active} view={view} goHome={() => navigate('launcher')}>
    <div ref={phoneContent} className={'screen-content' + (view === 'launcher' ? ' launcher' : view === 'chat' ? ' in-chat' : '')}>
      <NoticeBanner notice={notices.find(notice => !notice.read && !notice.paid)} open={openNotice} close={closeNotice}/>
      {titles[view] && <AppHeader title={titles[view]!}
        back={() => view === 'share' ? goTo(shareBack) : view === 'browser' ? goTo(browserBack) : navigate(view === 'compose' || view === 'chat' ? 'inbox' : view === 'debts' || view === 'receivables' || tool ? 'wallet' : 'launcher')}/>}
      {/* Đang xem link mở từ màn này thì chỉ ẩn đi, để quay lại vẫn còn nguyên. */}
      {(view === 'manage' || (browserBack.view === 'manage' && (view === 'browser' || webShare))) && <Activity mode={view === 'manage' ? 'visible' : 'hidden'}>
        <BillManager key={managerKey} account={account} name={name} others={others} bill={managedBill} prepared={preparedBill} empty={emptyDraft} voice={voiceStart} back={() => goTo(manageBack)} openLink={link => openLink(link)} openMessages={openMessages} update={update}/></Activity>}
      {view === 'launcher' && <Launcher profile={profile} unread={unread} unreadNotices={unreadNotices} wallet={() => navigate('wallet')} inbox={() => { setInboxBack({ view: 'launcher' }); navigate('inbox') }} notices={() => navigate('notices')} utilities={() => navigate('utilities')} browser={() => { setBrowserBack({ view: 'launcher' }); navigate('browser') }} agent={() => openContext({})}/>}
      {view === 'wallet' && <Wallet account={account} profile={profile} scan={importQr} back={() => navigate('launcher')} ask={question => openContext({ question })} openBillTab={openBillTab} openTool={navigate} create={() => manage()}/>}
      {tool && <WalletToolScreen key={tool} tool={tool} account={account} profile={profile}/>}
      {view === 'inbox' && <Inbox back={leaveInbox} sharing={sharing?.title} agent={() => openContext({})}
        conversations={conversations} openChat={openChat} compose={() => navigate('compose')}/>}
      {view === 'notices' && <Notices back={() => navigate('launcher')} notices={notices} open={openNotice}/>}
      {(view === 'browser' || webShare) && <BrowserFrame address={address} open={link => openLink(link, browserBack)}>
        {view === 'browser' ? <BillPage key={address} account={account} name={name} id={address ? billIdIn(address) : undefined}
          loaded={() => undefined} failed={() => undefined}
          manage={item => browserBack.view === 'manage' ? goTo(browserBack) : manage(item, false, undefined, { view: 'browser' })}
          choose={(item, person) => {
            navigate('share'); setBill(item); setPersonId(person.id); setShareBack({ view: 'browser' })
          }}/> : <><WebHeader/><h4>Phần của {share?.name ?? 'bạn'}</h4>{shareDetail}</>}
      </BrowserFrame>}
      {view === 'compose' && <div className="stack"><SharingNote title={sharing?.title}/><ContactPicker account={account} choose={openChat}/></div>}
      {chats.map(item => <Activity key={item.id} mode={view === 'chat' && contact?.id === item.id ? 'visible' : 'hidden'}>
        <Chat account={account} contact={current(item)} prefill={prefill?.id === item.id ? prefill.link : undefined} prefilled={() => setPrefill(undefined)} openBill={id => openLink(billLink(id))}
          pay={payFromMessage} covered={importing || drawer || !!context} openAgent={openChatAgent}/></Activity>)}
      {view === 'receivables' && <div className="stack">
        <div className="segments"><button className="primary" aria-current="page">Cần thu</button><button onClick={() => openBillTab('debts')}>Cần trả</button></div>
        <button className="primary" onClick={() => manage()}>Tạo bill</button>
        {incomingError && <p className="error" role="alert">{incomingError}</p>}
        {!incoming ? !incomingError && <p role="status">Đang tải hóa đơn…</p> : incoming.length ? incoming.map(item => <button key={item.id} className="debt-card" onClick={() => manage(item)}>
          <b>{item.title}</b><strong>{money(item.people.reduce((total, person) => total + remaining(person), 0))}</strong><small>Còn phải thu · {item.people.filter(person => person.paid).length}/{item.people.length} người đã trả</small>
        </button>) : <div className="card"><b>Chưa có bill cần thu</b><p>Tạo bill để chia tiền với bạn bè.</p></div>}
      </div>}
      {view === 'utilities' && <div className="stack"><div className="card soft"><h4>Điện nước An Bình</h4><small>HÓA ĐƠN THÁNG 11</small><p className="amount">{money(payment.amount)}</p><p>{paid ? '✓ Đã thanh toán' : '○ Chưa thanh toán'}</p><p>Hạn 10/12</p></div><div className="qr-card large"><Qr payment={payment}/><b>{money(payment.amount)}</b></div><div className="card">Tiền điện 306.000 ₫<br/>Tiền nước 122.000 ₫</div></div>}
      {view === 'share' && !webShare && share && <div className="stack">{shareDetail}</div>}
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
      {/* Trả xong không còn mã QR thì vẫn giữ bong bóng để hỏi tiếp. */}
      {(view === 'utilities' || view === 'share') && !drawer && !context && !importing && <button className="agent-float" aria-label="Mở MoCare" onClick={openAgent}><Icon name="mocare-white"/></button>}
      <div className={view === 'chat' ? 'sheet-layer' : 'sheet-plain'}>
      {importing && <QrImport key={messageQr} account={account} initial={messageQr} close={() => setImporting(false)}/>}
      {context && !importing && <ContextAgent key={context.serial ?? 0} account={account} name={name} bills={bills} turns={turns} setTurns={addTurns} chatError={chatError} question={context.question} initialRequest={context.initialRequest} hints={hints} asked={() => setAsked(true)} close={() => setContext(undefined)} openBillTab={openBillTab} importQr={importQr}/>}
      {drawer && !context && <AgentSheet close={() => { mic.cancel(); setDrawer(false) }} busy={request.busy}
        clear={turns.length > 0 && !transfer ? () => { setTurns(() => []); setSent(''); resetTransfer(); setScreenQrs([]) } : undefined}>
        {!sent && !turns.length && <p className="bubble">{view === 'chat' ? 'Chào bạn, mình có thể giúp gì? Nhắn "Quét mã QR trên màn hình" để mình quét mã đang hiện.'
          : hasQr ? 'Mình có thể đọc QR trên màn hình này và trò chuyện với bạn.' : 'Chào bạn, mình có thể giúp gì?'}</p>}
        <AgentTurns turns={turns} pending={sent} change={setTurns} bills={bills} openBillTab={openBillTab}/>
        {screenQrs.length > 0 && !transfer && <div className="stack screen-qrs" role="group" aria-label="Mã QR vừa quét">
          <small>Mã QR vừa quét</small>
          {screenQrs.map(item => <button type="button" key={item.payload} aria-pressed={pickedQr?.payload === item.payload} disabled={request.busy} onClick={() => pickQr(item)}>
            <QrThumb payload={item.payload}/><span>{item.label}</span></button>)}</div>}
        {transfer && <div className="card soft receipt"><h4>Xác nhận chuyển khoản</h4>
          <p>Người nhận <b>{transfer.to}</b></p><ShareLine transfer={transfer}/>{transfer.bankName && <><p>Ngân hàng <b>{transfer.bankName}</b></p><p>Số tài khoản <b>{transfer.accountNumber}</b></p></>}<p>Số tiền <b>{money(transfer.amount)}</b></p><p>Nội dung <b>{transfer.memo}</b></p>
          <RecipientNote transfer={transfer}/><ProviderNote transfer={transfer}/>
          <button className="primary" disabled={request.busy} onClick={confirm}>{request.busy ? 'Đang chuyển…' : 'Xác nhận chuyển'}</button>
          <button type="button" disabled={request.busy} onClick={cancelTransfer}>Hủy</button>
        </div>}
        <MicNote mic={mic}/>
        {chatError && <p className="error" role="alert">{chatError}</p>}
        {request.error && <p className="error" role="alert">{request.error}</p>}
        {request.busy && !transfer && <small role="status">{scanning ? 'Đang quét màn hình…' : 'Đang xử lý…'}</small>}
        {hints && <div className="agent-suggestions">
          {view === 'chat' ? <button className="sample" disabled={request.busy} onClick={() => submit('Quét mã QR trên màn hình', { scan: true })}>Quét mã QR trên màn hình</button>
            : hasQr && !isOwner && <button className="sample" disabled={request.busy} onClick={() => submit('Chuyển ' + money(payment.amount) + ' cho ' + payment.to + ' theo QR.')}>Thử QR trên màn hình này</button>}
          <button className="sample" disabled={request.busy} onClick={importQr}>Đưa ảnh QR vào</button>
          <button className="sample" disabled={request.busy} onClick={() => setContext({ initialRequest: 'Lấy link bill vừa tạo' })}>Lấy link bill vừa tạo</button>
        </div>}
        <form className="compose" onSubmit={send}><input aria-label="Nhắn MoCare" placeholder="Nhắn MoCare…" maxLength={1000} value={message} onChange={event => setMessage(event.target.value)} />
          <MicButton mic={mic} disabled={request.busy}/>
          <button className="icon-button" aria-label="Gửi tin nhắn" disabled={request.busy || !message.trim() || mic.state === 'working'}><Icon name="send" /></button></form>
      </AgentSheet>}
      </div>
    </div>
  </Phone>
}
