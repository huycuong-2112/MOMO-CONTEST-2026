import QRCode from 'qrcode'
import jsQR from 'jsqr'
import type { Payment } from './demo'

export async function qrImage(payment: Payment) {
  return QRCode.toDataURL(JSON.stringify(payment), { margin: 3, width: 256, color: { dark: '#19171a', light: '#ffffff' } })
}
/** Vẽ QR từ nội dung có sẵn, ví dụ VietQR. */
export function qrText(text: string) {
  return QRCode.toDataURL(text, { margin: 4, width: 480 })
}
export async function readQr(image: HTMLImageElement): Promise<Payment> {
  if (!image.complete || !image.naturalWidth) await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Không thể đọc ảnh QR trong trình duyệt này.')
  context.drawImage(image, 0, 0)
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
  const result = jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'dontInvert' })
  if (!result) throw new Error('Không tìm thấy QR trên màn hình.')
  const payment = parseDemoQr(result.data)
  if (!payment) throw new Error('QR này không thuộc dữ liệu demo.')
  return payment
}
/** Đọc QR do app tạo. QR khác trả undefined. */
export function parseDemoQr(text: string): Payment | undefined {
  let value: Partial<Payment> | null
  try { value = JSON.parse(text) } catch { return }
  if (!value || typeof value.to !== 'string' || typeof value.memo !== 'string' ||
    typeof value.ref !== 'string' || typeof value.amount !== 'number' || !Number.isSafeInteger(value.amount) || value.amount < 1) {
    return
  }
  return { to: value.to, amount: value.amount, memo: value.memo, ref: value.ref }
}

/** Kiểu dữ liệu riêng để kéo QR từ máy này sang máy khác trong cùng trang. */
export const qrDragType = 'application/x-pay-agent-qr'
export function dragQr(event: React.DragEvent<HTMLImageElement>) {
  event.dataTransfer.setData(qrDragType, event.currentTarget.src)
  event.dataTransfer.effectAllowed = 'copy'
}
/** Đổi ảnh QR do app vẽ thành file. Chỉ nhận ảnh nằm sẵn trong trang, không tải gì từ mạng. */
export function qrFile(src: string): File | undefined {
  const prefix = 'data:image/png;base64,'
  if (!src.startsWith(prefix)) return
  try { return new File([Uint8Array.from(atob(src.slice(prefix.length)), char => char.charCodeAt(0))], 'qr.png', { type: 'image/png' }) }
  catch { return }
}

const maxFileSize = 10 * 1024 * 1024
const maxPixels = 50_000_000
const maxCodes = 5
type Area = [x: number, y: number, width: number, height: number]

/** Tìm mọi QR trong một vùng ảnh. jsQR chỉ trả một mã mỗi lần, nên tô trắng mã vừa đọc rồi tìm tiếp. */
function scan({ data, width, height }: ImageData, found: Set<string>) {
  for (let count = 0; count < maxCodes; count++) {
    const result = jsQR(data, width, height, { inversionAttempts: 'attemptBoth' })
    if (!result) return
    if (result.data) found.add(result.data)
    const { topLeftCorner, topRightCorner, bottomLeftCorner, bottomRightCorner } = result.location
    const corners = [topLeftCorner, topRightCorner, bottomLeftCorner, bottomRightCorner]
    const left = Math.max(0, Math.floor(Math.min(...corners.map(corner => corner.x))))
    const right = Math.min(width, Math.ceil(Math.max(...corners.map(corner => corner.x))))
    const top = Math.max(0, Math.floor(Math.min(...corners.map(corner => corner.y))))
    const bottom = Math.min(height, Math.ceil(Math.max(...corners.map(corner => corner.y))))
    for (let y = top; y < bottom; y++) data.fill(255, (y * width + left) * 4, (y * width + right) * 4)
  }
}
/** Đọc QR ngay trong trình duyệt. Ảnh không được gửi đi hay lưu lại, chỉ giữ ảnh nhỏ trong bộ nhớ để xem trước. */
export async function readQrFile(file: File, signal: AbortSignal): Promise<{ codes: string[]; preview: string }> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Chọn ảnh PNG, JPG hoặc WebP.')
  if (file.size > maxFileSize) throw new Error('Ảnh lớn hơn 10 MB. Hãy chọn ảnh nhỏ hơn.')
  let image: ImageBitmap
  try { image = await createImageBitmap(file) } catch { throw new Error('Không mở được ảnh này. Hãy thử ảnh khác.') }
  try {
    signal.throwIfAborted()
    if (image.width * image.height > maxPixels) throw new Error('Kích thước ảnh quá lớn. Hãy cắt gần mã QR rồi thử lại.')
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('Không thể đọc ảnh QR trong trình duyệt này.')
    /** Vẽ một vùng (theo tỉ lệ 0–1) trên nền trắng và chừa viền, vì QR cần khoảng trắng xung quanh. */
    const draw = (size: number, [x, y, w, h]: Area = [0, 0, 1, 1], margin = 24) => {
      const width = image.width * w
      const height = image.height * h
      const scale = Math.min(size / Math.max(width, height), 3)
      canvas.width = Math.max(1, Math.round(width * scale)) + margin * 2
      canvas.height = Math.max(1, Math.round(height * scale)) + margin * 2
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, image.width * x, image.height * y, width, height, margin, margin, canvas.width - margin * 2, canvas.height - margin * 2)
    }
    draw(160, undefined, 0)
    const preview = canvas.toDataURL('image/png')
    const found = new Set<string>()
    // Quét cả ảnh ở vài kích thước, rồi quét từng phần để không bỏ sót khi ảnh có nhiều mã hoặc mã nhỏ.
    const areas: [number, Area?][] = [[1200], [600],
      ...[[0, 0, .6, 1], [.4, 0, .6, 1], [0, 0, 1, .6], [0, .4, 1, .6], [0, 0, .6, .6], [.4, 0, .6, .6], [0, .4, .6, .6], [.4, .4, .6, .6]]
        .map((area): [number, Area] => [900, area as Area])]
    for (const [size, area] of areas) {
      await new Promise(resolve => setTimeout(resolve))
      signal.throwIfAborted()
      draw(size, area)
      scan(context.getImageData(0, 0, canvas.width, canvas.height), found)
    }
    return { codes: [...found].slice(0, maxCodes), preview }
  } finally { image.close() }
}
