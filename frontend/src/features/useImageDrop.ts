import { qrDragType, qrFile } from '../lib/qr'
import { useState, type ClipboardEvent, type DragEvent } from 'react'

/** Nhận ảnh được kéo thả (kể cả QR kéo từ máy khác trong trang) hoặc dán vào một vùng. Dán chữ vào ô nhập vẫn hoạt động bình thường. */
export function useImageDrop(load: (file: File) => void) {
  const [dragging, setDragging] = useState(false)
  const hasImage = (event: DragEvent) => event.dataTransfer.types.some(type => type === 'Files' || type === qrDragType)
  return {
    dragging,
    handlers: {
      onPaste(event: ClipboardEvent) {
        const file = Array.from(event.clipboardData.files).find(item => item.type.startsWith('image/'))
        if (file) { event.preventDefault(); load(file) }
      },
      onDragOver(event: DragEvent) {
        if (hasImage(event)) { event.preventDefault(); setDragging(true) }
      },
      onDragLeave(event: DragEvent) {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      },
      onDrop(event: DragEvent) {
        if (!hasImage(event)) return
        // Luôn chặn để trình duyệt không mở file và làm mất trang đang dùng.
        event.preventDefault()
        setDragging(false)
        // QR kéo từ máy khác được ưu tiên, vì trình duyệt có thể kèm thêm một file tạm.
        const file = qrFile(event.dataTransfer.getData(qrDragType)) ?? event.dataTransfer.files[0]
        if (file) load(file)
      },
    },
  }
}
