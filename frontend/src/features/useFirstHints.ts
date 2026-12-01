import { useEffect, useRef, useState } from 'react'

const storageKey = 'pay-agent-hints-seen-v1'
let memory: string[] = []
/** Trình duyệt chặn localStorage thì chỉ nhớ tới khi tải lại trang. */
function readSeen(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    return Array.isArray(saved) ? [...memory, ...saved.filter((id): id is string => typeof id === 'string')] : memory
  } catch { return memory }
}
function remember(account: string) {
  const seen = readSeen()
  if (seen.includes(account)) return
  memory = [...memory, account]
  try { localStorage.setItem(storageKey, JSON.stringify([...new Set([...seen, account])].slice(-200))) } catch { /* Đã nhớ trong bộ nhớ. */ }
}

/**
 * Gợi ý chỉ hiện ở lần đầu mở khay Agent của một máy, tới khi có tin nhắn hoặc khay được đóng.
 * Bắt đầu lại tạo mã tài khoản mới cho mọi người, nên gợi ý hiện lại một lần.
 */
export function useFirstHints(account: string, open: boolean, started: boolean) {
  const [hidden, setHidden] = useState(() => readSeen().includes(account))
  const opened = useRef(false)
  useEffect(() => {
    // Nhớ ngay khi mở, để tải lại trang lúc khay đang mở cũng không hiện lại.
    if (open) { opened.current = true; remember(account) }
    else if (opened.current) setHidden(true)
    if (started) { remember(account); setHidden(true) }
  }, [account, open, started])
  return !hidden && !started
}
