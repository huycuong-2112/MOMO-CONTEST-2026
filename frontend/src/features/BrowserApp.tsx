import { useEffect, useState, type ReactNode } from 'react'
import { Icon } from '../components/ui'
import { demoApi, money, remaining, roleText, sameName, type Bill, type Person } from '../lib/demo'
import { billIdIn } from '../lib/links'
import { useLiveData } from './useLiveData'

/** Khung trình duyệt nhỏ trong máy: thanh địa chỉ và trang web. Không tải trang nào từ mạng. */
export function BrowserFrame({ address, open, children }: { address: string; open: (address: string) => void; children: ReactNode }) {
  const [typed, setTyped] = useState(address)
  const [error, setError] = useState('')
  useEffect(() => { setTyped(address) }, [address])
  function go(value: string) {
    const text = value.trim()
    setTyped(text)
    if (!text) return setError('Dán link bill vào ô địa chỉ.')
    if (!billIdIn(text)) return setError('Trình duyệt demo chỉ mở link bill của MoCare. Link khác không được mở.')
    setError(''); open(text)
  }
  async function paste() {
    let text: string
    try { text = await navigator.clipboard.readText() }
    catch { return setError('Trình duyệt của máy tính không cho đọc link đã sao chép. Hãy bấm vào ô địa chỉ rồi nhấn Ctrl+V (⌘V trên Mac).') }
    go(text)
  }
  return <div className="browser-app">
    <form className="browser-bar" onSubmit={event => { event.preventDefault(); go(typed) }}>
      <input aria-label="Địa chỉ trang web" placeholder="Dán link bill vào đây" inputMode="url" autoComplete="off" spellCheck={false}
        value={typed} onChange={event => setTyped(event.target.value)} onFocus={event => event.target.select()}/>
      <button className="primary">Mở</button>
    </form>
    <button type="button" className="browser-paste" onClick={() => void paste()}>Dán link và mở</button>
    {error && <p className="error" role="alert">{error}</p>}
    <section className="web-page" aria-label="Trang web">{children}</section>
  </div>
}

export function WebHeader() {
  return <header><img className="icon" src="/brand/mocare-symbol-small.svg" alt=""/><b>MoCare</b><small>Hóa đơn</small></header>
}

type Props = {
  account: string; name: string; id?: string
  loaded: (bill: Bill) => void; failed: () => void
  choose: (bill: Bill, person: Person) => void; manage: (bill: Bill) => void
}

/** Trang hóa đơn trên web. Người xem tự chọn tên, app không đoán trước họ là ai. */
export function BillPage({ account, name, id, loaded, failed, choose, manage }: Props) {
  const [bill, setBill] = useState<Bill>()
  const [error, setError] = useState('')
  useLiveData(id ? account + ':' + id : '', signal => demoApi.bill(id!, signal, account),
    item => { setBill(item); setError('') }, message => { setBill(undefined); setError(message) })
  const page = bill?.id === id ? bill : undefined
  useEffect(() => { if (page) loaded(page) }, [page?.id])
  useEffect(() => { if (error) failed() }, [error])
  if (!id) return <div className="web-start"><Icon name="browser"/><b>Trang mới</b><p>Sao chép link bill ở máy khác, rồi dán vào đây để xem phần của bạn.</p></div>
  if (error) return <div className="web-start"><b>Không mở được trang</b><p role="alert">{error}</p></div>
  if (!page) return <p role="status">Đang mở trang…</p>
  const mine = (person: Person) => page.myRole === 'payer' && !!person.linked && sameName(person.name, name)
  return <>
    <WebHeader/>
    <h4>{page.title}</h4><strong className="amount">{money(page.total)}</strong>
    <p>{page.owner} nhận tiền · {page.people.length} người chia</p>
    {page.myRole && <p><span className="role">{roleText[page.myRole]}</span></p>}
    {page.myRole === 'owner' && <button type="button" className="primary" onClick={() => manage(page)}>Quản lý bill</button>}
    <h4>Chọn phần của bạn</h4>
    {!page.myRole && <small>Nếu bill ghi tên khác, hãy chọn phần của bạn rồi bấm Ghi nợ. Tên sẽ đổi thành {name}.</small>}
    <ul>{page.people.map(person => <li key={person.id}>
      <button type="button" className={'entry' + (mine(person) ? ' my-share' : '')} onClick={() => choose(page, person)}>
        <b>{person.name}</b><span>{money(person.amount)}</span>
        <small>{person.paid ? '✓ Đã trả' : person.paidAmount ? '○ Còn ' + money(remaining(person)) : '○ Chưa trả'}{mine(person) && ' · Phần của bạn'}</small>
      </button></li>)}</ul>
  </>
}
