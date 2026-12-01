import QRCode from 'qrcode'
import { expect, type Locator, type Page } from '@playwright/test'

// Mọi QR ở đây là dữ liệu giả, chỉ dùng để test.
const field = (tag: string, value: string) => tag + String(value.length).padStart(2, '0') + value
export function vietQr({ bank = '970436', number = '0000123456789', amount = '', memo = '', name = '', service = 'QRIBFTTA' } = {}) {
  const account = field('00', 'A000000727') + field('01', field('00', bank) + field('01', number)) + field('02', service)
  const body = '000201010211' + field('38', account) + '5303704' + (amount && field('54', amount)) + '5802VN' + (name && field('59', name)) +
    (memo && field('62', field('08', memo))) + '6304'
  let crc = 0xffff
  for (const byte of Buffer.from(body)) {
    crc ^= byte << 8
    for (let bit = 0; bit < 8; bit++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff
  }
  return body + crc.toString(16).toUpperCase().padStart(4, '0')
}
export const png = (text: string, options = {}) => QRCode.toBuffer(text, { width: 360, margin: 3, ...options })
export const upload = (buffer: Buffer, name = 'qr.png', mimeType = 'image/png') => ({ name, mimeType, buffer })
/** Biểu tượng bị lọc thành màu đen, nên nền phải trong suốt để không thành ô vuông đen. */
export async function expectClearIcon(drop: Locator) {
  const icon = drop.locator('.icon')
  await expect(icon).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(icon).toHaveCSS('width', '28px')
}

/** Giả thao tác kéo một file từ ngoài trình duyệt vào. */
export async function drag(target: Locator, types: string[], image: Buffer, type = 'image/png') {
  const data = await target.page().evaluateHandle(([base64, mime]) => {
    const transfer = new DataTransfer()
    transfer.items.add(new File([Uint8Array.from(atob(base64), char => char.charCodeAt(0))], 'qr', { type: mime }))
    return transfer
  }, [image.toString('base64'), type])
  for (const name of types) await target.dispatchEvent(name, { dataTransfer: data })
}
export const userToggles = (page: Page) => page.getByRole('group', { name: 'Bật máy người dùng' })
/** Bật hoặc tắt máy của một người. Tên có thể kèm số thông báo mới. */
export const toggleUser = (page: Page, name: string) =>
  userToggles(page).getByRole('button', { name: new RegExp('^' + name + '($|,)') }).click()
/** Mở một link bill bằng app Trình duyệt trong máy. */
export async function visitBill(page: Page, name: string, link: string) {
  const phone = page.getByRole('region', { name: 'Máy ' + name, exact: true })
  if (!await phone.isVisible()) await toggleUser(page, name)
  await phone.getByRole('button', { name: 'Về màn hình chính' }).click()
  await phone.getByRole('button', { name: 'Trình duyệt' }).click()
  await phone.getByRole('textbox', { name: 'Địa chỉ trang web' }).fill(link)
  await phone.getByRole('button', { name: 'Mở', exact: true }).click()
  return phone
}
/** Mở link rồi ghi nợ phần mang tên mình, để phần đó được gắn với tài khoản. */
export async function saveShare(page: Page, name: string, link: string) {
  const phone = await visitBill(page, name, link)
  await phone.getByRole('button', { name: new RegExp('^' + name + ' \\d') }).click()
  await phone.getByRole('button', { name: 'Ghi nợ', exact: true }).click()
  await expect(phone.locator('.debt-card').first()).toBeVisible()
  return phone
}
/** Bật máy một người và mở bản nháp bill mẫu. */
export async function openDraft(page: Page, name = 'Mai') {
  await toggleUser(page, name)
  const phone = page.getByRole('region', { name: 'Máy ' + name, exact: true })
  await phone.getByRole('button', { name: 'Pay Agent', exact: true }).click()
  await phone.getByRole('button', { name: 'Tạo bill', exact: true }).click()
  await phone.getByRole('button', { name: 'Nhập tay', exact: true }).click()
  await expect(phone.getByRole('button', { name: 'Xem cách chia' })).toBeVisible()
  return phone
}
/** Khai báo nhanh một người trong database của phiên đang mở. */
export async function addUser(page: Page, user: { name: string; balance?: number; bankName?: string; bankAccount?: string }) {
  await expect(userToggles(page).getByRole('button').first()).toBeVisible()
  expect(await page.evaluate(async body => {
    const { token } = JSON.parse(localStorage.getItem('pay-agent-session-v2')!)
    const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }
    return (await fetch('/api/v1/users', { method: 'POST', headers, body: JSON.stringify(body) })).status
  }, { balance: 0, ...user })).toBe(201)
}
/** Các mã QR vừa quét trong khay. Lệnh chuyển tiền luôn chờ bấm chọn một mã. */
export const scannedQrs = (device: Locator) => device.getByRole('group', { name: 'Mã QR vừa quét' }).getByRole('button')
export async function chooseQr(device: Locator) {
  await expect(device.getByRole('button', { name: 'Xác nhận chuyển' })).toHaveCount(0)
  await expect(scannedQrs(device)).toHaveCount(1)
  await scannedQrs(device).click()
}
