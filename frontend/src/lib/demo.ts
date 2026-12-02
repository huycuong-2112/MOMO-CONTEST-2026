import { aiHeaders } from './consent'
import { api, ApiError, control, notifyDataChange, resetSession } from './api'

/** Vai chỉ có trong từng bill: người tạo là Owner, người có phần cần trả là Payer. */
export type BillRole = 'owner' | 'payer'
/** Màn có mã QR mẫu. */
export type Source = 'utilities'
export type PaymentSource = Source | 'messages' | 'bill' | 'upload'
export type Sort = 'recent' | 'oldest' | 'amount' | 'reminders'
// status và paidAmount chỉ có khi phần tiền được trả thiếu hoặc trả dư.
// linked: người này đã ghi nợ hoặc trả tiền nên đã gắn với tài khoản. Không có nghĩa là bill mới chỉ ghi tên.
export type Person = { id: string; name: string; amount: number; paid: boolean; reminders: number; status?: 'partial' | 'overpaid'; paidAmount?: number; linked?: true }
export type Bill = { id: string; title: string; owner: string; note: string; total: number; people: Person[]; occurredAt?: string; myRole?: BillRole }
export type Debt = { id: string; billId: string; personId: string; title: string; recipient: string; amount: number; savedAt: number; reminders: number }
export type Payment = { to: string; amount: number; memo: string; ref: string }
// Thông tin ngân hàng chỉ có khi chuyển theo QR ngoài hoặc nhập tay. shareOf và helping chỉ có khi trả bill.
export type PreparedPayment = Payment & { paymentId: string; shareOf?: string; helping?: true; provider?: string; bankName?: string; accountNumber?: string; recipientVerified?: false; recipientMatched?: true; trace?: TraceStep[] }
export type QrInfo = { kind: 'transfer' | 'unsupported'; label: string; message?: string; bankName?: string; accountNumber?: string; accountType?: 'account' | 'card'; amount?: number; memo?: string; recipient?: string; matchedName?: string; isSelf?: true; nameDiffers?: true }
export type Receipt = PreparedPayment & { transactionId: string; simulated: true }
export type WalletSummary = { balance: number; incoming: number; outgoing: number }
export type PhoneUser = { id: string; name: string; inBills: boolean; unread: number }
export type Contact = { id: string; name: string }
export type Conversation = Contact & { text: string; mine: boolean; unread: number; createdAt: number }
export type ChatMessage = { id: number; mine: boolean; text: string; qr?: string; qrLabel?: string; read: boolean; createdAt: number }
export type Transaction = { id: string; direction: 'in' | 'out'; amount: number; title: string; counterparty?: string; bank?: string; createdAt: number }
export type Profile = UserProfile & { balance: number }
export type Notice = { id: number; kind: 'bill' | 'reminder'; billId: string; personId: string; title: string; sender: string; amount: number; paid: boolean; read: boolean; createdAt: number }
export type UserProfile = { name: string; phone: string; email: string; bankName: string; bankAccount: string; note: string; extra: { label: string; value: string }[] }
export type UserQrData = { payload: string; bankName: string; accountNumber: string; amount: number | null; memo: string; isSample: boolean }
export type User = UserProfile & {
  id: string; balance: number; initialBalance: number; billCount: number; transactionCount: number
  receivable: number; payable: number; canRename: boolean; canDelete: boolean
}
export type UserDetail = User & { transactions: { id: string; direction: 'in' | 'out'; amount: number; content: string; createdAt: number }[] }
/** Các loại câu hỏi được trả lời bằng dữ liệu của người dùng máy. */
const dataKinds = ['receivables', 'debts', 'stats', 'balance', 'history', 'cashflow', 'bills', 'joined', 'messages', 'notices', 'profile'] as const
/** `topic` là chủ đề của câu trả lời viết sẵn trong app. Lượt `other` cũ không có `topic`, vì do AI viết hoặc do giao diện tạo. */
/** Một bước Agent đã chạy, để bảng hướng dẫn cho thấy luồng kỹ thuật. `ok: false` là dừng ở bước này. */
export type TraceStep = { stage: 'auth' | 'understand' | 'tool' | 'data' | 'check' | 'extract' | 'split' | 'pay'; text: string; ok: boolean }
export type AgentAnswer = { kind: typeof dataKinds[number] | 'create_bill' | 'bill_link' | 'read_qr' | 'transfer' | 'other'; topic?: string; reply: string; link?: string; provider: string
  /** AI viết câu này từ dữ liệu của app. `data` là số liệu do app viết, để đối chiếu. */
  aiWritten?: true; data?: string; trace?: TraceStep[] }
