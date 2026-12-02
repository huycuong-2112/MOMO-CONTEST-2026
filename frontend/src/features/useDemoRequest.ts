import { useEffect, useRef, useState } from 'react'

export function useDemoRequest() {
  const current = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  function cancel() {
    current.current?.abort()
    current.current = null
  }
  // Cũng chạy khi máy bị ẩn, nên phải bỏ trạng thái đang tải.
  useEffect(() => () => { cancel(); setBusy(false) }, [])
  function clear() { cancel(); setBusy(false); setError('') }
  async function run<T>(request: (signal: AbortSignal) => Promise<T>, success: (value: T) => void, fail?: () => void) {
    if (current.current) return
    const controller = new AbortController()
    current.current = controller
    setError('')
    setBusy(true)
    try {
      const value = await request(controller.signal)
      if (!controller.signal.aborted) success(value)
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(reason instanceof Error ? reason.message : 'Có lỗi xảy ra. Thử lại nhé.')
        fail?.()
      }
    } finally {
      if (current.current === controller) { current.current = null; setBusy(false) }
    }
  }
  return { busy, error, setError, clear, run }
}
