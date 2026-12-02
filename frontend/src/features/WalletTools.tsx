import { useState } from 'react'
import { demoApi, money, newRequestKey, type PreparedPayment, type Profile, type Transaction } from '../lib/demo'
import { QrTransfer } from './QrImport'
import { TransferCard } from './TransferCard'
import { useDemoRequest } from './useDemoRequest'
import { useLiveData } from './useLiveData'
import { UserQr } from './UserQr'

export const walletTools = { transfer: 'Chuyển tiền', receive: 'Nhận tiền', add: 'Nạp tiền', history: 'Lịch sử' } as const
export type WalletTool = keyof typeof walletTools
type Props = { account: string; profile?: Profile }

export function WalletToolScreen({ tool, ...props }: Props & { tool: WalletTool }) {
  const Screen = { transfer: Transfer, receive: Receive, add: TopUp, history: History }[tool]
  return <div className="stack wallet-tool"><Screen {...props}/></div>
}

function Tabs<T extends string>({ value, options, change }: { value: T; options: Record<T, string>; change: (value: T) => void }) {
  return <div className="segments">{(Object.keys(options) as T[]).map(key =>
    <button key={key} type="button" aria-pressed={key === value} className={key === value ? 'primary' : ''} onClick={() => change(key)}>{options[key]}</button>)}</div>
}

function Transfer({ account, profile }: Props) {
  const [mode, setMode] = useState<'manual' | 'qr'>('manual')
  return <>
    <small>Số dư: {profile ? money(profile.balance) : '…'}</small>
    <Tabs value={mode} options={{ manual: 'Nhập tay', qr: 'Quét QR' }} change={setMode}/>
    {mode === 'qr' ? <QrTransfer account={account}/> : <ManualTransfer account={account}/>}
  </>
}

function ManualTransfer({ account }: { account: string }) {
  const empty = { bankName: '', accountNumber: '', amount: '', memo: '' }
  const [form, setForm] = useState(empty)
  const [banks, setBanks] = useState<string[]>([])
  const [bankError, setBankError] = useState('')
  const [transfer, setTransfer] = useState<PreparedPayment>()
  const request = useDemoRequest()
  useLiveData(banks.length ? '' : 'banks', signal => demoApi.banks(signal), items => { setBanks(items); setBankError('') }, setBankError)
  function prepare(event: React.FormEvent) {
    event.preventDefault()
    void request.run(signal => demoApi.prepareManual({ ...form, amount: Number(form.amount) }, signal, account), setTransfer)
  }
  if (transfer) return <TransferCard key={transfer.paymentId} account={account} transfer={transfer} again="Chuyển khoản khác"
    reset={() => { setForm(empty); setTransfer(undefined) }} edit={() => setTransfer(undefined)}/>
  const field = (key: keyof typeof empty) => ({
    value: form[key], onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: event.target.value }),
  })
  return <form className="stack" onSubmit={prepare}>
    <label>Ngân hàng<select required {...field('bankName')}><option value="">Chọn ngân hàng</option>
      {banks.map(bank => <option key={bank}>{bank}</option>)}</select></label>
    <label>Số tài khoản<input required maxLength={40} autoComplete="off" placeholder="Nhập số tài khoản" {...field('accountNumber')}/></label>
    <label>Số tiền (₫)<input type="number" inputMode="numeric" required min="1" max="1000000000000" step="1" placeholder="0" {...field('amount')}/></label>
    <label>Nội dung<input maxLength={200} placeholder="Chuyển tiền" {...field('memo')}/></label>
    <button className="primary" disabled={request.busy}>{request.busy ? 'Đang kiểm tra…' : 'Tiếp tục'}</button>
    <small>Bước sau hiện tên người nhận để bạn kiểm tra. Tiền chưa bị trừ.</small>
    {(request.error || bankError) && <p className="error" role="alert">{request.error || bankError}</p>}
  </form>
}

