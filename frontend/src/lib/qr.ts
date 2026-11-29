import QRCode from 'qrcode'
import jsQR from 'jsqr'
import type { Payment } from './demo'

export async function qrImage(payment: Payment) {
  return QRCode.toDataURL(JSON.stringify(payment), { margin: 3, width: 256, color: { dark: '#19171a', light: '#ffffff' } })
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
  let value: Partial<Payment>
  try { value = JSON.parse(result.data) } catch { throw new Error('QR này không thuộc dữ liệu demo.') }
  if (!value || typeof value.to !== 'string' || typeof value.memo !== 'string' ||
    typeof value.ref !== 'string' || typeof value.amount !== 'number' || !Number.isSafeInteger(value.amount) || value.amount < 1) {
    throw new Error('QR này không thuộc dữ liệu demo.')
  }
  return { to: value.to, amount: value.amount, memo: value.memo, ref: value.ref }
}
