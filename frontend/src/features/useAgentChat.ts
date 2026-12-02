import { useEffect, useRef, useState } from 'react'
import { demoApi, type AgentTurn } from '../lib/demo'

const maxTurns = 40
/** Bỏ qua lượt lưu bởi phiên bản khác có cấu trúc không dùng được. */
function isTurn(value: unknown): value is AgentTurn {
  const turn = value as Partial<AgentTurn> | null
  return typeof turn?.text === 'string' && typeof turn.answer?.reply === 'string' && typeof turn.answer.provider === 'string' &&
    (!turn.draft || (Array.isArray(turn.draft.bill?.people) && typeof turn.draft.key === 'string')) &&
    (!turn.receipt || typeof turn.receipt.amount === 'number')
}

/** Đoạn chat với Agent của một người, được lưu trong database để tải lại trang vẫn còn. */
export function useAgentChat(account: string) {
  const [turns, show] = useState<AgentTurn[]>([])
  const [error, setError] = useState('')
  const current = useRef<AgentTurn[]>([])
  const loaded = useRef(false)
  const saving = useRef(Promise.resolve())
  function save() {
    const snapshot = current.current
    // Lưu lần lượt, và chỉ lưu bản mới nhất, để bản cũ không ghi đè bản mới.
    saving.current = saving.current.then(async () => {
      if (snapshot !== current.current) return
      try { await demoApi.saveChat(snapshot, account); setError('') }
      catch { setError('Chưa lưu được đoạn chat. App sẽ lưu lại ở lượt sau.') }
    })
  }
  function setTurns(update: (items: AgentTurn[]) => AgentTurn[]) {
    current.current = update(current.current).slice(-maxTurns)
    show(current.current)
    // Chưa tải xong thì chưa lưu, để không ghi đè đoạn chat cũ.
    if (loaded.current) save()
  }
  useEffect(() => {
    if (loaded.current) return
    const controller = new AbortController()
    let timer: number | undefined
    async function load() {
      try {
        const saved = (await demoApi.loadChat(controller.signal, account)).filter(isTurn)
        if (controller.signal.aborted) return
        const added = current.current
        loaded.current = true
        current.current = [...saved, ...added].slice(-maxTurns)
        show(current.current)
        if (added.length) save()
      } catch { if (!controller.signal.aborted) timer = window.setTimeout(load, 3000) }
    }
    void load()
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [account])
  return { turns, setTurns, error }
}
