import { useState } from 'react'
import { demoApi, money, sameName, type BillDraft } from '../lib/demo'
import { useDemoRequest } from './useDemoRequest'

export type BillActions = { account: string; others: string[]; edit: (draft: BillDraft) => void; open: (billId: string) => void }

/** Bản nháp bill trong chat. Bấm xác nhận thì bill mới được lưu. */
export function BillDraftCard({ draft, change, actions }: { draft: BillDraft; change: (draft: BillDraft) => void; actions: BillActions }) {
  const [copied, setCopied] = useState(false)
  const request = useDemoRequest()
  const { bill, key, status, link } = draft
  const added = bill.people.filter(person => !person.paid && !actions.others.some(name => sameName(name, person.name)))
  function create() {
    // Mã nằm trong bản nháp, nên gửi lại sau khi đóng khay hay mất mạng vẫn chỉ tạo một bill.
    void request.run(async signal => {
      const saved = await demoApi.createBill(bill, key, signal, actions.account)
      return { saved, link: await demoApi.link(saved.id, signal, actions.account) }
    }, result => change({ ...draft, bill: result.saved, status: 'created', link: result.link }))
  }
  async function copy() {
    try { await navigator.clipboard.writeText(link!); setCopied(true) }
    catch { request.setError('Chọn đường dẫn trong ô để sao chép thủ công.') }
  }
  return <section className="card bill-draft receipt stack" aria-label={'Bill ' + bill.title}>
    <h4 className={status === 'created' ? 'success' : ''}>{status === 'created' ? '✓ Đã tạo bill' : status === 'cancelled' ? 'Đã hủy bản nháp' : 'Bản nháp bill'}</h4>
    <p>Tên bill <b>{bill.title}</b></p><p>Tổng tiền <b>{money(bill.total)}</b></p><p>Người nhận <b>{bill.owner}</b></p>
    <ul>{bill.people.map(person => <li key={person.id}><span>{person.name}{person.paid && ' (bạn)'}</span><b>{money(person.amount)}</b></li>)}</ul>
    {!bill.people.some(person => person.paid) && <small>{bill.owner} (bạn) không chia, chỉ nhận tiền.</small>}
    {status === 'draft' && <>
      {added.length > 0 && <small className="error">Chưa có trong database, sẽ được thêm khi tạo bill: {added.map(person => person.name).join(', ')}. Hãy kiểm tra lại tên.</small>}
      <button type="button" className="primary" disabled={request.busy} onClick={create}>{request.busy ? 'Đang tạo…' : 'Xác nhận tạo bill'}</button>
      <button type="button" disabled={request.busy} onClick={() => actions.edit(draft)}>Sửa chi tiết</button>
      <button type="button" disabled={request.busy} onClick={() => change({ ...draft, status: 'cancelled' })}>Hủy</button></>}
    {status === 'created' && link && <><input aria-label="Link bill vừa tạo" readOnly value={link} onFocus={event => event.target.select()}/>
      <button type="button" onClick={() => void copy()}>{copied ? 'Đã sao chép' : 'Sao chép link'}</button>
      <button type="button" onClick={() => actions.open(bill.id)}>Xem bill</button></>}
    {request.error && <p className="error" role="alert">{request.error}</p>}
  </section>
}
