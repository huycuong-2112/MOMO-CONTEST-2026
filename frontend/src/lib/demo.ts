export type Role = 'owner' | 'payer'
export type Source = 'messages' | 'utilities'
export type Sort = 'recent' | 'oldest' | 'amount' | 'reminders'
export type Person = { id: string; name: string; amount: number; paid: boolean; reminders: number }
export type Bill = { id: string; title: string; owner: string; note: string; total: number; people: Person[]; occurredAt?: string; createdBy?: Role }
export type Debt = { id: string; billId: string; personId: string; title: string; recipient: string; amount: number; savedAt: number; reminders: number; role?: Role }
export type Payment = { to: string; amount: number; memo: string; ref: string }

export const money = (amount: number) => new Intl.NumberFormat('vi-VN').format(amount) + ' ₫'
export const payments: Record<Source, Payment> = {
  messages: { to: 'Linh', amount: 85000, memo: 'Tiền cà phê', ref: 'demo-linh' },
  utilities: { to: 'Điện nước An Bình', amount: 428000, memo: 'Hóa đơn tháng 11', ref: 'demo-an-binh' },
}
const person = (id: string, name: string, amount: number, paid = false): Person => ({ id, name, amount, paid, reminders: 0 })
export const coffee: Bill = { id: 'ca-phe', title: 'Cà phê', owner: 'Linh', note: 'Chia đều cho ba người', total: 255000,
  people: [{ ...person('lan', 'Lan', 85000), reminders: 3 }, person('linh', 'Linh', 85000, true), person('minh', 'Minh', 85000)] }
export const newDraft = (): Bill => ({ id: '', title: 'Ăn tối', owner: 'Mai', note: 'Món chính 300.000 ₫ · Nước 60.000 ₫', total: 360000,
  people: [person('mai', 'Mai', 120000, true), person('lan', 'Lan', 120000), person('minh', 'Minh', 120000)] })
