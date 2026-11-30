import { useEffect, useRef, useState } from 'react'
import { providerLabel } from '../lib/consent'
import type { AgentAnswer, AgentTurn } from '../lib/demo'
import type { WalletTab } from './PhoneHome'

/** Các câu đã hỏi và trả lời. `pending` là câu đang chờ. */
export function AgentTurns({ turns, pending, openBillTab }: { turns: AgentTurn[]; pending?: string; openBillTab: (tab: WalletTab) => void }) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight }, [turns.length, pending])
  if (!turns.length && !pending) return null
  return <div className="agent-turns stack" ref={list} tabIndex={0} role="group" aria-label="Trò chuyện với Pay Agent">
    {turns.map((turn, index) => <div className="stack" key={index}>
      <p className="bubble mine">{turn.text}</p>
      <Answer answer={turn.answer} latest={!pending && index === turns.length - 1} openBillTab={openBillTab}/>
    </div>)}
    {pending && <p className="bubble mine">{pending}</p>}
  </div>
}

function Answer({ answer, latest, openBillTab }: { answer: AgentAnswer; latest: boolean; openBillTab: (tab: WalletTab) => void }) {
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const { kind, reply, link, provider } = answer
  return <div className="card soft stack"><p className="agent-reply" role={latest ? 'status' : undefined}>{reply}</p>
    {provider !== 'rules' && <small>{kind === 'other' ? providerLabel(provider) + ' trả lời, có thể chưa chính xác.'
      : 'Hiểu yêu cầu bằng ' + providerLabel(provider) + '. Nội dung do app trả lời.'}</small>}
    {link && <><input aria-label="Link hóa đơn" readOnly value={link} onFocus={event => event.target.select()}/>
      <button onClick={async () => {
        try { await navigator.clipboard.writeText(link); setCopied(true) }
        catch { setError('Chọn đường dẫn trong ô để sao chép thủ công.') }
      }}>{copied ? 'Đã sao chép' : 'Sao chép'}</button></>}
    {error && <p role="alert" className="error">{error}</p>}
    {(kind === 'receivables' || kind === 'debts') && <button onClick={() => openBillTab(kind)}>Xem hóa đơn</button>}
  </div>
}
