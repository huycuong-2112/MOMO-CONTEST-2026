import { api, notifyDataChange, resetSession } from './api'

export type Role = 'owner' | 'payer'
export type Source = 'messages' | 'utilities'
export type PaymentSource = Source | 'bill' | 'upload'
export type Sort = 'recent' | 'oldest' | 'amount' | 'reminders'
// status và paidAmount chỉ có khi phần tiền được trả thiếu hoặc trả dư.
export type Person = { id: string; name: string; amount: number; paid: boolean; reminders: number; status?: 'partial' | 'overpaid'; paidAmount?: number }
export type Bill = { id: string; title: string; owner: string; note: string; total: number; people: Person[]; occurredAt?: string; createdBy?: Role }
export type Debt = { id: string; billId: string; personId: string; title: string; recipient: string; amount: number; savedAt: number; reminders: number }
export type Payment = { to: string; amount: number; memo: string; ref: string }
// Thông tin ngân hàng chỉ có khi chuyển theo QR ngoài.
export type PreparedPayment = Payment & { paymentId: string; bankName?: string; accountNumber?: string; recipientVerified?: false; recipientMatched?: true }
export type QrInfo = { kind: 'transfer' | 'unsupported'; label: string; message?: string; bankName?: string; accountNumber?: string; accountType?: 'account' | 'card'; amount?: number; memo?: string; recipient?: string; matchedName?: string; isSelf?: true; nameDiffers?: true }
export type Receipt = PreparedPayment & { transactionId: string; simulated: true }
export type WalletSummary = { balance: number; incoming: number; outgoing: number }
export type Payer = { id: string; name: string; inBills: boolean; unread: number }
export type PhoneUser = Payer & { role: Role }
export type Profile = UserProfile & { role: Role; balance: number }
export type Notice = { id: number; kind: 'bill' | 'reminder'; billId: string; personId: string; title: string; sender: string; amount: number; paid: boolean; read: boolean; createdAt: number }
export type UserProfile = { name: string; phone: string; email: string; bankName: string; bankAccount: string; note: string; extra: { label: string; value: string }[] }
export type UserQrData = { payload: string; bankName: string; accountNumber: string; amount: number | null; memo: string; isSample: boolean }
export type User = UserProfile & {
  id: string; role: Role; balance: number; initialBalance: number; billCount: number; transactionCount: number
  receivable: number; payable: number; canRename: boolean; canDelete: boolean
}
export type UserDetail = User & { transactions: { id: string; direction: 'in' | 'out'; amount: number; content: string; createdAt: number }[] }
export type AgentAnswer = { reply: string; link?: string }

export const money = (amount: number) => new Intl.NumberFormat('vi-VN').format(amount) + ' ₫'
export const payments: Record<Source, Payment> = {
  messages: { to: 'Linh', amount: 85000, memo: 'Tiền cà phê', ref: 'demo-linh' },
  utilities: { to: 'Điện nước An Bình', amount: 428000, memo: 'Hóa đơn tháng 11', ref: 'demo-an-binh' },
}
const person = (id: string, name: string, amount: number, paid = false): Person => ({ id, name, amount, paid, reminders: 0 })
export const coffee: Bill = { id: 'ca-phe', title: 'Cà phê', owner: 'Linh', note: 'Chia đều cho ba người', total: 255000,
  people: [{ ...person('lan', 'Lan', 85000), reminders: 3 }, person('linh', 'Linh', 85000, true), person('minh', 'Minh', 85000)] }
export const ownerName = 'Mai'
export const samplePayer = 'Lan'
export const sameName = (left: string, right: string) =>
  left.normalize('NFC').trim().toLocaleLowerCase('vi') === right.normalize('NFC').trim().toLocaleLowerCase('vi')
