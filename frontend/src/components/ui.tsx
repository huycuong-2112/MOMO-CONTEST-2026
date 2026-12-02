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
const VIETNAM = 'Asia/Ho_Chi_Minh'  // trùng múi giờ backend dùng để hiểu "hôm nay", "tháng này"
const WEEKDAYS: Record<string, string> = { Mon: 'Thứ hai', Tue: 'Thứ ba', Wed: 'Thứ tư', Thu: 'Thứ năm', Fri: 'Thứ sáu', Sat: 'Thứ bảy', Sun: 'Chủ nhật' }

/** Giờ và ngày hiện tại theo giờ Việt Nam, ví dụ "9:41" và "Thứ tư, 2 tháng 12". */
export function clockText(now: Date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: VIETNAM, weekday: 'short', day: 'numeric',
    month: 'numeric', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(part => [part.type, part.value]))
  return { time: Number(parts.hour) + ':' + parts.minute, date: WEEKDAYS[parts.weekday] + ', ' + parts.day + ' tháng ' + parts.month }
}

/** Cập nhật đúng lúc sang phút mới, kể cả khi tab bị ẩn lâu rồi mở lại. */
export function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer = 0
    const tick = () => {
      setNow(new Date())
      timer = window.setTimeout(tick, 60_000 - Date.now() % 60_000 + 50)
    }
    tick()
    const wake = () => { if (!document.hidden) { window.clearTimeout(timer); tick() } }
    document.addEventListener('visibilitychange', wake)
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', wake) }
  }, [])
  return clockText(now)
}

export function Phone({ account, name, active, view, children, goHome }: { account: string; name: string; active: boolean; view: string; children: ReactNode; goHome?: () => void }) {
  const scroll = useRef<HTMLDivElement>(null)
  const clock = useClock()
  useEffect(() => { if (scroll.current) scroll.current.scrollTop = 0 }, [view])
  return <section id={'phone-' + account} aria-label={'Máy ' + name} className="device">
    <h2 className="device-label"><span>{name[0]}</span>{name}</h2>
    <div className={'phone' + (active ? ' active-phone' : '') + (view === 'launcher' ? ' launcher-phone' : '')}>
      <div className="status" aria-hidden="true"><b>{clock.time}</b><i /><span>▮▮▮ <span className="battery" /></span></div>
      <div className="phone-screen" ref={scroll}>{children}</div>
      {goHome ? <button className="homebar" onClick={goHome} aria-label="Về màn hình chính"><i /></button> : <div className="homebar" aria-hidden="true"><i /></div>}
    </div>
  </section>
}
export function AppHeader({ title, subtitle, back, action }: { title: string; subtitle?: string; back?: () => void; action?: ReactNode }) {
  return <header className="app-header">{back && <button className="icon-button" aria-label="Quay lại" onClick={back}><Icon name="back" /></button>}
    <div><h3>{title}</h3>{subtitle && <small>{subtitle}</small>}</div>{action && <div className="header-action">{action}</div>}</header>
}
