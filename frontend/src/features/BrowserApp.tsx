import { useState } from 'react'
import { Icon } from '../components/ui'
import { demoApi, money, remaining, roleText, sameName, type Bill, type Person } from '../lib/demo'
import { billIdIn } from '../lib/links'
import { useLiveData } from './useLiveData'

type Props = {
  account: string; name: string; address: string; setAddress: (address: string) => void
  openShare: (bill: Bill, person: Person) => void; manage: (bill: Bill) => void
}

/** Trình duyệt nhỏ trong máy demo. Chỉ mở link bill của app, không tải trang nào từ mạng. */
export function BrowserApp({ account, name, address, setAddress, openShare, manage }: Props) {
  const [typed, setTyped] = useState(address)
  const [error, setError] = useState('')
  const [bill, setBill] = useState<Bill>()
  const [loadError, setLoadError] = useState('')
  const id = address && billIdIn(address)
  useLiveData(id ? account + ':' + id : '', signal => demoApi.bill(id!, signal, account),
    item => { setBill(item); setLoadError('') }, message => { setBill(undefined); setLoadError(message) })
  const page = bill?.id === id ? bill : undefined
  const share = page?.myRole === 'payer' ? page.people.find(person => sameName(person.name, name)) : undefined
  function go(value: string) {
    const text = value.trim()
    setTyped(text)
    if (!text) return setError('Dán link bill vào ô địa chỉ.')
    if (!billIdIn(text)) return setError('Trình duyệt demo chỉ mở link bill của Pay Agent. Link khác không được mở.')
    setError(''); setBill(undefined); setLoadError(''); setAddress(text)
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
    <section className="web-page" aria-label="Trang web">
      {!id ? <div className="web-start"><Icon name="browser"/><b>Trang mới</b><p>Sao chép link bill ở máy khác, rồi dán vào đây để xem phần của bạn.</p></div>
        : loadError ? <div className="web-start"><b>Không mở được trang</b><p role="alert">{loadError}</p></div>
          : !page ? <p role="status">Đang mở trang…</p> : <>
            <header><Icon name="brand"/><b>Pay Agent</b><small>Hóa đơn nhóm</small></header>
            <h4>{page.title}</h4><strong className="amount">{money(page.total)}</strong>
            <p>{page.owner} nhận tiền · {page.people.length} người chia</p>
            {page.myRole ? <p><span className="role">{roleText[page.myRole]}</span></p> : <p>Bạn không có phần trong bill này.</p>}
            <ul>{page.people.map(person => <li key={person.id} className={person === share ? 'my-share' : ''}>
              <span>{person.name}{person === share && ' (bạn)'}<small>{person.paid ? '✓ Đã trả' : person.paidAmount ? 'Còn ' + money(remaining(person)) : 'Chưa trả'}</small></span>
              <b>{money(person.amount)}</b></li>)}</ul>
            {share && !share.paid && <button type="button" className="primary" onClick={() => openShare(page, share)}>Xem và trả phần của tôi</button>}
            {share?.paid && <p className="success">✓ Bạn đã trả phần này</p>}
            {page.myRole === 'owner' && <button type="button" className="primary" onClick={() => manage(page)}>Quản lý bill</button>}
          </>}
    </section>
  </div>
}
