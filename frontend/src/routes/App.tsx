import { Activity, useEffect, useRef, useState } from 'react'
import { Icon } from '../components/ui'
import { DemoPhone, type PayerCommand } from '../features/Payer'
import { journeys, type Journey } from '../features/journeys'
import { useDemoRequest } from '../features/useDemoRequest'
import { useLiveData } from '../features/useLiveData'
import { demoApi, ownerName, sameName, samplePayer, type Payer, type Source } from '../lib/demo'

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
  // 'owner' hoặc mã người trả. Trên điện thoại chỉ hiện máy đang được chọn.
  const [active, setActive] = useState('owner')
  const [payers, setPayers] = useState<Payer[]>([])
  const [opened, setOpened] = useState<Payer[]>([])
  const [selected, setSelected] = useState('')
  const [commands, setCommands] = useState<Record<string, PayerCommand>>({})
  const serial = useRef(0)
  const request = useDemoRequest()
  const [flow, setFlow] = useState<Journey>(() => sharedBill() ? 'debt' : 'group')
  const [source, setSource] = useState<Source>('messages')
  const [pulses, setPulses] = useState(initial)
  const [ownerCommand, setOwnerCommand] = useState<PayerCommand>()
  const guideBody = useRef<HTMLDivElement>(null)
  const update: UpdateGuide = (journey, step, hint, error) => {
    setPulses(previous => ({ ...previous, [journey]: { step, hint, error } }))
  }
  useLiveData('payers' + epoch, signal => demoApi.payers(signal), setPayers)
  function openPayer(payer: Payer, command?: Omit<PayerCommand, 'serial'>) {
    setOpened(items => items.some(item => item.id === payer.id) ? items : [...items, payer])
    setSelected(payer.id); setActive(payer.id)
    if (command) {
      const next = { ...command, serial: ++serial.current }
      setCommands(items => ({ ...items, [payer.id]: next }))
    }
  }
  function choosePayer(payer: Payer) {
    const billId = sharedBill()
    // Trang được mở từ link bill thì máy mới mở cũng vào thẳng bill đó.
    openPayer(payer, billId && !opened.some(item => item.id === payer.id) ? { target: 'shared', billId } : undefined)
  }
  /** Mở máy của người có phần chưa trả trong bill. Không có ai phù hợp thì dùng người trả mẫu. */
  function openPayerFor(journey: Journey, command: Omit<PayerCommand, 'serial'>) {
    request.clear()
    void request.run(async signal => {
      const billId = command.billId
      const [items, bill] = await Promise.all([
        demoApi.payers(signal), billId ? demoApi.bill(billId, signal, 'owner').catch(() => undefined) : undefined,
      ])
      const payer = items.find(item => bill?.people.some(person => !person.paid && sameName(person.name, item.name))) ??
        items.find(item => item.name === samplePayer)
      if (!payer) throw new Error('Không tìm thấy người trả.')
      return payer
    }, payer => openPayer(payer, command), () => update(journey, 0, 'Chưa mở được máy người trả. Bấm nút thử lại.', true))
  }
  useEffect(() => {
    const billId = sharedBill()
    if (billId) openPayerFor('debt', { target: 'shared', billId })
  }, [])
  function start(journey: Journey, target?: Source) {
    setFlow(journey); request.clear()
    if (journey === 'group') { setActive('owner'); setOwnerCommand(previous => ({ serial: (previous?.serial ?? 0) + 1, target: 'group' })); return }
    if (target) setSource(target)
    // QR dùng máy đang chọn. Luồng ghi nợ dùng bill mẫu Cà phê nên luôn mở máy Lan.
    const current = journey === 'qr' ? opened.find(item => item.id === selected) : undefined
    if (current) openPayer(current, { target: target ?? 'messages' })
    else openPayerFor(journey, { target: target ?? 'debt' })
  }
  function reset() {
    request.clear(); demoApi.reset()
    if (location.search) history.replaceState(null, '', location.pathname)
    setActive('owner'); setPayers([]); setOpened([]); setSelected(''); setCommands({})
    setFlow('group'); setSource('messages'); setPulses(initial()); setOwnerCommand(undefined)
    if (guideBody.current) guideBody.current.scrollTop = 0
    setEpoch(value => value + 1)
  }
  const progress = pulses[flow]
  const isOpened = (payer: Payer) => opened.some(item => item.id === payer.id)
  const tabs = [...payers.filter(payer => payer.inBills || isOpened(payer)), ...opened.filter(payer => !payers.some(item => item.id === payer.id))]
  function payerTab(payer: Payer, current: string) {
    return <button key={payer.id} aria-pressed={current === payer.id} className={current === payer.id ? 'primary' : ''} onClick={() => choosePayer(payer)}
      aria-label={payer.name + (payer.unread ? ', ' + payer.unread + ' thông báo mới' : '')}>{payer.name}{payer.unread > 0 && <span className="badge">{payer.unread}</span>}</button>
  }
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
      <div className="mobile-tabs" aria-label="Chọn điện thoại"><button aria-pressed={active === 'owner'} className={active === 'owner' ? 'primary' : ''} onClick={() => setActive('owner')}>Owner</button>
        {tabs.map(payer => payerTab(payer, active))}</div>
      <div className={'workbench' + (selected ? '' : ' owner-only')}>
        {tabs.length > 0 && <div className="payer-tabs" role="group" aria-label="Chọn người trả"><b>Người trả</b>{tabs.map(payer => payerTab(payer, selected))}
          {!selected && <small>Chọn một người để mở máy của họ.</small>}</div>}
        <DemoPhone role="owner" account="owner" name={ownerName} key={'owner' + epoch} active={active === 'owner'} mobileHidden={active !== 'owner'} command={ownerCommand} update={update}/>
        {opened.map(payer => <Activity key={payer.id} mode={payer.id === selected ? 'visible' : 'hidden'}>
          <DemoPhone role="payer" account={payer.id} name={payer.name} active={active === payer.id} mobileHidden={active !== payer.id} command={commands[payer.id]} update={update}/>
        </Activity>)}
        <aside className="guide" id="guide"><header className="split guide-header"><h2>Dùng thử Pay Agent</h2><button className="reset" onClick={reset}>Bắt đầu lại</button></header>
          <div className="guide-body" ref={guideBody} tabIndex={0} aria-label="Hướng dẫn và tiến trình">
            {request.error && <p className="error" role="alert">{request.error}</p>}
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
