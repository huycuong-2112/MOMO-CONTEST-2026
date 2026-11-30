import { useEffect, useRef } from 'react'
import { onDataChange } from '../lib/api'

const interval = 3000

/** Tải khi `key` đổi, khi máy kia vừa thay đổi dữ liệu và mỗi 3 giây lúc tab đang mở. `key` rỗng thì tắt. */
export function useLiveData<T>(key: string, load: (signal: AbortSignal) => Promise<T>, apply: (value: T) => void, fail?: (message: string) => void) {
  const latest = useRef({ load, apply, fail })
  useEffect(() => { latest.current = { load, apply, fail } })
  useEffect(() => {
    if (!key) return
    let controller: AbortController | undefined
    let timer: number | undefined
    async function refresh() {
      window.clearTimeout(timer)
      // Hủy lượt trước để dữ liệu cũ không ghi đè dữ liệu mới.
      controller?.abort()
      const current = controller = new AbortController()
      if (document.visibilityState === 'visible') {
        try {
          const value = await latest.current.load(current.signal)
          if (!current.signal.aborted) latest.current.apply(value)
        } catch (error) {
          if (!current.signal.aborted) latest.current.fail?.(error instanceof Error ? error.message : 'Có lỗi xảy ra. Thử lại nhé.')
        }
      }
      if (!current.signal.aborted) timer = window.setTimeout(refresh, interval)
    }
    void refresh()
    const unsubscribe = onDataChange(refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller?.abort()
      window.clearTimeout(timer)
      unsubscribe()
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [key])
}