const day = 86400000
const key = 'pay-agent-demo-v1'
function initial() {
  const now = Date.now()
  const bills: Bill[] = [
    coffee,
    { id: 'phim', title: 'Vé xem phim', owner: 'Linh', note: 'Vé xem phim cuối tuần', total: 120000, people: [person('lan', 'Lan', 120000)] },
    { id: 'taxi', title: 'Taxi', owner: 'Minh', note: 'Tiền xe về nhà', total: 60000, people: [person('lan', 'Lan', 60000)] },
  ]
  const debts: Debt[] = [
    { id: 'phim:lan', billId: 'phim', personId: 'lan', title: 'Vé xem phim', recipient: 'Linh', amount: 120000, savedAt: now - 5 * day, reminders: 1 },
    { id: 'taxi:lan', billId: 'taxi', personId: 'lan', title: 'Taxi', recipient: 'Minh', amount: 60000, savedAt: now - 11 * day, reminders: 0 },
  ]
  return { version: 2, bills, debts: [...debts, ...debts.map(debt => ({ ...debt, role: 'owner' as const }))] }
}
function read(): ReturnType<typeof initial> {
  const saved = localStorage.getItem(key)
  if (!saved) return initial()
  const data = JSON.parse(saved) as ReturnType<typeof initial>
  if (data.version === 2) return data
  const seeded = initial()
  const sampleIds = new Set(seeded.bills.map(bill => bill.id))
  return {
    version: 2,
    bills: data.bills.map(bill => sampleIds.has(bill.id) ? bill : { ...bill, createdBy: bill.createdBy ?? 'owner' }),
    debts: [...data.debts, ...seeded.debts.filter(debt => debt.role === 'owner')],
  }
}
function write(data: ReturnType<typeof initial>) { localStorage.setItem(key, JSON.stringify(data)) }
function pause(signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal?.throwIfAborted()
    const cancel = () => { window.clearTimeout(timer); reject(signal?.reason) }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', cancel)
      resolve()
    }, 420)
    signal?.addEventListener('abort', cancel, { once: true })
  })
}
export function sharePath(id: string) { return '/?bill=' + encodeURIComponent(id) }
export function paymentFor(bill: Bill, share: Person): Payment {
  return { to: bill.owner, amount: share.amount, memo: bill.title, ref: bill.id + ':' + share.id }
}
function receivedBills(role: Role) {
  return read().bills.filter(bill => bill.createdBy === role)
}
export const demoApi = {
  receivedBills,
  recentBill(role: Role) { return receivedBills(role).at(-1) },
  walletSummary(role: Role) {
    const incoming = receivedBills(role).reduce((sum, bill) => sum + bill.people.reduce((total, person) => total + (person.paid ? 0 : person.amount), 0), 0)
    const outgoing = read().debts.filter(debt => (debt.role ?? 'payer') === role).reduce((sum, debt) => sum + debt.amount, 0)
    return { balance: 1250000, incoming, outgoing }
  },
  walletAnswer(role: Role, question: string) {
    const { incoming, outgoing } = this.walletSummary(role)
    if (/ai.+nợ tôi/i.test(question)) return incoming ? 'Bạn còn cần thu ' + money(incoming) + ' từ các phần chưa thanh toán.' : 'Hiện chưa có khoản nào cần thu.'
    if (/tôi.+nợ ai/i.test(question)) {
      const people = [...new Set(read().debts.filter(debt => (debt.role ?? 'payer') === role).map(debt => debt.recipient))]
      return people.length ? 'Bạn cần trả ' + people.join(', ') + ', tổng ' + money(outgoing) + '.' : 'Hiện chưa có khoản nào cần trả.'
    }
    if (/thống kê/i.test(question)) return 'Cần thu ' + money(incoming) + ' · Cần trả ' + money(outgoing) + '.'
    return 'Bạn có thể hỏi ai còn nợ mình, mình đang nợ ai hoặc xem thống kê.'
  },
  reset() { localStorage.removeItem(key) },
  async bill(id: string, signal?: AbortSignal) {
    await pause(signal)
    const bill = read().bills.find(item => item.id === id)
    if (!bill) throw new Error('Không tìm thấy hóa đơn này trong dữ liệu demo.')
    return bill
  },
  async saveDebt(billId: string, personId: string, signal?: AbortSignal, role: Role = 'payer') {
    await pause(signal)
    const data = read()
    const bill = data.bills.find(item => item.id === billId)
    const share = bill?.people.find(item => item.id === personId)
    if (!bill || !share || share.paid) throw new Error('Phần này hiện không thể ghi nợ.')
    const id = billId + ':' + personId
    const existing = data.debts.find(item => item.id === id && (item.role ?? 'payer') === role)
    if (existing) return existing
    const debt: Debt = { id, billId, personId, title: bill.title, recipient: bill.owner, amount: share.amount, savedAt: Date.now(), reminders: share.reminders, role }
    data.debts.unshift(debt)
    write(data)
    return debt
  },
  async debts(sort: Sort, signal?: AbortSignal, role: Role = 'payer') {
    await pause(signal)
    const { debts } = read()
    return debts.filter(debt => (debt.role ?? 'payer') === role).sort((a, b) => {
      if (sort === 'oldest') return a.savedAt - b.savedAt
      if (sort === 'amount' && a.amount !== b.amount) return b.amount - a.amount
      if (sort === 'reminders' && a.reminders !== b.reminders) return b.reminders - a.reminders
      return b.savedAt - a.savedAt
    })
  },
  async createBill(draft: Bill, signal?: AbortSignal) {
    await pause(signal)
    if (!draft.title.trim() || !Number.isSafeInteger(draft.total) || draft.total < 1 || draft.people.length < 2 ||
      draft.people.some(item => !item.name.trim() || !Number.isSafeInteger(item.amount) || item.amount < 1) ||
      draft.people.reduce((sum, item) => sum + item.amount, 0) !== draft.total) {
      throw new Error('Kiểm tra tên, người chia và tổng các phần tiền trước khi tạo bill.')
    }
    const data = read()
    const bill = { ...draft, id: draft.id || crypto.randomUUID() }
    const existing = data.bills.find(item => item.id === bill.id)
    if (existing) return existing
    data.bills.push(bill)
    write(data)
    return bill
  },
  async link(id: string, signal?: AbortSignal) {
    await this.bill(id, signal)
    return new URL(sharePath(id), location.origin).href
  },
  async remind(id: string, personId: string, signal?: AbortSignal) {
    await pause(signal)
    const data = read()
    const bill = data.bills.find(item => item.id === id)
    const share = bill?.people.find(item => item.id === personId)
    if (!bill || !share || share.paid) throw new Error('Phần này hiện không cần nhắc trả.')
    share.reminders++
    const debt = data.debts.find(item => item.billId === id && item.personId === personId)
    if (debt) debt.reminders = share.reminders
    write(data)
    return bill
  },
  async preparePayment(payment: Payment, request: string, signal?: AbortSignal) {
    await pause(signal)
    const normalized = request.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd')
    if (!/\b(chuyen|tra|thanh toan|gui|quet)\b/.test(normalized) || /\b(khong|dung|chua)\s+(?:muon\s+)?(chuyen|tra|thanh toan|gui)\b/.test(normalized)) {
      throw new Error('Nhập yêu cầu chuyển tiền từ QR để tiếp tục.')
    }
    const amount = normalized.match(/\b(\d{1,3}(?:[., ]\d{3})+|\d+)\s*(nghin|ngan|k|dong|vnd|₫)/)
    if (amount) {
      const value = Number(amount[1].replace(/[., ]/g, '')) * (['nghin', 'ngan', 'k'].includes(amount[2]) ? 1000 : 1)
      if (value !== payment.amount) throw new Error('QR ghi ' + money(payment.amount) + '. Kiểm tra số tiền rồi gửi lại.')
    }
    return payment
  },
  async confirmPayment(payment: Payment, signal?: AbortSignal) {
    await pause(signal)
    const [billId, personId] = payment.ref.split(':')
    if (personId) {
      const data = read()
      const share = data.bills.find(bill => bill.id === billId)?.people.find(person => person.id === personId)
      if (share) {
        share.paid = true
        data.debts = data.debts.filter(debt => debt.id !== payment.ref)
        write(data)
      }
    }
    return { ...payment, simulated: true }
  },
}
