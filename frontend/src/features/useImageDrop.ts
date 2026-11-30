import { useState, type ClipboardEvent, type DragEvent } from 'react'

/** Nhận ảnh được kéo thả hoặc dán vào một vùng. Dán chữ vào ô nhập vẫn hoạt động bình thường. */
export function useImageDrop(load: (file: File) => void) {
  const [dragging, setDragging] = useState(false)
  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files')
  return {
    dragging,
    handlers: {
      onPaste(event: ClipboardEvent) {
        const file = Array.from(event.clipboardData.files).find(item => item.type.startsWith('image/'))
        if (file) { event.preventDefault(); load(file) }
      },
      onDragOver(event: DragEvent) {
        if (hasFiles(event)) { event.preventDefault(); setDragging(true) }
      },
      onDragLeave(event: DragEvent) {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      },
      onDrop(event: DragEvent) {
        if (!hasFiles(event)) return
        // Luôn chặn để trình duyệt không mở file và làm mất trang đang dùng.
        event.preventDefault()
        setDragging(false)
        const file = event.dataTransfer.files[0]
        if (file) load(file)
      },
    },
  }
}