function Receive({ account, profile }: Props) {
  if (!profile) return <p role="status">Đang tải…</p>
  if (!profile.bankAccount) return <div className="card soft"><b>Chưa có tài khoản ngân hàng</b>
    <p>Bấm <b>Người dùng</b> ở đầu trang, chọn {profile.name} rồi thêm ngân hàng và số tài khoản để có QR nhận tiền.</p></div>
  // Đổi ngân hàng hoặc STK trong database thì tạo lại QR.
  return <UserQr key={profile.name + profile.bankName + profile.bankAccount} auto name={profile.name} bankAccount={profile.bankAccount}
    make={(body, signal) => demoApi.receiveQr(body, signal, account)}/>
}

const quickAmounts = [100000, 500000, 1000000]
function TopUp({ account, profile }: Props) {
  const [amount, setAmount] = useState('')
  // Gửi lại cùng một lần nạp thì dùng lại mã, để tiền chỉ được cộng một lần. Đổi số tiền là lần nạp khác.
  const [key, setKey] = useState(newRequestKey)
  const [done, setDone] = useState('')
  const request = useDemoRequest()
  function change(value: string) { setAmount(value); setKey(newRequestKey()); setDone(''); request.setError('') }
  function submit(event: React.FormEvent) {
    event.preventDefault()
    setDone('')
    void request.run(signal => demoApi.topUp(Number(amount), key, signal, account), result => {
      change(''); setDone('✓ Đã nạp ' + money(result.amount) + '. Số dư mới: ' + money(result.balance))
    })
  }
  return <form className="stack" onSubmit={submit}>
    <div className="wallet-balance"><small>Số dư hiện tại</small><strong>{profile ? money(profile.balance) : '…'}</strong></div>
    <label>Số tiền nạp (₫)<input type="number" inputMode="numeric" required min="1" max="1000000000000" step="1" placeholder="0"
      disabled={request.busy} value={amount} onChange={event => change(event.target.value)}/></label>
    <div className="segments">{quickAmounts.map(value => <button type="button" key={value} disabled={request.busy}
      onClick={() => change(String(value))}>{money(value)}</button>)}</div>
    <button className="primary" disabled={request.busy}>{request.busy ? 'Đang nạp…' : 'Nạp tiền'}</button>
    <small>Tiền mô phỏng, được cộng thẳng vào số dư trong database. Bắt đầu lại vẫn giữ số tiền đã nạp.</small>
    {done && <p className="success" role="status">{done}</p>}
    {request.error && <p className="error" role="alert">{request.error}</p>}
  </form>
}

// Lúc trang được mở. Tải lại trang thì mốc này đổi, nên mục "Từ lúc mở web" trống trở lại.
const openedAt = performance.timeOrigin
function History({ account }: Props) {
  const [range, setRange] = useState<'now' | 'all'>('now')
  const [items, setItems] = useState<Transaction[]>()
  const [error, setError] = useState('')
  useLiveData(account, signal => demoApi.transactions(signal, account), value => { setItems(value); setError('') }, setError)
  const shown = items?.filter(item => range === 'all' || item.createdAt >= openedAt)
  return <>
    <Tabs value={range} options={{ now: 'Từ lúc mở web', all: 'Tất cả' }} change={setRange}/>
    {error && <p className="error" role="alert">{error}</p>}
    {!shown ? !error && <p role="status">Đang tải…</p> : shown.length ? <ul className="users-history" aria-label="Lịch sử giao dịch">{shown.map(item => <li key={item.id}>
      <span><b>{item.title}</b>{item.counterparty && <small>{item.direction === 'in' ? 'Từ ' : 'Đến '}{item.counterparty}</small>}
        {item.bank && <small>{item.bank}</small>}<small>{new Date(item.createdAt).toLocaleString('vi-VN')}</small></span>
      <b className={item.direction === 'in' ? 'success' : ''}>{item.direction === 'in' ? '+' : '−'}{money(item.amount)}</b></li>)}</ul>
      : <div className="card soft"><b>Chưa có giao dịch</b><p>{range === 'now' ? 'Giao dịch mới sẽ hiện ở đây. Giao dịch cũ nằm trong Tất cả.' : 'Nạp, chuyển hoặc nhận tiền để có giao dịch.'}</p></div>}
    {range === 'all' && items?.length === 100 && <small>Chỉ hiện 100 giao dịch mới nhất.</small>}
  </>
}