/** Bản nháp bill trong chat. `key` giữ nguyên để một bản nháp chỉ tạo được một bill. */
export type BillDraft = { bill: Bill; key: string; status: 'draft' | 'cancelled' | 'created'; link?: string }
/** `unfinished` là yêu cầu tạo bill còn thiếu thông tin, chờ câu sau bổ sung. */
export type AgentTurn = { text: string; answer: AgentAnswer; draft?: BillDraft; unfinished?: string; receipt?: Receipt }

export const money = (amount: number) => new Intl.NumberFormat('vi-VN').format(amount) + ' ₫'
export const payments: Record<Source, Payment> = {
  utilities: { to: 'Điện nước An Bình', amount: 428000, memo: 'Hóa đơn tháng 11', ref: 'demo-an-binh' },
}
const person = (id: string, name: string, amount: number, paid = false): Person => ({ id, name, amount, paid, reminders: 0 })
/** Bill mẫu duy nhất, Lan là người trả. */
export const sampleBill: Bill = { id: 'taxi', title: 'Taxi', owner: 'Minh', note: 'Tiền xe về nhà', total: 60000, people: [person('lan', 'Lan', 60000)] }
export const sampleName = 'Lan' // người có phần trong bill mẫu
export const sameName = (left: string, right: string) =>
  left.normalize('NFC').trim().toLocaleLowerCase('vi') === right.normalize('NFC').trim().toLocaleLowerCase('vi')
export function newDraft(creator = 'Mai', others: string[] = []): Bill {
  // Ưu tiên người đã có trong database, thiếu thì dùng tên mẫu.
  const names = [creator]
  for (const name of [...others, 'Mai', 'Lan', 'Minh']) if (names.length < 3 && !names.some(item => sameName(item, name))) names.push(name)
  return { id: '', title: 'Ăn tối', owner: creator, note: 'Món chính 300.000 ₫ · Nước 60.000 ₫', total: 360000,
    people: names.map((name, index) => person({ Mai: 'mai', Lan: 'lan', Minh: 'minh' }[name] ?? 'person-' + index, name, 120000, index === 0)) }
}
/** Đổi chủ bill. Phần mang tên chủ bill hoặc tên tài khoản là của người tạo bill nên đã trả, còn lại là người trả. */
export function withOwner(draft: Bill, owner: string, creator: string): Bill {
  return { ...draft, owner, people: draft.people.map(item => ({ ...item, paid: sameName(item.name, owner) || sameName(item.name, creator) })) }
}
/** "tôi" hoặc tên người dùng máy viết khác hoa thường đều đổi thành đúng tên tài khoản. */
export const ownName = (name: string, creator: string) => [creator, 'tôi', 'mình', 'tớ'].some(word => sameName(word, name)) ? creator : name
/** Chủ bill là người dùng máy. Danh sách thiếu chủ bill thì tự thêm vào đầu, trừ khi họ không chia (`alone`). */
export function withPeople(draft: Bill, names: string[], creator: string, others: string[], alone = false): Bill {
  const available = (name: string) => !others.some(other => sameName(other, name))
  const listed = names.find(name => sameName(name, draft.owner) && available(name)) ?? names.find(name => sameName(name, creator))
  const owner = listed ?? (draft.owner && available(draft.owner) ? draft.owner : creator)
  const members = listed || alone ? names : [owner, ...names]
  return withOwner({ ...draft, people: members.map((name, index) => person(sameName(name, 'Lan') ? 'lan' : 'person-' + index, name, 0)) }, owner, creator)
}

/** Chủ bill có phần chia không. Bill thu tiền một người thì không có. */
export const ownerShares = (draft: Bill, creator: string) =>
  draft.people.some(item => sameName(item.name, draft.owner) || sameName(item.name, creator))

