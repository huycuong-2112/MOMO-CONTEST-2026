import { useState } from 'react'
import { providerLabel } from '../lib/consent'
import { demoApi, money, type PreparedPayment } from '../lib/demo'
import { useDemoRequest } from './useDemoRequest'

/** Người nhận đã khớp với database hay chưa. Chỉ có khi chuyển tới tài khoản ngân hàng. */
export function RecipientNote({ transfer }: { transfer: PreparedPayment }) {
  if (transfer.recipientMatched) return <small>✓ Khớp với database demo, chưa xác minh với ngân hàng.</small>
  if (transfer.recipientVerified !== false) return null
  return <small className="error">Chưa xác minh tên người nhận. Không khớp với ai trong database demo nên không ai được cộng tiền.</small>
}

/** Ghi rõ khi câu lệnh được AI hiểu. Giao dịch vẫn do app kiểm tra. */
export function ProviderNote({ transfer: { provider } }: { transfer: PreparedPayment }) {
  if (!provider || provider === 'rules' || provider === 'code') return null
  return <small>Hiểu yêu cầu bằng {providerLabel(provider)}. Giao dịch do app kiểm tra.</small>
}

/** Thẻ kiểm tra rồi xác nhận, dùng chung cho quét QR và nhập tay. */
export function TransferCard({ account, transfer, again, reset, edit }: { account: string; transfer: PreparedPayment; again: string; reset: () => void; edit: () => void }) {
  const [paid, setPaid] = useState(false)
  const request = useDemoRequest()
  function confirm() {
    if (paid) return
    void request.run(signal => demoApi.confirmPayment(transfer, signal, account), () => setPaid(true))
  }
  return <>
    <div className="card soft receipt"><h4 className={paid ? 'success' : ''}>{paid ? '✓ Đã chuyển tiền' : 'Xác nhận chuyển khoản'}</h4>
      <p>Người nhận <b>{transfer.to}</b></p>
      {transfer.bankName && <><p>Ngân hàng <b>{transfer.bankName}</b></p><p>Số tài khoản/thẻ <b>{transfer.accountNumber}</b></p></>}
      <p>Số tiền <b>{money(transfer.amount)}</b></p><p>Nội dung <b>{transfer.memo}</b></p>
      <RecipientNote transfer={transfer}/>
      <small>Mô phỏng · Không chuyển tiền thật</small>
      {!paid && <button className="primary" disabled={request.busy} onClick={confirm}>{request.busy ? 'Đang chuyển…' : 'Xác nhận chuyển'}</button>}
    </div>
    {paid ? <button type="button" onClick={reset}>{again}</button>
      : <button type="button" disabled={request.busy} onClick={edit}>Sửa thông tin</button>}
    {request.error && <p className="error" role="alert">{request.error}</p>}
  </>
}
