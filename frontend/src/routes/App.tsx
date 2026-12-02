import { Activity, useEffect, useRef, useState } from 'react'
import { DemoPhone, type PhoneCommand } from '../features/Payer'
import { journeys, type Journey, type Notes } from '../features/journeys'
import { useDemoRequest } from '../features/useDemoRequest'
import { useLiveData } from '../features/useLiveData'
import { UsersDialog } from '../features/UsersDialog'
import { demoApi, sameName, sampleName, type PhoneUser, type User } from '../lib/demo'

type Progress = { step: number; hint: string; error?: boolean; stop?: boolean; notes?: Notes }
/** `notes` là dòng chi tiết lấy từ backend. Không truyền thì giữ dòng cũ, trừ khi quay về bước đầu. */
export type UpdateGuide = (journey: Journey, step: number, hint: string, error?: boolean, extra?: { notes?: Notes; stop?: boolean }) => void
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
  const [commands, setCommands] = useState<Record<string, PhoneCommand>>({})
  const serial = useRef(0)
  const request = useDemoRequest()
  const [flow, setFlow] = useState<Journey>(() => sharedBill() ? 'qr' : 'group')
  const [pulses, setPulses] = useState(initial)
  const guideBody = useRef<HTMLDivElement>(null)
  const update: UpdateGuide = (journey, step, hint, error, extra) => {
    setPulses(previous => ({ ...previous, [journey]: { step, hint, error, stop: extra?.stop,
      notes: extra?.notes ?? (step === 0 ? undefined : previous[journey].notes) } }))
  }
  useLiveData('phones' + epoch, signal => demoApi.phones(signal), items => { setUsers(items); setUsersError('') }, setUsersError)
  function turnOn(user: PhoneUser, command?: Omit<PhoneCommand, 'serial'>) {
    setOpened(items => items.some(item => item.id === user.id) ? items : [...items, user])
    setShown(items => items.includes(user.id) ? items : [...items, user.id])
    setActive(user.id)
    if (command) {
      const next = { ...command, serial: ++serial.current }
      setCommands(items => ({ ...items, [user.id]: next }))
    }
  }
  function openUser(user: User) {
    setUsersOpen(false)
    turnOn({ id: user.id, name: user.name, inBills: user.billCount > 0, unread: 0 })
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
  function toggle(user: PhoneUser) {
    if (shown.includes(user.id)) return turnOff(user.id)
    const billId = sharedBill()
    // Trang được mở từ link bill thì máy mới mở cũng vào thẳng bill đó.
    turnOn(user, billId && !opened.some(item => item.id === user.id) ? { target: 'shared', billId } : undefined)
  }
  /** Mở máy của người có phần chưa trả trong bill. Không có ai phù hợp thì mở máy Lan, người có phần trong bill mẫu. */
  function openPayerFor(journey: Journey, command: Omit<PhoneCommand, 'serial'>) {
    request.clear()
    void request.run(async signal => {
      const billId = command.billId
      const items = await demoApi.phones(signal)
      // Máy nào trong phiên cũng xem được bill, nên đọc bằng máy đầu tiên.
      const bill = billId && items[0] ? await demoApi.bill(billId, signal, items[0].id).catch(() => undefined) : undefined
      const owes = (name: string) => bill?.people.some(person => !person.paid && sameName(person.name, name))
      const joined = (name: string) => bill?.people.some(person => sameName(person.name, name))
      const payer = items.find(item => owes(item.name)) ?? items.find(item => joined(item.name)) ??
        items.find(item => sameName(item.name, sampleName))
      if (!payer) throw new Error('Không tìm thấy người trả.')
      return payer
    }, payer => turnOn(payer, command), () => update(journey, 0, 'Chưa mở được máy người trả. Bấm nút thử lại.', true))
  }
  useEffect(() => {
    const billId = sharedBill()
    if (billId) openPayerFor('qr', { target: 'shared', billId })
  }, [])
  useEffect(() => {
    // Thả ảnh ra ngoài chỗ nhận thì bỏ qua, để trình duyệt không mở ảnh và làm mất trang đang demo.
    function ignore(event: DragEvent) {
      if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'none'
    }
    window.addEventListener('dragover', ignore)
    window.addEventListener('drop', ignore)
    return () => { window.removeEventListener('dragover', ignore); window.removeEventListener('drop', ignore) }
  }, [])
  /** Chọn một tính năng thì làm mới tiến trình và đưa máy đang chọn về màn hình chính, để thử lại từ đầu. */
  function choose(journey: Journey) {
    setFlow(journey); request.clear()
    setPulses(previous => ({ ...previous, [journey]: initial()[journey] }))
    const current = opened.find(item => item.id === active && shown.includes(item.id))
    if (current) turnOn(current, { target: 'home' })
  }
  function start(journey: Journey, question?: string) {
    setFlow(journey); request.clear()
    const command = journey === 'debt' ? { target: 'ask', question } as const : { target: journey === 'group' ? 'group' : 'utilities' } as const
    if (journey === 'debt') update(journey, 0, 'Đang gửi câu hỏi…')
    // Ai cũng dùng được các tính năng này, nên dùng máy đang chọn. Chưa bật máy nào thì dùng người đầu tiên,
    // riêng câu hỏi thu chi dùng Lan vì Lan có khoản nợ mẫu.
    const current = opened.find(item => item.id === active && shown.includes(item.id))
    if (current) return turnOn(current, command)
    void request.run(async signal => {
      const items = await demoApi.phones(signal)
      const first = (journey === 'debt' ? items.find(item => sameName(item.name, sampleName)) : undefined) ?? items[0]
      if (!first) throw new Error('Chưa có người dùng nào.')
      return first
    }, first => turnOn(first, command), () => update(journey, 0, 'Chưa mở được máy. Bấm nút thử lại.', true))
  }
  function reset() {
    request.clear(); demoApi.reset()
    if (location.search) history.replaceState(null, '', location.pathname)
    setUsers(undefined); setOpened([]); setShown([]); setActive(''); setCommands({})
    setFlow('group'); setPulses(initial())
    if (guideBody.current) guideBody.current.scrollTop = 0
    setEpoch(value => value + 1)
  }
  function toggleGuide() {
    const next = !guideOpen
    setGuideOpen(next)
    try { localStorage.setItem(guideKey, next ? 'open' : 'closed') } catch { /* Không lưu được thì chỉ đổi trong lần mở này. */ }
  }
  const progress = pulses[flow]
  function userToggle(user: PhoneUser) {
    const on = shown.includes(user.id)
    return <button key={user.id} aria-pressed={on} className={on ? 'primary' : ''} onClick={() => toggle(user)}
      aria-label={user.name + (user.unread ? ', ' + user.unread + ' tin nhắn hoặc thông báo mới' : '')}>{user.name}{user.unread > 0 && <span className="badge">{user.unread}</span>}</button>
  }
  function timeline(className: string) {
    return <section className={'timeline ' + className} aria-label="Tiến trình kỹ thuật">
      <div className="split"><h2>Tiến trình kỹ thuật</h2><span className="scroll-cue">↓ Xem thêm</span></div>
      <small>Theo thao tác trong bản dùng thử</small>
      <ol>{journeys[flow].steps.map(([title, detail, from], index) => {
        const done = index < progress.step
        const current = index === progress.step && (progress.step !== 0 || progress.hint !== journeys[flow].start)
        const failed = current && progress.error
        const stopped = current && progress.stop
        const note = progress.notes?.[index]
        return <li key={title} aria-current={current ? 'step' : undefined}><span className="marker" aria-hidden="true">{index + 1}</span>
          <div><div className="split step"><b>{title}</b><span className={done ? 'success' : failed || stopped ? 'error' : ''}>
            {done ? '✓ Xong' : failed ? 'Lỗi' : stopped ? 'Dừng' : current ? 'Đang làm' : 'Chờ'}</span></div>
          <p>{from} · {detail}</p>{note && (done || current) && <p className={'trace-note' + (note.ok ? '' : ' stopped')}>{note.text}</p>}</div></li>
      })}</ol>
    </section>
  }
  return <>
    <a className="skip" href="#demo">Đến khu vực dùng thử</a>
    <header className="site-header"><div className="wrap top"><a className="brand" href="/"><img className="brand-logo" src="/brand/mocare-horizontal.svg" alt="MoCare"/></a><div className="top-actions">
      <button onClick={() => setUsersOpen(true)}>Dữ liệu người dùng</button>
      <button aria-expanded={guideOpen} aria-controls={guideOpen ? 'guide' : undefined} onClick={toggleGuide}>Cách dùng</button>
      <button className="reset" onClick={reset}>Bắt đầu lại</button></div></div></header>
    <main className="wrap" id="demo">
      <div className="intro" data-enter><h1>Trợ lý AI cho thanh toán nhóm</h1>
        <p className="desktop-description">Chuyển tiền theo mã QR trên màn hình, tự động tạo bill và hỏi AI về các khoản thu chi.</p><p className="mobile-description">Dữ liệu mô phỏng</p>
        <p className="ai-note">MoCare dùng Groq để hiểu câu nhắn và trả lời từ dữ liệu ví. Mic trên Chrome và Edge dùng dịch vụ giọng nói của trình duyệt. Mọi dữ liệu ở đây là dữ liệu giả, đừng nhập thông tin thật.</p></div>
      {request.error && <p className="error page-error" role="alert">{request.error}</p>}
      <div className={'workbench' + (guideOpen ? '' : ' no-guide')}>
        <div className="user-toggles" role="group" aria-label="Bật máy người dùng"><b>Người dùng</b>{users?.map(userToggle)}</div>
        <div className="phones">
          {usersError && !users && <p className="error" role="alert">{usersError}</p>}
          {!shown.length && !usersError && <p className="phones-empty">{users ? 'Chọn người dùng ở trên để bật máy của họ.' : 'Đang tải người dùng…'}</p>}
          {opened.map(user => {
            const name = users?.find(item => item.id === user.id)?.name ?? user.name
            const others = (users ?? []).filter(item => item.id !== user.id).map(item => item.name)
            return <Activity key={user.id + epoch + name} mode={shown.includes(user.id) ? 'visible' : 'hidden'}>
              <DemoPhone account={user.id} name={name} others={others} active={active === user.id} command={commands[user.id]} update={update}/>
            </Activity>
          })}
        </div>
        {guideOpen && <aside className="guide" id="guide"><header className="split guide-header"><h2>Dùng thử MoCare</h2></header>
          <div className="guide-body" ref={guideBody} tabIndex={0} aria-label="Hướng dẫn và tiến trình">
            {(Object.keys(journeys) as Journey[]).map(key => {
              const item = journeys[key]
              const expanded = flow === key
              return <section className={'journey' + (expanded ? ' expanded' : '')} key={key}>
                <button className="journey-head" aria-expanded={expanded} onClick={() => choose(key)}>
                  <span><b>{item.title}</b><small>{item.description}</small></span><span className="journey-role">{item.role}{!expanded && ' ›'}</span>
                </button>
                {expanded && <div className="journey-detail">
                  {item.questions ? <div className="journey-questions">{item.questions.map(question =>
                    <button key={question} className="primary" onClick={() => start(key, question)}>{question}</button>)}</div>
                    : <button className="primary" onClick={() => start(key)}>{item.button}</button>}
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
