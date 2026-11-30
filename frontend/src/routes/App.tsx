import { Activity, useEffect, useRef, useState } from 'react'
import { Icon } from '../components/ui'
import { DemoPhone, type PayerCommand } from '../features/Payer'
import { journeys, type Journey } from '../features/journeys'
import { useDemoRequest } from '../features/useDemoRequest'
import { useLiveData } from '../features/useLiveData'
import { UsersDialog } from '../features/UsersDialog'
import { demoApi, sameName, samplePayer, type PhoneUser, type Source, type User } from '../lib/demo'

type Progress = { step: number; hint: string; error?: boolean }
export type UpdateGuide = (journey: Journey, step: number, hint: string, error?: boolean) => void
const initial = (): Record<Journey, Progress> => ({
  qr: { step: 0, hint: journeys.qr.start },
  group: { step: 0, hint: journeys.group.start },
  debt: { step: 0, hint: journeys.debt.start },
})
function sharedBill() { return new URLSearchParams(location.search).get('bill') || undefined }
// Bảng hướng dẫn mặc định ẩn. Trình duyệt nhớ lựa chọn để tải lại trang khi thuyết trình không bị mất bảng.
const guideKey = 'pay-agent-guide'
function savedGuide() {
  try { return localStorage.getItem(guideKey) === 'open' } catch { return false }
}
export function App() {
  const [guideOpen, setGuideOpen] = useState(savedGuide)
  const [epoch, setEpoch] = useState(0)
  const [usersOpen, setUsersOpen] = useState(false)
  const [users, setUsers] = useState<PhoneUser[]>()
  const [usersError, setUsersError] = useState('')
  // Máy đã bật ít nhất một lần được giữ lại, để tắt rồi bật lại vẫn ở màn cũ. `shown` là các máy đang bật.
  const [opened, setOpened] = useState<PhoneUser[]>([])
  const [shown, setShown] = useState<string[]>([])
  const [active, setActive] = useState('')
  const [commands, setCommands] = useState<Record<string, PayerCommand>>({})
  const serial = useRef(0)
  const request = useDemoRequest()
  const [flow, setFlow] = useState<Journey>(() => sharedBill() ? 'debt' : 'group')
  const [source, setSource] = useState<Source>('messages')
  const [pulses, setPulses] = useState(initial)
  const guideBody = useRef<HTMLDivElement>(null)
  const update: UpdateGuide = (journey, step, hint, error) => {
    setPulses(previous => ({ ...previous, [journey]: { step, hint, error } }))
  }
  useLiveData('phones' + epoch, signal => demoApi.phones(signal), items => { setUsers(items); setUsersError('') }, setUsersError)
  function turnOn(payer: PhoneUser, command?: Omit<PayerCommand, 'serial'>) {
    setOpened(items => items.some(item => item.id === payer.id) ? items : [...items, payer])
    setShown(items => items.includes(payer.id) ? items : [...items, payer.id])
    setActive(payer.id)
    if (command) {
      const next = { ...command, serial: ++serial.current }
      setCommands(items => ({ ...items, [payer.id]: next }))
    }
  }
  function openUser(user: User) {
    setUsersOpen(false)
    turnOn({ id: user.role === 'owner' ? 'owner' : user.id, role: user.role, name: user.name, inBills: user.billCount > 0, unread: 0 })
  }
  function turnOff(id: string) {
    setShown(items => items.filter(item => item !== id))
    if (active === id) setActive(shown.filter(item => item !== id).at(-1) ?? '')
  }
  function closePhone(id: string) {
    setOpened(items => items.filter(item => item.id !== id))
    setUsers(items => items?.filter(item => item.id !== id))
    turnOff(id)
  }
  function toggle(payer: PhoneUser) {
    if (shown.includes(payer.id)) return turnOff(payer.id)
    const billId = sharedBill()
    // Trang được mở từ link bill thì máy mới mở cũng vào thẳng bill đó.
    turnOn(payer, billId && !opened.some(item => item.id === payer.id) ? { target: 'shared', billId } : undefined)
  }
  /** Mở máy của người có phần chưa trả trong bill. Không có ai phù hợp thì dùng người trả mẫu. */
  function openPayerFor(journey: Journey, command: Omit<PayerCommand, 'serial'>) {
    request.clear()
    void request.run(async signal => {
      const billId = command.billId
      const [items, bill] = await Promise.all([
        demoApi.phones(signal), billId ? demoApi.bill(billId, signal, 'owner').catch(() => undefined) : undefined,
      ])
      const payers = items.filter(item => item.role === 'payer')
      const payer = payers.find(item => bill?.people.some(person => !person.paid && sameName(person.name, item.name))) ??
        payers.find(item => item.name === samplePayer)
      if (!payer) throw new Error('Không tìm thấy người trả.')
      return payer
    }, payer => turnOn(payer, command), () => update(journey, 0, 'Chưa mở được máy người trả. Bấm nút thử lại.', true))
  }
  useEffect(() => {
    const billId = sharedBill()
    if (billId) openPayerFor('debt', { target: 'shared', billId })
  }, [])
  function start(journey: Journey, target?: Source) {
    setFlow(journey); request.clear()
    if (journey === 'group') {
      void request.run(async signal => {
        const owner = (await demoApi.phones(signal)).find(item => item.role === 'owner')
        if (!owner) throw new Error('Không tìm thấy Owner.')
        return owner
      }, owner => turnOn(owner, { target: 'group' }), () => update('group', 0, 'Chưa mở được máy Owner. Bấm nút thử lại.', true))
      return
    }
    if (target) setSource(target)
    // QR dùng máy đang chọn. Luồng ghi nợ dùng bill mẫu Cà phê nên luôn mở máy Lan.
    const current = journey === 'qr' ? opened.find(item => item.id === active) : undefined
    if (current) turnOn(current, { target: target ?? 'messages' })
    else openPayerFor(journey, { target: target ?? 'debt' })
  }
  function reset() {
    request.clear(); demoApi.reset()
    if (location.search) history.replaceState(null, '', location.pathname)
    setUsers(undefined); setOpened([]); setShown([]); setActive(''); setCommands({})
    setFlow('group'); setSource('messages'); setPulses(initial())
    if (guideBody.current) guideBody.current.scrollTop = 0
    setEpoch(value => value + 1)
  }
  function toggleGuide() {
    const next = !guideOpen
    setGuideOpen(next)
    try { localStorage.setItem(guideKey, next ? 'open' : 'closed') } catch { /* Không lưu được thì chỉ đổi trong lần mở này. */ }
  }
  const progress = pulses[flow]
  function userToggle(payer: PhoneUser) {
    const on = shown.includes(payer.id)
    return <button key={payer.id} aria-pressed={on} className={on ? 'primary' : ''} onClick={() => toggle(payer)}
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
    <header className="site-header"><div className="wrap top"><a className="brand" href="/"><Icon name="brand"/>Pay Agent</a><div className="top-actions">
      <button onClick={() => setUsersOpen(true)}>Người dùng</button>
      <button aria-expanded={guideOpen} aria-controls={guideOpen ? 'guide' : undefined} onClick={toggleGuide}>Cách dùng</button>
      <button className="reset" onClick={reset}>Bắt đầu lại</button></div></div></header>
    <main className="wrap" id="demo">
      <div className="intro" data-enter><h1>Chuyển tiền từ QR ngay trên màn hình</h1>
        <p className="desktop-description">Đọc QR đang mở, kiểm tra giao dịch và chia bill trong cùng một trợ lý.</p><p className="mobile-description">Dữ liệu mô phỏng</p></div>
      {request.error && <p className="error page-error" role="alert">{request.error}</p>}
      <div className={'workbench' + (guideOpen ? '' : ' no-guide')}>
        <div className="user-toggles" role="group" aria-label="Bật máy người dùng"><b>Người dùng</b>{users?.map(userToggle)}</div>
        <div className="phones">
          {usersError && !users && <p className="error" role="alert">{usersError}</p>}
          {!shown.length && !usersError && <p className="phones-empty">{users ? 'Chọn người dùng ở trên để bật máy của họ.' : 'Đang tải người dùng…'}</p>}
          {opened.map(payer => {
            const name = users?.find(item => item.id === payer.id)?.name ?? payer.name
            const others = (users ?? []).filter(item => item.id !== payer.id).map(item => item.name)
            return <Activity key={payer.id + epoch + name} mode={shown.includes(payer.id) ? 'visible' : 'hidden'}>
              <DemoPhone role={payer.role} account={payer.id} name={name} others={others} active={active === payer.id} command={commands[payer.id]} update={update}/>
            </Activity>
          })}
        </div>
        {guideOpen && <aside className="guide" id="guide"><header className="split guide-header"><h2>Dùng thử Pay Agent</h2></header>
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
        </aside>}
        {guideOpen && timeline('mobile-timeline')}
      </div>
    </main>
    {usersOpen && <UsersDialog close={() => setUsersOpen(false)} openPhone={openUser} removed={closePhone}/>}
  </>
}