export function newDraft(creator = ownerName, others: string[] = []): Bill {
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
/** Chủ bill là người dùng máy. Tên đầu tiên chỉ được làm chủ bill khi chưa phải một người dùng khác (`others`). */
export function withPeople(draft: Bill, names: string[], creator: string, others: string[]): Bill {
  const available = (name: string) => !others.some(other => sameName(other, name))
  const owner = names.find(name => sameName(name, draft.owner) && available(name)) ?? names.find(name => sameName(name, creator)) ??
    (names.length > 1 && available(names[0]) ? names[0] : creator)
  return withOwner({ ...draft, people: names.map((name, index) => person(sameName(name, 'Lan') ? 'lan' : 'person-' + index, name, 0)) }, owner, creator)
}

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
  /** Mọi người dùng trong database. Tài khoản Owner dùng mã 'owner' để chọn token. */
  async phones(signal: AbortSignal): Promise<PhoneUser[]> {
    const users = await api<PhoneUser[]>('owner', 'GET', '/demo/accounts', { signal })
    return users.map(user => user.role === 'owner' ? { ...user, id: 'owner' } : user)
  },
  profile(signal: AbortSignal, account: string) {
    return api<Profile>(account, 'GET', '/me/profile', { signal })
  },
  users(signal: AbortSignal) {
    return api<User[]>('owner', 'GET', '/users', { signal })
  },
  user(id: string, signal: AbortSignal) {
    return api<UserDetail>('owner', 'GET', '/users/' + part(id), { signal })
  },
  createUser(body: UserProfile & { balance: number }, signal: AbortSignal) {
    return change(api<User>('owner', 'POST', '/users', { body, signal }))
  },
  updateUser(id: string, body: UserProfile & { balance?: number; expectedBalance?: number }, signal: AbortSignal) {
    return change(api<User>('owner', 'PUT', '/users/' + part(id), { body, signal }))
  },
  deleteUser(id: string, signal: AbortSignal) {
    return change(api<void>('owner', 'DELETE', '/users/' + part(id), { signal }))
  },
  async banks(signal: AbortSignal) {
    return (await api<{ banks: string[] }>('owner', 'GET', '/users/banks', { signal })).banks
  },
  userQr(id: string, body: { amount?: number; memo: string }, signal: AbortSignal) {
    return api<UserQrData>('owner', 'POST', '/users/' + part(id) + '/qr', { body, signal })
  },
  fillUsers(signal: AbortSignal) {
    return change(api<{ created: number; updated: number }>('owner', 'POST', '/users/samples', { signal }))
  },
  notices(signal: AbortSignal, account: string) {
    return api<Notice[]>(account, 'GET', '/me/notifications', { signal })
  },
  readNotice(id: number, account: string) {
    return change(api<void>(account, 'POST', '/me/notifications/' + id + '/read'))
  },
  receivedBills(signal: AbortSignal, account: string) {
    return api<Bill[]>(account, 'GET', '/me/bills', { signal })
  },
  walletSummary(signal: AbortSignal, account: string) {
    return api<WalletSummary>(account, 'GET', '/me/wallet', { signal })
  },
  async ask(text: string, signal: AbortSignal, account: string): Promise<AgentAnswer> {
    const answer = await api<AgentAnswer>(account, 'POST', '/agent/messages', { body: { text }, signal })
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
  async draftFromText(text: string, previous: Bill, signal: AbortSignal, account: string): Promise<Bill> {
    const { title, owner, total, people, note } = await api<Pick<Bill, 'title' | 'owner' | 'total' | 'people'> & { note?: string }>(
      account, 'POST', '/agent/split', { body: { text, owner: previous.owner }, signal })
    const known = [previous, newDraft()].find(item => item.note && item.title === title && item.total === total)
    return { ...previous, title, owner, total, people, note: note ?? known?.note ?? '' }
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
  preparePayment(qr: Payment, request: string, source: PaymentSource, signal: AbortSignal, account: string) {
    return api<PreparedPayment>(account, 'POST', '/payments/prepare', { body: { qr, request, source }, signal })
  },
  inspectQr(payload: string, signal: AbortSignal, account: string) {
    return api<QrInfo>(account, 'POST', '/payments/qr/inspect', { body: { payload }, signal })
  },
  prepareExternal(body: { payload: string; recipient: string; amount?: number; memo?: string }, signal: AbortSignal, account: string) {
    return api<PreparedPayment>(account, 'POST', '/payments/external/prepare', { body, signal })
  },
  confirmPayment(payment: PreparedPayment, signal: AbortSignal, account: string) {
    return change(api<Receipt>(account, 'POST', '/payments/' + part(payment.paymentId) + '/confirm', { signal }))
  },
}
