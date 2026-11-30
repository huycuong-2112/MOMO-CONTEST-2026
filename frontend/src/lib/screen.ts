/** Câu yêu cầu quét QR đang hiện. Câu có lệnh chuyển tiền, câu từ chối và câu hỏi cách dùng không tính. */
export function isScanRequest(text: string) {
  const original = text.normalize('NFC').toLowerCase()
  if (/(đừng|không|chưa|thôi)\s+(?:\S+\s+){0,2}(quét|đọc|tìm|scan|check)/.test(original)) return false
  const plain = original.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
  if (/\b(chuyen|thanh toan|tra|bank)\b/.test(plain.replace(/kiem tra/g, 'check')) || /\b(cach|lam sao|the nao)\b/.test(plain)) return false
  return (/\bqr\b/.test(plain) && /\b(quet|scan|doc|tim|check|kiem tra|nhan dien|thu)\b/.test(plain)) ||
    (/\b(quet|scan)\b/.test(plain) && /\b(ma|man hinh)\b/.test(plain)) || /^(quet|scan)(\s+(di|nhe|giup minh))?[.!]?$/.test(plain.trim())
}

/**
 * Vẽ lại các ảnh đang hiện trong màn hình máy, đúng vị trí và phần bị cắt, rồi trả về một ảnh.
 * Bỏ khay Pay Agent ra để khay không che mã. Không chụp chữ, và không lấy gì ngoài máy này.
 */
export async function captureScreen(screen: HTMLElement): Promise<File> {
  const area = screen.getBoundingClientRect()
  const scale = 3 // phóng to để mã nhỏ vẫn rõ
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(area.width * scale)
  canvas.height = Math.round(area.height * scale)
  const context = canvas.getContext('2d')
  if (!context || !canvas.width || !canvas.height) throw new Error('Không quét được màn hình trên trình duyệt này.')
  const clear = (box: DOMRect) => context.fillRect((box.left - area.left) * scale, (box.top - area.top) * scale, box.width * scale, box.height * scale)
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingEnabled = false
  for (const image of screen.querySelectorAll<HTMLImageElement>('img:not(.icon)')) {
    if (!image.complete || !image.naturalWidth || image.closest('.agent-sheet, .chat-bottom, dialog')) continue
    const box = image.getBoundingClientRect()
    if (box.width) context.drawImage(image, (box.left - area.left) * scale, (box.top - area.top) * scale, box.width * scale, box.height * scale)
  }
  // Các thanh này luôn nằm trên nội dung, nên phần mã nằm dưới chúng không được tính là đang hiện.
  for (const bar of screen.querySelectorAll('.app-header, .chat-bottom, .notice')) clear(bar.getBoundingClientRect())
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Không quét được màn hình trên trình duyệt này.')
  return new File([blob], 'screen.png', { type: 'image/png' })
}