export const roleText: Record<BillRole, string> = { owner: 'Bạn là Owner của bill này', payer: 'Bạn là Payer của bill này' }
/** Số tiền còn phải trả của một phần. */
export const remaining = (share: Person) => share.paid ? 0 : share.amount - (share.paidAmount ?? 0)
export function paymentFor(bill: Bill, share: Person): Payment {
  return { to: bill.owner, amount: share.paid ? share.amount : remaining(share), memo: bill.title, ref: bill.id + ':' + share.id }
}
/** Mã dùng lại khi gửi lại cùng một bản nháp, để backend không tạo hai bill. */
export function newRequestKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
}
const part = encodeURIComponent
const absolute = (link: string) => new URL(link, location.origin).href
/** Báo cho màn hình của cả hai máy tải lại sau khi backend đã lưu thay đổi. */
async function change<T>(request: Promise<T>) {
  const result = await request
  notifyDataChange()
  return result
}

export const demoApi = {
  reset: resetSession,
  /** Mọi người dùng trong database. Ai cũng bật máy được như nhau. */
  phones(signal: AbortSignal) {
    return api<PhoneUser[]>(control, 'GET', '/demo/accounts', { signal })
  },
  profile(signal: AbortSignal, account: string) {
    return api<Profile>(account, 'GET', '/me/profile', { signal })
  },
  users(signal: AbortSignal) {
    return api<User[]>(control, 'GET', '/users', { signal })
  },
  user(id: string, signal: AbortSignal) {
    return api<UserDetail>(control, 'GET', '/users/' + part(id), { signal })
  },
  createUser(body: UserProfile & { balance: number }, signal: AbortSignal) {
    return change(api<User>(control, 'POST', '/users', { body, signal }))
  },
  updateUser(id: string, body: UserProfile & { balance?: number; expectedBalance?: number }, signal: AbortSignal) {
    return change(api<User>(control, 'PUT', '/users/' + part(id), { body, signal }))
  },
  deleteUser(id: string, signal: AbortSignal) {
    return change(api<void>(control, 'DELETE', '/users/' + part(id), { signal }))
  },
  async banks(signal: AbortSignal) {
    return (await api<{ banks: string[] }>(control, 'GET', '/users/banks', { signal })).banks
  },
  userQr(id: string, body: { amount?: number; memo: string }, signal: AbortSignal) {
    return api<UserQrData>(control, 'POST', '/users/' + part(id) + '/qr', { body, signal })
  },
  /** Đọc QR để điền form người dùng, không dùng máy của ai. */
  inspectUserQr(payload: string, signal: AbortSignal) {
    return api<QrInfo>(control, 'POST', '/users/qr/inspect', { body: { payload }, signal })
  },
  fillUsers(signal: AbortSignal) {
    return change(api<{ created: number; updated: number }>(control, 'POST', '/users/samples', { signal }))
  },
  notices(signal: AbortSignal, account: string) {
    return api<Notice[]>(account, 'GET', '/me/notifications', { signal })
  },
  readNotice(id: number, account: string) {
    return change(api<void>(account, 'POST', '/me/notifications/' + id + '/read'))
  },
  contacts(signal: AbortSignal, account: string) {
    return api<Contact[]>(account, 'GET', '/me/contacts', { signal })
  },
  conversations(signal: AbortSignal, account: string) {
    return api<Conversation[]>(account, 'GET', '/me/conversations', { signal })
  },
  messages(id: string, signal: AbortSignal, account: string) {
    return api<ChatMessage[]>(account, 'GET', '/me/conversations/' + part(id) + '/messages', { signal })
  },
  sendMessage(id: string, body: { text: string; qr?: string }, key: string, signal: AbortSignal, account: string) {
    return change(api<ChatMessage>(account, 'POST', '/me/conversations/' + part(id) + '/messages', {
      body, headers: { 'Idempotency-Key': key }, signal,
    }))
  },
  readMessages(id: string, lastId: number, account: string) {
    return change(api<void>(account, 'POST', '/me/conversations/' + part(id) + '/read', { body: { lastId } }))
  },
  receivedBills(signal: AbortSignal, account: string) {
    return api<Bill[]>(account, 'GET', '/me/bills', { signal })
  },
  walletSummary(signal: AbortSignal, account: string) {
    return api<WalletSummary>(account, 'GET', '/me/wallet', { signal })
  },
  async loadChat(signal: AbortSignal, account: string): Promise<unknown[]> {
    return (await api<{ turns: unknown[] }>(account, 'GET', '/agent/chat', { signal })).turns
  },
  saveChat(turns: AgentTurn[], account: string) {
    return api<void>(account, 'PUT', '/agent/chat', { body: { turns } })
  },
  async ask(text: string, turns: AgentTurn[], signal: AbortSignal, account: string, consent?: Record<string, string>): Promise<AgentAnswer> {
    const headers = consent ?? await aiHeaders()
    // Chỉ gửi lại các lượt do chính AI này xử lý, không gửi câu từng dùng bộ luật.
    // Câu trả lời có thể chứa dữ liệu ví, nên chỉ gửi lại khi người dùng đã đồng ý gửi dữ liệu, để hiểu "người đó nợ từ bao giờ?".
    // Chưa đồng ý thì thay bằng một câu cố định.
    const sendData = 'X-AI-Data-Consent' in headers
    const shortened = (text: string) => text.length > 1000 ? text.slice(0, 999) + '…' : text
    const asked = (turn: AgentTurn) => dataKinds.some(kind => kind === turn.answer.kind)
    const history = turns.filter(turn => (turn.answer.kind === 'other' || asked(turn) || turn.unfinished) && turn.answer.provider === headers['X-AI-Consent']).slice(-4)
      .flatMap(turn => [{ role: 'user', text: turn.text },
        { role: 'assistant', text: turn.unfinished ? 'Bạn bổ sung thông tin còn thiếu để tạo bill nhé.'
          : sendData && turn.answer.reply.trim() ? shortened(turn.answer.reply)
          : asked(turn) ? 'App đã trả lời bằng dữ liệu trong ví.' : 'App đã trả lời bằng câu có sẵn.' }])
    const answer = await api<AgentAnswer>(account, 'POST', '/agent/messages', { body: { text, history }, headers, signal })
    return { ...answer, link: answer.link && absolute(answer.link) }
  },
  bill(id: string, signal: AbortSignal, account: string) {
    return api<Bill>(account, 'GET', '/bills/' + part(id), { signal })
  },
  saveDebt(billId: string, personId: string, signal: AbortSignal, account: string) {
    return change(api<Debt>(account, 'PUT', '/me/debts/' + part(billId) + '/' + part(personId), { signal }))
  },
  debts(sort: Sort, signal: AbortSignal, account: string) {
    return api<Debt[]>(account, 'GET', '/me/debts?sort=' + sort, { signal })
  },
  async splitEvenly(draft: Bill, signal: AbortSignal, account: string) {
    const body = { total: draft.total, people: draft.people.map(item => item.name) }
    return (await api<{ amounts: number[] }>(account, 'POST', '/bills/split', { body, signal })).amounts
  },
  splitFromText(text: string, owner: string, signal: AbortSignal, account: string, headers: Record<string, string>) {
    return api<Pick<Bill, 'title' | 'owner' | 'total' | 'people'> & { note?: string; provider: string; trace?: TraceStep[] }>(
      account, 'POST', '/agent/split', { body: { text, owner }, headers, signal })
  },
  /** Hỏi Agent. Nếu là yêu cầu tạo bill thì lập luôn bản nháp, hoặc hỏi thông tin còn thiếu. Chưa lưu gì. */
  async converse(text: string, turns: AgentTurn[], owner: string, signal: AbortSignal, account: string, consent?: Record<string, string>): Promise<AgentTurn> {
    const headers = consent ?? await aiHeaders()
    const answer = await demoApi.ask(text, turns, signal, account, headers)
    if (answer.kind !== 'create_bill') return { text, answer }
    // Câu nói rõ "tạo bill" là yêu cầu mới. Câu khác thì bổ sung cho yêu cầu đang dở ở ngay lượt trước.
    const unfinished = turns.at(-1)?.unfinished
    const command = unfinished && !/(tạo|lập)\s.*(bill|hóa đơn)/i.test(text.normalize('NFC')) ? unfinished + '. ' + text : text
    try {
      const { provider, note = '', trace, ...split } = await demoApi.splitFromText(command, owner, signal, account, headers)
      return { text, answer: { ...answer, provider, trace, reply: 'Mình đã lập bản nháp. Bạn kiểm tra rồi xác nhận thì bill mới được tạo.' },
        draft: { bill: { ...split, note, id: '' }, key: newRequestKey(), status: 'draft' } }
    } catch (reason) {
      if (!(reason instanceof ApiError) || reason.code !== 'INTENT_UNCLEAR') throw reason
      const reply = reason.message.replace('Bạn có thể dùng câu mẫu bên dưới.', 'Ví dụ: "Ăn tối 360.000 đồng, chia đều Mai, Lan và Minh".')
      return { text, answer: { ...answer, reply }, unfinished: command }
    }
  },
  async draftFromText(text: string, previous: Bill, signal: AbortSignal, account: string): Promise<{ bill: Bill; trace: TraceStep[] }> {
    const { title, owner, total, people, note, trace = [] } = await demoApi.splitFromText(text, previous.owner, signal, account, await aiHeaders())
    const known = [previous, newDraft()].find(item => item.note && item.title === title && item.total === total)
    return { bill: { ...previous, title, owner, total, people, note: note ?? known?.note ?? '' }, trace }
  },
  async createBill(draft: Bill, key: string, signal: AbortSignal, account: string) {
    const { title, owner, note, total, occurredAt } = draft
    const people = draft.people.map(({ id, name, amount, paid }) => ({ id, name, amount, paid }))
    const result = await change(api<{ bill: Bill }>(account, 'POST', '/bills', {
      body: { title, owner, note, total, occurredAt, people }, headers: { 'Idempotency-Key': key }, signal,
    }))
    return result.bill
  },
  async link(id: string, signal: AbortSignal, account: string) {
    return absolute((await api<{ link: string }>(account, 'GET', '/bills/' + part(id) + '/link', { signal })).link)
  },
  remind(id: string, personId: string, signal: AbortSignal, account: string) {
    return change(api<Bill>(account, 'POST', '/bills/' + part(id) + '/shares/' + part(personId) + '/reminders', { signal }))
  },
  async preparePayment(qr: Payment, request: string, source: PaymentSource, signal: AbortSignal, account: string, consent?: Record<string, string>) {
    // Nguồn "upload" dùng câu cố định của app, không có câu của người dùng để AI hiểu.
    const headers = source === 'upload' ? {} : consent ?? await aiHeaders()
    return api<PreparedPayment>(account, 'POST', '/payments/prepare', { body: { qr, request, source }, headers, signal })
  },
  inspectQr(payload: string, signal: AbortSignal, account: string) {
    return api<QrInfo>(account, 'POST', '/payments/qr/inspect', { body: { payload }, signal })
  },
  /** `request` là câu nói với Agent. Khi đó backend lấy số tiền còn thiếu từ câu này. */
  prepareExternal(body: { payload: string; amount?: number; memo?: string; request?: string }, signal: AbortSignal, account: string, headers?: Record<string, string>) {
    return api<PreparedPayment>(account, 'POST', '/payments/external/prepare', { body, headers, signal })
  },
  /** Báo INTENT_UNCLEAR nếu câu không phải lệnh chuyển tiền. */
  checkTransferRequest(request: string, signal: AbortSignal, account: string, headers: Record<string, string>) {
    return api<void>(account, 'POST', '/payments/request/check', { body: { request }, headers, signal })
  },
  prepareManual(body: { bankName: string; accountNumber: string; amount: number; memo: string }, signal: AbortSignal, account: string) {
    return api<PreparedPayment>(account, 'POST', '/payments/manual/prepare', { body, signal })
  },
  receiveQr(body: { amount?: number; memo: string }, signal: AbortSignal, account: string) {
    return api<UserQrData>(account, 'POST', '/me/qr', { body, signal })
  },
  topUp(amount: number, key: string, signal: AbortSignal, account: string) {
    return change(api<{ amount: number; balance: number }>(account, 'POST', '/me/top-ups', {
      body: { amount }, headers: { 'Idempotency-Key': key }, signal,
    }))
  },
  transactions(signal: AbortSignal, account: string) {
    return api<Transaction[]>(account, 'GET', '/me/transactions', { signal })
  },
  confirmPayment(payment: PreparedPayment, signal: AbortSignal, account: string) {
    return change(api<Receipt>(account, 'POST', '/payments/' + part(payment.paymentId) + '/confirm', { signal }))
  },
}
