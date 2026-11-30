import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Payment, Role } from '../lib/demo'
import { qrImage } from '../lib/qr'

export function Icon({ name }: { name: string }) {
  return <img className="icon" src={'/icons/' + name + '.svg'} alt="" />
}
export function Qr({ payment }: { payment: Payment }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    qrImage(payment).then(value => { if (active) setUrl(value) }, () => { if (active) setError(true) })
    return () => { active = false }
  }, [payment.to, payment.amount, payment.memo, payment.ref])
  return <div className="qr-picture">{error ? <span>Không tạo được QR.</span> : url
    ? <img src={url} alt={'Mã QR của ' + payment.to} data-payment-qr /> : <span>Đang tạo QR…</span>}</div>
}
export function Phone({ role, account, name, active, hiddenOnMobile, view, children, goHome }: { role: Role; account: string; name: string; active: boolean; hiddenOnMobile: boolean; view: string; children: ReactNode; goHome?: () => void }) {
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = 0 }, [view])
  const label = role === 'owner' ? 'Owner' : name
  return <section id={'phone-' + account} aria-label={role === 'owner' ? 'Máy Owner' : 'Máy Payer ' + name} className={'device ' + role + (hiddenOnMobile ? ' mobile-hidden' : '')}>
    <h2 className="device-label"><span>{label[0]}</span>{label}</h2>
    <div className={'phone' + (active ? ' active-phone' : '') + (view === 'launcher' ? ' launcher-phone' : '')}>
      <div className="status" aria-hidden="true"><b>9:41</b><i /><span>▮▮▮ <span className="battery" /></span></div>
      <div className="phone-screen" ref={scroll}>{children}</div>
      {goHome ? <button className="homebar" onClick={goHome} aria-label="Về màn hình chính"><i /></button> : <div className="homebar" aria-hidden="true"><i /></div>}
    </div>
  </section>
}
export function AppHeader({ title, subtitle, back }: { title: string; subtitle?: string; back?: () => void }) {
  return <header className="app-header">{back && <button className="icon-button" aria-label="Quay lại" onClick={back}><Icon name="back" /></button>}
    <div><h3>{title}</h3>{subtitle && <small>{subtitle}</small>}</div></header>
}
