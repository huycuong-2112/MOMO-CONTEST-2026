import { useEffect, useRef, useState } from 'react'
import { Icon } from '../components/ui'
import { demoApi, money, sameName, type QrInfo, type User, type UserDetail, type UserProfile } from '../lib/demo'
import { parseDemoQr, readQrFile } from '../lib/qr'
import { useDemoRequest } from './useDemoRequest'
import { useImageDrop } from './useImageDrop'
import { useLiveData } from './useLiveData'
import { UserQr } from './UserQr'

const maxExtra = 10
type Form = UserProfile & { balance: string }
type TextField = Exclude<keyof Form, 'extra'>
const formFor = (user: User | null): Form => ({
  name: user?.name ?? '', phone: user?.phone ?? '', email: user?.email ?? '', bankName: user?.bankName ?? '',
  bankAccount: user?.bankAccount ?? '', note: user?.note ?? '', extra: user?.extra ?? [], balance: String(user?.balance ?? 1250000),
})

export function UsersDialog({ close, openPhone, removed }: { close: () => void; openPhone: (user: User) => void; removed: (id: string) => void }) {
  const [users, setUsers] = useState<User[]>()
  const [banks, setBanks] = useState<string[]>([])
  const [loadError, setLoadError] = useState('')
  // Bản được chọn giữ nguyên lúc mở form, để dữ liệu tự cập nhật không ghi đè phần đang nhập. null là người mới.
  const [selected, setSelected] = useState<User | null>(null)
  const [form, setForm] = useState<Form>(() => formFor(null))
  const [detail, setDetail] = useState<UserDetail>()
  const [deleting, setDeleting] = useState(false)
  const [message, setMessage] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const editor = useRef<HTMLDivElement>(null)
  const request = useDemoRequest()
  const qr = useDemoRequest()
  const [qrCodes, setQrCodes] = useState<QrInfo[]>([])
  const [qrResult, setQrResult] = useState<{ text: string; error?: boolean; existing?: string }>()
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])
  useEffect(() => {
    const controller = new AbortController()
    demoApi.banks(controller.signal).then(setBanks, () => { /* Không có gợi ý thì vẫn nhập tay được. */ })
    return () => controller.abort()
  }, [])
  useLiveData('users', signal => demoApi.users(signal), items => { setUsers(items); setLoadError('') }, setLoadError)
  useLiveData(selected ? 'user:' + selected.id : '', signal => demoApi.user(selected!.id, signal), setDetail)
  const dirty = JSON.stringify(form) !== JSON.stringify(formFor(selected))
  const current = detail && detail.id === selected?.id ? detail : undefined

  function leave(action: () => void) {
    if (!dirty || window.confirm('Bỏ thay đổi chưa lưu?')) action()
  }
  function show(user: User | null) {
    request.clear(); qr.clear(); setQrCodes([]); setQrResult(undefined)
    setSelected(user); setForm(formFor(user)); setDetail(undefined); setDeleting(false); setMessage('')
  }
  function choose(user: User | null) {
    leave(() => { show(user); editor.current?.scrollIntoView({ block: 'nearest' }) })
  }
  /** Chỉ điền vào form. Người dùng kiểm tra rồi mới lưu. Số tiền và nội dung trong QR không thuộc hồ sơ. */
  function applyQr(info: QrInfo) {
    if (info.kind !== 'transfer') return setQrResult({ text: info.label + ': ' + info.message, error: true })
    if (info.accountType === 'card') return setQrResult({ text: 'Đây là QR số thẻ. App không lưu số thẻ vào hồ sơ, hãy dùng QR số tài khoản.', error: true })
    if (info.matchedName && !(selected && sameName(info.matchedName, selected.name))) {
      return setQrResult({ text: 'Tài khoản này đã thuộc về ' + info.matchedName + '. Form chưa thay đổi.', error: true, existing: info.matchedName })
    }
    const knownBank = !info.bankName?.startsWith('Ngân hàng mã ')
    const name = info.recipient?.replaceAll(',', ' ').trim().slice(0, 60)
    const fillName = !!name && !form.name.trim() && (!selected || selected.canRename)
    setForm(previous => ({
      ...previous, bankName: knownBank ? info.bankName ?? '' : '', bankAccount: info.accountNumber ?? '',
      name: fillName && !previous.name.trim() ? name : previous.name,
    }))
    setMessage('')
    setQrResult({ text: '✓ Đã điền ' + (knownBank ? info.bankName + ' · ' : 'số tài khoản ') + info.accountNumber + '. '
      + (knownBank ? '' : 'App chưa biết ' + info.bankName + ', hãy tự nhập tên ngân hàng. ')
      + (fillName ? 'Tên trong QR chưa được xác minh. ' : name ? 'Tên trong QR: ' + name + ' (chưa xác minh). ' : 'QR không có tên, hãy tự nhập nếu còn trống. ')
      + 'Kiểm tra rồi bấm lưu.' })
  }
  function loadQr(file: File) {
    // Đang lưu thì bỏ qua, vì form sẽ được thay bằng dữ liệu vừa lưu.
    if (request.busy) return
    qr.clear(); setQrCodes([]); setQrResult(undefined)
    void qr.run(async signal => {
      const { codes } = await readQrFile(file, signal)
      if (!codes.length) throw new Error('Không tìm thấy mã QR. Hãy dùng ảnh rõ hơn, thấy đủ bốn góc của mã.')
      return Promise.all(codes.map((payload): Promise<QrInfo> | QrInfo => parseDemoQr(payload)
        ? { kind: 'unsupported', label: 'QR của app', message: 'QR này không có ngân hàng và số tài khoản.' }
        : demoApi.inspectUserQr(payload, signal)))
    }, items => { if (items.length === 1) applyQr(items[0]); else setQrCodes(items) })
  }
  const { dragging, handlers } = useImageDrop(loadQr)
  function save(event: React.FormEvent) {
    event.preventDefault()
    setMessage('')
    const { balance, ...profile } = form
    void request.run(signal => {
      if (!selected) return demoApi.createUser({ ...profile, balance: Number(balance) }, signal)
      // Chỉ gửi số dư khi có sửa. Backend từ chối nếu vừa có giao dịch làm số dư thay đổi.
      const change = balance === String(selected.balance) ? {} : { balance: Number(balance), expectedBalance: selected.balance }
      return demoApi.updateUser(selected.id, { ...profile, ...change }, signal)
    }, user => { show(user); setMessage('✓ Đã lưu ' + user.name) })
  }
  function remove() {
    if (!selected) return
    const { id, name } = selected
    void request.run(signal => demoApi.deleteUser(id, signal), () => { removed(id); show(null); setMessage('✓ Đã xóa ' + name) })
  }
  function fill() {
    leave(() => {
      // Đóng form đang mở để lần lưu sau không ghi đè thông tin vừa điền bằng ô trống.
      show(null)
      void request.run(signal => demoApi.fillUsers(signal), result => setMessage(result.created || result.updated
        ? '✓ Đã thêm ' + result.created + ' người, bổ sung thông tin cho ' + result.updated + ' người' : 'Dữ liệu mẫu đã có đủ.'))
    })
  }
  function setExtra(index: number, change: Partial<UserProfile['extra'][number]>) {
    setForm({ ...form, extra: form.extra.map((item, position) => position === index ? { ...item, ...change } : item) })
  }
  function field(key: TextField, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) {
    return <label>{label}<input value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })} {...props}/></label>
  }
  const existing = users?.find(user => qrResult?.existing && sameName(user.name, qrResult.existing))
  return <dialog ref={dialog} {...handlers} className={'users-dialog' + (dragging ? ' dragging' : '')} aria-labelledby="users-title" onClose={close}
    onCancel={event => { event.preventDefault(); leave(close) }}>
    <header className="split"><div><h2 id="users-title">Database người dùng</h2><small>Người dùng demo, số dư và tài khoản ngân hàng, lưu trong database của backend.</small></div>
      <button className="icon-button" aria-label="Đóng Database người dùng" onClick={() => leave(close)}><Icon name="close"/></button></header>
    <div className="users-body">
      <section className="users-list" aria-label="Danh sách người dùng">
        <div className="users-actions"><button className="primary" onClick={() => choose(null)}>Thêm người</button>
          <button disabled={request.busy} onClick={fill}>Điền dữ liệu mẫu</button></div>
        {loadError && <p className="error" role="alert">{loadError}</p>}
        {!users && !loadError && <p role="status">Đang tải…</p>}
        {users?.map(user => <button key={user.id} className="user-row" aria-pressed={selected?.id === user.id} onClick={() => choose(user)}>
          <span><b>{user.name}</b></span><strong>{money(user.balance)}</strong>
          <small>{user.phone || 'Chưa có số điện thoại'}</small><small>{user.bankName || 'Chưa có ngân hàng'}</small></button>)}
      </section>
      <div className="users-form" ref={editor}><form onSubmit={save} aria-label={selected ? 'Sửa ' + selected.name : 'Thêm người dùng'}>
        <div className="split"><h3>{selected ? selected.name : 'Thêm người dùng'}</h3>
          {selected && <button type="button" onClick={() => leave(() => openPhone(selected))}>Mở máy</button>}</div>
        <input ref={picker} type="file" hidden accept="image/png,image/jpeg,image/webp" aria-label="Ảnh QR của người dùng"
          onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) loadQr(file) }}/>
        <button type="button" className="qr-drop dark-icon" disabled={request.busy} onClick={() => picker.current?.click()}><Icon name="scan"/>
          <span><b>{qr.busy ? 'Đang đọc ảnh QR…' : dragging ? 'Thả ảnh QR vào đây' : 'Kéo ảnh QR vào để lấy thông tin'}</b>
            <small>Hoặc bấm để chọn, hoặc dán ảnh. Tự điền ngân hàng, số tài khoản và tên nếu QR có.</small></span></button>
        {qrCodes.length > 1 && <div className="users-actions" role="group" aria-label="Chọn mã QR"><b>Ảnh có {qrCodes.length} mã QR. Bạn muốn dùng mã nào?</b>
          {qrCodes.map((info, index) => <button type="button" key={index} onClick={() => applyQr(info)}>{info.label}</button>)}</div>}
        {qr.error && <p className="error" role="alert">{qr.error}</p>}
        {qrResult && <p className={qrResult.error ? 'error' : 'success'} role={qrResult.error ? 'alert' : 'status'}>{qrResult.text}</p>}
        {existing && <div><button type="button" onClick={() => choose(existing)}>Mở {existing.name}</button></div>}
        <div className="users-fields">
          {field('name', 'Tên *', { required: true, maxLength: 60, disabled: selected ? !selected.canRename : false })}
          {field('balance', 'Số dư (₫) *', { type: 'number', inputMode: 'numeric', required: true, min: 0, max: 1000000000000, step: 1 })}
          {field('phone', 'Số điện thoại', { type: 'tel', maxLength: 20, placeholder: '0900000000' })}
          {field('email', 'Email', { maxLength: 200, placeholder: 'ten@example.com' })}
          {field('bankName', 'Ngân hàng', { list: 'user-banks', maxLength: 100 })}
          {field('bankAccount', 'Số tài khoản', { maxLength: 40 })}
          <datalist id="user-banks">{banks.map(bank => <option key={bank} value={bank}/>)}</datalist>
          <label className="wide">Ghi chú<textarea maxLength={1000} value={form.note} onChange={event => setForm({ ...form, note: event.target.value })}/></label>
        </div>
        <fieldset className="users-extra"><legend>Thông tin thêm</legend>
          {form.extra.map((item, index) => <div key={index}>
            <input aria-label={'Tên thông tin ' + (index + 1)} placeholder="Ví dụ: Lớp" required maxLength={40} value={item.label} onChange={event => setExtra(index, { label: event.target.value })}/>
            <input aria-label={'Nội dung thông tin ' + (index + 1)} placeholder="Nội dung" required maxLength={200} value={item.value} onChange={event => setExtra(index, { value: event.target.value })}/>
            <button type="button" className="icon-button" aria-label={'Bỏ thông tin ' + (index + 1)} onClick={() => setForm({ ...form, extra: form.extra.filter((_, position) => position !== index) })}><Icon name="close"/></button>
          </div>)}
          {form.extra.length < maxExtra && <button type="button" onClick={() => setForm({ ...form, extra: [...form.extra, { label: '', value: '' }] })}>+ Thêm thông tin</button>}
        </fieldset>
        {selected && !selected.canRename && <small>Không đổi được tên vì người này đã có trong bill hoặc dữ liệu mẫu.</small>}
        {request.error && <p className="error" role="alert">{request.error}</p>}
        {message && <p className="success" role="status">{message}</p>}
        <div className="users-actions"><button className="primary" disabled={request.busy || qr.busy || (!!selected && !dirty)}>{request.busy ? 'Đang xử lý…' : selected ? 'Lưu thay đổi' : 'Thêm vào database'}</button>
          {selected?.canDelete && (deleting
            ? <><button type="button" className="error" disabled={request.busy} onClick={remove}>Xóa hẳn {selected.name}</button><button type="button" onClick={() => setDeleting(false)}>Không xóa</button></>
            : <button type="button" disabled={request.busy} onClick={() => setDeleting(true)}>Xóa</button>)}</div>
      </form>
        {selected && <section className="stack" aria-label="QR nhận tiền"><h4>QR nhận tiền</h4>
          {dirty && <small>QR dùng thông tin đã lưu, chưa gồm thay đổi đang nhập.</small>}
          <UserQr key={selected.id + selected.bankName + selected.bankAccount} name={selected.name} bankAccount={selected.bankAccount}
            make={(body, signal) => demoApi.userQr(selected.id, body, signal)}/></section>}
        {selected && <section className="stack" aria-label="Thông tin liên quan"><h4>Thông tin liên quan</h4>
          {current ? <>
            <dl className="users-stats">
              <div><dt>Số dư hiện tại</dt><dd>{money(current.balance)}</dd></div><div><dt>Khi Bắt đầu lại</dt><dd>{money(current.initialBalance)}</dd></div>
              <div><dt>Còn phải thu</dt><dd>{money(current.receivable)}</dd></div><div><dt>Chưa trả</dt><dd>{money(current.payable)}</dd></div>
              <div><dt>Bill tham gia</dt><dd>{current.billCount}</dd></div><div><dt>Giao dịch</dt><dd>{current.transactionCount}</dd></div>
            </dl>
            {current.transactions.length > 0 && <ul className="users-history" aria-label="Giao dịch gần đây">{current.transactions.map(item => <li key={item.id}>
              <span>{item.content}<small>{new Date(item.createdAt).toLocaleString('vi-VN')} · Mô phỏng</small></span>
              <b className={item.direction === 'in' ? 'success' : ''}>{item.direction === 'in' ? '+' : '−'}{money(item.amount)}</b></li>)}</ul>}
          </> : <p role="status">Đang tải…</p>}
        </section>}
      </div>
    </div>
  </dialog>
}
