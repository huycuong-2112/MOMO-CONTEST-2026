import { useEffect, useState } from 'react'
import { money, type UserQrData } from '../lib/demo'
import { dragQr, qrText } from '../lib/qr'
import { useDemoRequest } from './useDemoRequest'

type Make = (body: { amount?: number; memo: string }, signal: AbortSignal) => Promise<UserQrData>
/** Tạo QR nhận tiền từ thông tin đã lưu của một người. `auto` hiện QR ngay khi mở, trừ khi cần hỏi về STK thật. */
export function UserQr({ name, bankAccount, make, auto = false }: { name: string; bankAccount: string; make: Make; auto?: boolean }) {
  const [amount, setAmount] = useState('')
  const [memo, setMemo] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [result, setResult] = useState<{ data: UserQrData; image: string }>()
  const request = useDemoRequest()
  // STK không bắt đầu bằng DEMO có thể là thật, và QR sẽ dùng được trong app ngân hàng.
  const real = !bankAccount.toUpperCase().startsWith('DEMO')
  function create() {
    setResult(undefined)
    const value = amount === '' ? undefined : Number(amount)
    if (value !== undefined && (!Number.isSafeInteger(value) || value < 1)) return request.setError('Nhập số tiền nguyên lớn hơn 0, hoặc để trống.')
    void request.run(async signal => {
      const data = await make({ amount: value, memo }, signal)
      return { data, image: await qrText(data.payload) }
    }, setResult)
  }
  useEffect(() => { if (auto && bankAccount && !real) create() }, [])
  if (!bankAccount) return <p>Lưu ngân hàng và số tài khoản để tạo QR.</p>
  // Đổi số tiền hoặc nội dung thì ẩn QR cũ để không tải nhầm.
  const change = (apply: (value: string) => void) => (event: React.ChangeEvent<HTMLInputElement>) => { apply(event.target.value); setResult(undefined) }
  return <div className="stack">
    <div className="users-fields">
      <label>Số tiền trên QR (₫)<input type="number" min="1" step="1" placeholder="Không bắt buộc" value={amount} onChange={change(setAmount)}/></label>
      <label>Nội dung trên QR<input maxLength={50} placeholder="Không bắt buộc" value={memo} onChange={change(setMemo)}/></label>
    </div>
    {real && <label className="users-check"><input type="checkbox" checked={accepted} onChange={event => { setAccepted(event.target.checked); setResult(undefined) }}/>
      <span>STK này không phải STK mẫu. Nếu là STK thật, QR có thể dùng để <b>chuyển tiền thật</b> trong app ngân hàng. Tôi hiểu và muốn tạo QR.</span></label>}
    <div className="users-actions"><button type="button" disabled={request.busy || (real && !accepted)} onClick={create}>{request.busy ? 'Đang tạo…' : 'Tạo QR'}</button></div>
    {request.error && <p className="error" role="alert">{request.error}</p>}
    {result && <div className="user-qr"><img src={result.image} alt={'QR nhận tiền của ' + name} data-receive-qr={name} onDragStart={dragQr}/>
      <div><b>{name}</b><span>{result.data.bankName} · {result.data.accountNumber}</span>
        {result.data.amount && <span>{money(result.data.amount)}</span>}{result.data.memo && <span>{result.data.memo}</span>}
        <small>{result.data.isSample ? 'STK giả, chỉ dùng trong app này.' : 'Cẩn thận: có thể là STK thật.'}</small>
        <a href={result.image} download={'qr-nhan-tien.png'}>Tải ảnh QR</a></div></div>}
  </div>
}
