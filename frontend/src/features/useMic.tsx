import { useEffect, useRef, useState } from 'react'
import { Icon } from '../components/ui'
import { listen, type MicState } from '../lib/speech'

/** Mic của một máy. Ẩn máy hoặc rời màn hình thì tắt mic và bỏ đoạn đang ghi. */
export function useMic(account: string, text: (value: string) => void, error: (message: string) => void) {
  const [state, setState] = useState<MicState>('idle')
  const current = useRef<ReturnType<typeof listen> | null>(null)
  const latest = useRef({ text, error })
  useEffect(() => { latest.current = { text, error } })
  function cancel() { current.current?.cancel(); current.current = null; setState('idle') }
  useEffect(() => cancel, [])
  function toggle() {
    if (state === 'listening') return current.current?.stop()
    if (state !== 'idle') return
    error('')
    current.current?.cancel()
    current.current = listen(account, {
      state: setState, text: value => latest.current.text(value), error: message => latest.current.error(message),
    })
  }
  return { state, toggle, cancel }
}
export type Mic = ReturnType<typeof useMic>

export function MicButton({ mic, disabled }: { mic: Mic; disabled?: boolean }) {
  const listening = mic.state === 'listening'
  return <button type="button" className="icon-button" aria-label={listening ? 'Xong ghi âm' : 'Nói với Pay Agent'}
    disabled={disabled || mic.state === 'starting' || mic.state === 'working'} onClick={mic.toggle}>{listening ? 'Xong' : <Icon name="mic"/>}</button>
}
const notes: Record<MicState, string> = {
  idle: '', starting: 'Đang mở mic…', listening: 'Đang nghe… Bấm Xong khi nói xong (tối đa 30 giây).',
  working: 'Đang chuyển giọng nói thành chữ…',
}
export function MicNote({ mic }: { mic: Mic }) {
  return notes[mic.state] ? <small role="status" className="mic-note">{notes[mic.state]}</small> : null
}
