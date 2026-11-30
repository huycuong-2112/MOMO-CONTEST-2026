import { useEffect, useRef, useState } from 'react'
import { Icon } from '../components/ui'
import { demoApi, money, type PreparedPayment, type QrInfo, type Payment } from '../lib/demo'
import { parseDemoQr, readQrFile } from '../lib/qr'
import { AgentSheet } from './PhoneHome'
import { TransferCard } from './TransferCard'
import { useDemoRequest } from './useDemoRequest'
import { useImageDrop } from './useImageDrop'

// demo: QR do chính app tạo, ví dụ ảnh chụp phần tiền trong bill.
type Code = { payload: string; info: QrInfo; demo?: Payment }

/** QR nhận tiền đang hiện trên các máy khác. Máy đang tắt thì QR không chiếm chỗ nên bị bỏ qua. */
const openQrs = () => [...document.querySelectorAll<HTMLImageElement>('.phone [data-receive-qr]')]
  .filter(image => image.getClientRects().length > 0).map(image => ({ name: image.dataset.receiveQr!, src: image.src }))

export function QrImport({ account, close }: { account: string; close: () => void }) {
  return <AgentSheet close={close}><QrTransfer account={account}/></AgentSheet>
}
export function QrTransfer({ account }: { account: string }) {
  const [nearby, setNearby] = useState<ReturnType<typeof openQrs>>([])
  const [preview, setPreview] = useState('')
  const [codes, setCodes] = useState<Code[]>([])
  const [chosen, setChosen] = useState<Code>()
  const [recipient, setRecipient] = useState('')
  const [amount, setAmount] = useState('')
  const [memo, setMemo] = useState('')
  const [transfer, setTransfer] = useState<PreparedPayment>()
  const picker = useRef<HTMLInputElement>(null)
  const pick = useRef<HTMLButtonElement>(null)
  const request = useDemoRequest()
  // Đặt con trỏ vào khay để dán ảnh được ngay.
  useEffect(() => { pick.current?.focus({ preventScroll: true }) }, [])

  function reset() {
    request.clear()
    setPreview(''); setCodes([]); setChosen(undefined); setTransfer(undefined); setNearby([])
    setRecipient(''); setAmount(''); setMemo('')
  }
  function choose(code: Code) {
    request.setError(''); setChosen(code)
    setRecipient(code.info.recipient ?? ''); setAmount(''); setMemo('')
  }
  function load(file?: File | null) { if (file) read(() => file) }
  function read(getFile: () => File | Promise<File>) {
    reset()
    void request.run(async signal => {
      const image = await readQrFile(await getFile(), signal)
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
  function scan(src: string) {
    read(async () => new File([await (await fetch(src)).blob()], 'qr.png', { type: 'image/png' }))
  }
  function scanNearby() {
    reset()
    const found = openQrs()
    if (!found.length) request.setError('Chưa thấy QR nào. Hãy bật máy khác và mở Nhận tiền.')
    else if (found.length === 1) scan(found[0].src)
    else setNearby(found)
  }
  const info = chosen?.info
  const details = transfer ?? chosen?.demo
  return <div className={'qr-import stack' + (dragging ? ' dragging' : '')} {...handlers}>
      <input ref={picker} type="file" hidden accept="image/png,image/jpeg,image/webp" aria-label="Ảnh QR"
        onChange={event => { load(event.target.files?.[0]); event.target.value = '' }}/>
      {!transfer && <button ref={pick} type="button" className="qr-drop dark-icon" onClick={() => picker.current?.click()}>
        {preview ? <img src={preview} alt="Ảnh QR bạn đã chọn"/> : <Icon name="scan"/>}
        <span><b>{preview ? 'Chọn ảnh khác' : 'Chọn ảnh QR'}</b><small>Hoặc kéo thả, dán ảnh vào đây. Ảnh chỉ được đọc trên trình duyệt.</small></span>
      </button>}
      {!transfer && <button type="button" disabled={request.busy} onClick={scanNearby}>Quét QR trên máy khác</button>}
      {nearby.length > 0 && <div className="stack" role="group" aria-label="Chọn máy để quét"><b>Bạn muốn quét QR của ai?</b>
        {nearby.map(item => <button type="button" key={item.name} onClick={() => scan(item.src)}>{item.name}</button>)}</div>}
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
      {transfer && <TransferCard key={transfer.paymentId} account={account} transfer={transfer} again="Đọc QR khác" reset={reset}
        edit={() => { request.setError(''); setTransfer(undefined) }}/>}
      {request.error && <p className="error" role="alert">{request.error}</p>}
    </div>
}
