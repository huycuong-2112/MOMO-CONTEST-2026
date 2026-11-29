import { useRef, useState } from 'react'
import { Icon } from '../components/ui'
import { DemoPhone, type PayerCommand } from '../features/Payer'
import { journeys, type Journey } from '../features/journeys'
import { demoApi, type Role, type Source } from '../lib/demo'

type Progress = { step: number; hint: string; error?: boolean }
export type UpdateGuide = (journey: Journey, step: number, hint: string, error?: boolean) => void
const initial = (): Record<Journey, Progress> => ({
  qr: { step: 0, hint: journeys.qr.start },
  group: { step: 0, hint: journeys.group.start },
  debt: { step: 0, hint: journeys.debt.start },
})
function sharedBill() { return new URLSearchParams(location.search).get('bill') || undefined }
export function App() {
  const [epoch, setEpoch] = useState(0)
  const [active, setActive] = useState<Role>('payer')
  const [flow, setFlow] = useState<Journey>(() => sharedBill() ? 'debt' : 'qr')
  const [source, setSource] = useState<Source>('messages')
  const [pulses, setPulses] = useState(initial)
  const [ownerCommand, setOwnerCommand] = useState<PayerCommand>()
  const guideBody = useRef<HTMLDivElement>(null)
  const [command, setCommand] = useState<PayerCommand | undefined>(() => {
    const billId = sharedBill()
    return billId ? { serial: 1, target: 'shared', billId } : undefined
  })
  const update: UpdateGuide = (journey, step, hint, error) => {
    setPulses(previous => ({ ...previous, [journey]: { step, hint, error } }))
  }
  function start(journey: Journey, target?: Source) {
    setFlow(journey)
    if (journey === 'group') { setActive('owner'); setOwnerCommand(previous => ({ serial: (previous?.serial ?? 0) + 1, target: 'group' })); return }
    setActive('payer')
    if (target) setSource(target)
    setCommand(previous => ({ serial: (previous?.serial ?? 0) + 1, target: target ?? 'debt' }))
  }
  function reset() {
    demoApi.reset()
    if (location.search) history.replaceState(null, '', location.pathname)
    setActive('payer'); setFlow('qr'); setSource('messages'); setPulses(initial()); setCommand(undefined); setOwnerCommand(undefined)
    if (guideBody.current) guideBody.current.scrollTop = 0
    setEpoch(value => value + 1)
  }
  const progress = pulses[flow]
  function timeline(className: string) {
    return <section className={'timeline ' + className} aria-label="Tiến trình kỹ thuật">
      <div className="split"><h2>Tiến trình kỹ thuật</h2><span className="scroll-cue">↓ Xem thêm</span></div>
      <small>Theo thao tác trong bản dùng thử</small>
      <ol>{journeys[flow].steps.map(([title, detail, from], index) => {
        const done = index < progress.step
        const current = index === progress.step && (progress.step !== 0 || progress.hint !== journeys[flow].start)
        const failed = current && progress.error
        return <li key={title} aria-current={current ? 'step' : undefined}><span className="marker" aria-hidden="true">{index + 1}</span>
          <div><div className="split step"><b>{title}</b><span className={done ? 'success' : failed ? 'error' : ''}>
            {done ? from === 'Dịch vụ' ? '✓ Mô phỏng' : '✓ Xong' : failed ? 'Lỗi' : current ? 'Đang làm' : 'Chờ'}</span></div>
          <p>{from} · {detail}</p></div></li>
      })}</ol>
    </section>
  }
  return <>
    <a className="skip" href="#demo">Đến khu vực dùng thử</a>
    <header className="site-header"><div className="wrap top"><a className="brand" href="/"><Icon name="brand"/>Pay Agent</a><a href="#guide">Cách dùng</a></div></header>
    <main className="wrap" id="demo">
      <div className="intro" data-enter><h1>Chuyển tiền từ QR ngay trên màn hình</h1>
        <p className="desktop-description">Đọc QR đang mở, kiểm tra giao dịch và chia bill trong cùng một trợ lý.</p><p className="mobile-description">Dữ liệu mô phỏng</p></div>
      <div className="mobile-tabs" aria-label="Chọn điện thoại">{(['owner', 'payer'] as const).map(role =>
        <button key={role} aria-pressed={active === role} aria-controls={'phone-' + role} className={active === role ? 'primary' : ''} onClick={() => setActive(role)}>{role === 'owner' ? 'Owner' : 'Payer'}</button>)}</div>
      <div className="workbench">
        <DemoPhone role="owner" key={'owner' + epoch} active={active === 'owner'} mobileHidden={active !== 'owner'} command={ownerCommand} update={update}/>
        <DemoPhone role="payer" key={'payer' + epoch} active={active === 'payer'} mobileHidden={active !== 'payer'} command={command} update={update}/>
        <aside className="guide" id="guide"><header className="split guide-header"><h2>Dùng thử Pay Agent</h2><button className="reset" onClick={reset}>Bắt đầu lại</button></header>
          <div className="guide-body" ref={guideBody} tabIndex={0} aria-label="Hướng dẫn và tiến trình">
            {(Object.keys(journeys) as Journey[]).map(key => {
              const item = journeys[key]
              const expanded = flow === key
              return <section className={'journey' + (expanded ? ' expanded' : '')} key={key}>
                <button className="journey-head" aria-expanded={expanded} onClick={() => setFlow(key)}>
                  <span><b>{item.title}</b><small>{item.description}</small></span><span className="journey-role">{item.role}{!expanded && ' ›'}</span>
                </button>
                {expanded && <div className="journey-detail">
                  {key === 'qr' ? <div className="qr-options">
                    <button className={source === 'messages' ? 'primary' : ''} onClick={() => start('qr', 'messages')}>Thử với Tin nhắn</button>
                    <button className={source === 'utilities' ? 'primary' : ''} onClick={() => start('qr', 'utilities')}>Thử với Tiền điện nước</button>
                  </div> : <button className="primary" onClick={() => start(key)}>{key === 'debt' ? 'Thử ghi nợ' : 'Thử tạo và chia bill'}</button>}
                  <div className="hint" aria-live="polite"><b>Hướng dẫn thao tác</b><p>{progress.hint}</p></div>
                </div>}
              </section>
            })}
            {timeline('desktop-timeline')}
          </div>
        </aside>
        {timeline('mobile-timeline')}
      </div>
    </main>
  </>
}
