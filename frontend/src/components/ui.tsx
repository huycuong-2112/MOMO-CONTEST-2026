import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Payment } from '../lib/demo'
import { dragQr, qrImage } from '../lib/qr'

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
    ? <img src={url} alt={'Mã QR của ' + payment.to} data-payment-qr onDragStart={dragQr} /> : <span>Đang tạo QR…</span>}</div>
}
export function Phone({ account, name, active, view, children, goHome }: { account: string; name: string; active: boolean; view: string; children: ReactNode; goHome?: () => void }) {
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = 0 }, [view])
  return <section id={'phone-' + account} aria-label={'Máy ' + name} className="device">
    <h2 className="device-label"><span>{name[0]}</span>{name}</h2>
    <div className={'phone' + (active ? ' active-phone' : '') + (view === 'launcher' ? ' launcher-phone' : '')}>
      <div className="status" aria-hidden="true"><b>9:41</b><i /><span>▮▮▮ <span className="battery" /></span></div>
      <div className="phone-screen" ref={scroll}>{children}</div>
      {goHome ? <button className="homebar" onClick={goHome} aria-label="Về màn hình chính"><i /></button> : <div className="homebar" aria-hidden="true"><i /></div>}
    </div>
  </section>
}
export function AppHeader({ title, subtitle, back, action }: { title: string; subtitle?: string; back?: () => void; action?: ReactNode }) {
  return <header className="app-header">{back && <button className="icon-button" aria-label="Quay lại" onClick={back}><Icon name="back" /></button>}
    <div><h3>{title}</h3>{subtitle && <small>{subtitle}</small>}</div>{action && <div className="header-action">{action}</div>}</header>
}
