import { useEffect, useRef, useState } from 'react'
import { Icon } from '../components/ui'
import { demoApi, money, type PreparedPayment, type QrInfo, type Payment } from '../lib/demo'
import { parseDemoQr, readQrFile } from '../lib/qr'
import { AgentSheet } from './PhoneHome'
import { useDemoRequest } from './useDemoRequest'
import { useImageDrop } from './useImageDrop'

// demo: QR do chính app tạo, ví dụ ảnh chụp phần tiền trong bill.
type Code = { payload: string; info: QrInfo; demo?: Payment }

export function QrImport({ account, close }: { account: string; close: () => void }) {
  const [preview, setPreview] = useState('')
  const [codes, setCodes] = useState<Code[]>([])
  const [chosen, setChosen] = useState<Code>()
  const [recipient, setRecipient] = useState('')
  const [amount, setAmount] = useState('')
  const [memo, setMemo] = useState('')
  const [transfer, setTransfer] = useState<PreparedPayment>()
  const [paid, setPaid] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const pick = useRef<HTMLButtonElement>(null)
  const request = useDemoRequest()
  // Đặt con trỏ vào khay để dán ảnh được ngay.
  useEffect(() => { pick.current?.focus({ preventScroll: true }) }, [])

  function reset() {
    request.clear()
    setPreview(''); setCodes([]); setChosen(undefined); setTransfer(undefined); setPaid(false)
    setRecipient(''); setAmount(''); setMemo('')
  }
  function choose(code: Code) {
    request.setError(''); setChosen(code)
    setRecipient(code.info.recipient ?? ''); setAmount(''); setMemo('')
  }
  function load(file?: File | null) {
    if (!file) return
    reset()
    void request.run(async signal => {
      const image = await readQrFile(file, signal)
      signal.throwIfAborted()
      setPreview(image.preview)
      if (!image.codes.length) throw new Error('Không tìm thấy mã QR. Hãy dùng ảnh rõ hơn, thấy đủ bốn góc của mã.')
      return Promise.all(image.codes.map(async (payload): Promise<Code> => {
        const demo = parseDemoQr(payload)
        if (demo) return { payload, demo, info: { kind: 'transfer', label: demo.to + ' · ' + money(demo.amount) } }
        return { payload, info: await demoApi.inspectQr(payload, signal, account) }
      }))
    }, items => { setCodes(items); if (items.length === 1) choose(items[0]) })
  }
  const { dragging, handlers } = useImageDrop(load)
  function prepare(event: React.FormEvent) {
    event.preventDefault()
    if (!chosen) return
    void request.run(signal => chosen.demo
      ? demoApi.preparePayment(chosen.demo, 'Chuyển tiền theo QR', 'upload', signal, account)
      : demoApi.prepareExternal({
        payload: chosen.payload, recipient,
        amount: chosen.info.amount ? undefined : Number(amount), memo: chosen.info.memo ? undefined : memo,
      }, signal, account), setTransfer)
  }
  function confirm() {
    if (!transfer || paid) return
    void request.run(signal => demoApi.confirmPayment(transfer, signal, account), () => setPaid(true))
  }
  const info = chosen?.info
  const details = transfer ?? chosen?.demo
  return <AgentSheet close={close}>
    <div className={'qr-import stack' + (dragging ? ' dragging' : '')} {...handlers}>
      <input ref={picker} type="file" hidden accept="image/png,image/jpeg,image/webp" aria-label="Ảnh QR"
        onChange={event => { load(event.target.files?.[0]); event.target.value = '' }}/>
      {!transfer && <button ref={pick} type="button" className="qr-drop dark-icon" onClick={() => picker.current?.click()}>
        {preview ? <img src={preview} alt="Ảnh QR bạn đã chọn"/> : <Icon name="scan"/>}
        <span><b>{preview ? 'Chọn ảnh khác' : 'Chọn ảnh QR'}</b><small>Hoặc kéo thả, dán ảnh vào đây. Ảnh chỉ được đọc trên trình duyệt.</small></span>
      </button>}
      {request.busy && !chosen && <p role="status">Đang đọc ảnh QR…</p>}
      {codes.length > 1 && !transfer && <div className="stack" role="group" aria-label="Chọn mã QR"><b>Ảnh có {codes.length} mã QR. Bạn muốn dùng mã nào?</b>
        {codes.map(code => <button key={code.payload} aria-pressed={chosen === code} disabled={request.busy} onClick={() => choose(code)}>{code.info.label}</button>)}</div>}
      {info?.kind === 'unsupported' && <div className="card soft" role="status"><b>{info.label}</b><p>{info.message}</p></div>}
      {chosen && info?.kind === 'transfer' && !transfer && <form className="stack" onSubmit={prepare}>
        <div className="card soft receipt"><h4>Thông tin đọc từ QR</h4>
          {details ? <><p>Người nhận <b>{details.to}</b></p><p>Số tiền <b>{money(details.amount)}</b></p><p>Nội dung <b>{details.memo}</b></p></> : <>
            {info.matchedName && <p>Người nhận <b>{info.matchedName}</b></p>}
            <p>Ngân hàng <b>{info.bankName}</b></p><p>{info.accountType === 'card' ? 'Số thẻ' : 'Số tài khoản'} <b>{info.accountNumber}</b></p>
            {info.amount && <p>Số tiền <b>{money(info.amount)}</b></p>}{info.memo && <p>Nội dung <b>{info.memo}</b></p>}
            {info.matchedName && <small>✓ Khớp với database demo, chưa xác minh với ngân hàng.</small>}</>}
        </div>
        {info.nameDiffers && <p className="error" role="alert">Tên trong QR là “{info.recipient}”, khác với “{info.matchedName}” trong database. Hãy kiểm tra kỹ.</p>}
        {info.isSelf && <p className="error" role="alert">Đây là tài khoản của bạn. Hãy chọn QR của người khác.</p>}
        {!chosen.demo && !info.isSelf && <>
          {!info.matchedName && <label>Tên người nhận (chưa xác minh)<input maxLength={200} placeholder="Không bắt buộc" value={recipient} onChange={event => setRecipient(event.target.value)}/></label>}
          {!info.amount && <label>Số tiền (₫)<input type="number" inputMode="numeric" required min="1" step="1" placeholder="QR không có số tiền" value={amount} onChange={event => setAmount(event.target.value)}/></label>}
          {!info.memo && <label>Nội dung<input maxLength={200} placeholder="Chuyển tiền" value={memo} onChange={event => setMemo(event.target.value)}/></label>}
        </>}
        <button className="primary" disabled={request.busy || info.isSelf}>{request.busy ? 'Đang kiểm tra…' : 'Tiếp tục'}</button>
      </form>}
      {transfer && <>
        <div className="card soft receipt"><h4 className={paid ? 'success' : ''}>{paid ? '✓ Đã chuyển tiền' : 'Xác nhận chuyển khoản'}</h4>
          <p>Người nhận <b>{transfer.to}</b></p>
          {transfer.bankName && <><p>Ngân hàng <b>{transfer.bankName}</b></p><p>Số tài khoản/thẻ <b>{transfer.accountNumber}</b></p></>}
          <p>Số tiền <b>{money(transfer.amount)}</b></p><p>Nội dung <b>{transfer.memo}</b></p>
          {transfer.recipientMatched ? <small>✓ Khớp với database demo, chưa xác minh với ngân hàng.</small>
            : transfer.recipientVerified === false && <small className="error">Chưa xác minh tên người nhận.</small>}
          <small>Mô phỏng · Không chuyển tiền thật</small>
          {!paid && <button className="primary" disabled={request.busy} onClick={confirm}>{request.busy ? 'Đang chuyển…' : 'Xác nhận chuyển'}</button>}
        </div>
        {paid ? <button onClick={reset}>Đọc QR khác</button>
          : <button disabled={request.busy} onClick={() => { request.setError(''); setTransfer(undefined) }}>Sửa thông tin</button>}
      </>}
      {request.error && <p className="error" role="alert">{request.error}</p>}
    </div>
  </AgentSheet>
}
