import { useEffect, useRef, useState } from 'react'
import { providerLabel } from '../lib/consent'
import { money, type AgentAnswer, type AgentTurn, type Receipt } from '../lib/demo'
import { BillDraftCard, type BillActions } from './BillDraftCard'
import type { WalletTab } from './PhoneHome'
import { ShareLine } from './TransferCard'

/** Các câu đã hỏi và trả lời. `pending` là câu đang chờ. */
export function AgentTurns({ turns, pending, change, bills, openBillTab }: { turns: AgentTurn[]; pending?: string; change: (turns: (items: AgentTurn[]) => AgentTurn[]) => void; bills: BillActions; openBillTab: (tab: WalletTab) => void }) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight }, [turns.length, pending])
  if (!turns.length && !pending) return null
  return <div className="agent-turns stack" ref={list} tabIndex={0} role="group" aria-label="Trò chuyện với Pay Agent">
    {turns.map((turn, index) => <div className="stack" key={index}>
      <p className="bubble mine">{turn.text}</p>
      <Answer answer={turn.answer} latest={!pending && index === turns.length - 1} openBillTab={openBillTab}/>
      {turn.receipt && <ReceiptCard receipt={turn.receipt}/>}
      {turn.draft && <BillDraftCard draft={turn.draft} actions={bills}
        change={draft => change(items => items.map((item, position) => position === index ? { ...item, draft } : item))}/>}
    </div>)}
    {pending && <p className="bubble mine">{pending}</p>}
  </div>
}

function ReceiptCard({ receipt }: { receipt: Receipt }) {
  return <div className="card soft receipt"><h4 className="success">✓ Đã chuyển tiền</h4>
    <p>Người nhận <b>{receipt.to}</b></p><ShareLine transfer={receipt}/>
    {receipt.bankName && <><p>Ngân hàng <b>{receipt.bankName}</b></p><p>Số tài khoản <b>{receipt.accountNumber}</b></p></>}
    <p>Số tiền <b>{money(receipt.amount)}</b></p><p>Nội dung <b>{receipt.memo}</b></p>
    <small>Mã giao dịch: {receipt.transactionId}</small><small>Mô phỏng</small></div>
}

function Answer({ answer, latest, openBillTab }: { answer: AgentAnswer; latest: boolean; openBillTab: (tab: WalletTab) => void }) {
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const { kind, topic, reply, link, provider, aiWritten, data } = answer
  return <div className="card soft stack"><p className="agent-reply" role={latest ? 'status' : undefined}>{reply}</p>
    {provider !== 'rules' && <small>{/* Chỉ còn ở đoạn chat lưu từ bản cũ, khi AI còn tự viết câu trả lời. */}
      {aiWritten ? providerLabel(provider) + ' viết từ dữ liệu trong app, có thể chưa chính xác.'
      : kind === 'other' && !topic ? 'Câu cũ do ' + providerLabel(provider) + ' viết, có thể chưa chính xác.'
      : kind === 'create_bill' ? 'Hiểu yêu cầu bằng ' + providerLabel(provider) + '. Hãy kiểm tra kỹ tên và số tiền.'
      : 'Hiểu yêu cầu bằng ' + providerLabel(provider) + '. Nội dung do app trả lời.'}</small>}
    {aiWritten && data && <details className="agent-data"><summary>Xem số liệu từ app</summary><p className="agent-source">{data}</p></details>}
    {link && <><input aria-label="Link hóa đơn" readOnly value={link} onFocus={event => event.target.select()}/>
      <button onClick={async () => {
        try { await navigator.clipboard.writeText(link); setCopied(true) }
        catch { setError('Chọn đường dẫn trong ô để sao chép thủ công.') }
      }}>{copied ? 'Đã sao chép' : 'Sao chép'}</button></>}
    {error && <p role="alert" className="error">{error}</p>}
    {(kind === 'receivables' || kind === 'debts') && <button onClick={() => openBillTab(kind)}>Xem hóa đơn</button>}
  </div>
}
