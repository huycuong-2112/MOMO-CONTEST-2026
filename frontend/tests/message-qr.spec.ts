import { expect, test, type Locator, type Page } from '@playwright/test'
import { png, toggleUser, upload, vietQr } from './helpers'

// Mọi QR ở đây là dữ liệu giả.
const phone = (page: Page, name: string) => page.getByRole('region', { name: 'Máy ' + name, exact: true })
const preview = (device: Locator) => device.getByRole('group', { name: 'Mã QR sắp gửi' })
async function setup(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Người dùng', exact: true }).click()
  await page.getByRole('button', { name: 'Điền dữ liệu mẫu' }).click()
  await expect(page.locator('.user-row')).toHaveCount(7)
  await page.getByRole('button', { name: 'Đóng Người dùng' }).click()
}
async function openChat(page: Page, name: string, other: string) {
  const device = phone(page, name)
  if (!await device.isVisible()) await toggleUser(page, name)
  await device.getByRole('button', { name: 'Về màn hình chính' }).click()
  await device.getByRole('button', { name: /^Tin nhắn/ }).click()
  await device.getByRole('button', { name: 'Tin nhắn mới' }).click()
  await device.getByRole('button', { name: other, exact: true }).click()
  await expect(device.getByRole('textbox', { name: 'Nhắn cho ' + other })).toBeVisible()
  return device
}
/** Giả thao tác kéo một file từ ngoài trình duyệt vào. */
async function drag(target: Locator, types: string[], image: Buffer) {
  const data = await target.page().evaluateHandle(base64 => {
    const transfer = new DataTransfer()
    transfer.items.add(new File([Uint8Array.from(atob(base64), char => char.charCodeAt(0))], 'qr.png', { type: 'image/png' }))
    return transfer
  }, image.toString('base64'))
  for (const type of types) await target.dispatchEvent(type, { dataTransfer: data })
}

test('a dropped QR is previewed, sent and paid by the other person', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await setup(page)
  const mai = await openChat(page, 'Mai', 'Lan')
  const lan = await openChat(page, 'Lan', 'Mai')
  const uploads: string[] = []
  page.on('request', request => { if (request.method() === 'POST') uploads.push(request.postData() ?? '') })
  const image = await png(vietQr({ bank: '970436', number: 'DEMO000001', amount: '85000' }))
  await drag(mai.locator('.chat-area'), ['dragover'], image)
  await expect(mai.getByText('Thả ảnh QR vào đây')).toBeVisible()
  await page.screenshot({ path: info.outputPath('drag.png'), animations: 'disabled' })
  await drag(mai.locator('.chat-area'), ['drop'], image)
  await expect(preview(mai)).toContainText('Vietcombank · DEMO000001 · 85.000 ₫')
  await expect(mai.getByRole('textbox', { name: 'Nhắn cho Lan' })).toBeFocused()
  await page.screenshot({ path: info.outputPath('preview.png'), animations: 'disabled' })
  await expect(lan.locator('.message-qr')).toHaveCount(0) // chưa bấm gửi
  await mai.getByRole('textbox', { name: 'Nhắn cho Lan' }).fill('Tiền cà phê')
  await mai.getByRole('button', { name: 'Gửi tin nhắn' }).click()
  await expect(preview(mai)).toHaveCount(0)
  await expect(mai.getByRole('button', { name: 'Chuyển tiền' })).toHaveCount(0) // không tự chuyển cho mình
  await expect(lan.getByAltText(/^Mã QR Vietcombank/)).toBeVisible()
  await expect(lan.getByText('Tiền cà phê')).toBeVisible()
  expect(uploads.join('')).not.toContain('iVBOR') // không gửi ảnh lên backend
  await page.mouse.move(0, 0)
  await page.screenshot({ path: info.outputPath('received.png'), animations: 'disabled' })

  await lan.getByRole('button', { name: /^Xem lớn/ }).click()
  await expect(page.getByRole('dialog', { name: /^Mã QR Vietcombank/ })).toBeVisible()
  await page.getByRole('button', { name: 'Đóng', exact: true }).click()
  await lan.getByRole('button', { name: 'Chuyển tiền' }).click()
  await expect(lan.locator('.receipt')).toContainText('Người nhận Mai')
  await expect(lan.getByRole('textbox', { name: 'Nhắn cho Mai' })).toBeHidden()
  await page.screenshot({ path: info.outputPath('pay.png'), animations: 'disabled' })
  await lan.getByRole('button', { name: 'Tiếp tục' }).click()
  await lan.getByRole('button', { name: 'Xác nhận chuyển' }).click()
  await expect(lan.locator('.receipt')).toContainText('✓ Đã chuyển tiền')
  await lan.getByRole('button', { name: 'Đóng', exact: true }).click()
  await expect(lan.getByRole('textbox', { name: 'Nhắn cho Mai' })).toBeVisible()
  await mai.getByRole('button', { name: 'Về màn hình chính' }).click()
  await expect(mai.locator('.launcher-profile')).toContainText('1.335.000 ₫')
})

test('a receive QR can be dragged straight from another phone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await setup(page)
  const mai = await openChat(page, 'Mai', 'Hùng')
  await toggleUser(page, 'Lan')
  const lan = phone(page, 'Lan')
  await lan.getByRole('button', { name: 'Pay Agent', exact: true }).click()
  await lan.getByRole('button', { name: 'Nhận tiền' }).click()
  await lan.getByAltText('QR nhận tiền của Lan').dragTo(mai.locator('.message-screen'))
  await expect(preview(mai)).toContainText('MB Bank · DEMO000002')
})

test('my receive QR, picked images and pasted images can be attached', async ({ page }) => {
  await setup(page)
  const mai = await openChat(page, 'Mai', 'Lan')
  await mai.getByRole('button', { name: 'Gửi QR nhận tiền của tôi' }).click()
  await expect(preview(mai)).toContainText('Vietcombank · DEMO000001')
  await expect(preview(mai).getByText(/STK thật/)).toHaveCount(0)
  await mai.getByRole('button', { name: 'Bỏ mã QR' }).click()
  await expect(mai.getByRole('button', { name: 'Gửi tin nhắn' })).toBeDisabled()
  await mai.getByLabel('Ảnh QR để gửi').setInputFiles(upload(await png(vietQr({ number: '0123456789' }))))
  await expect(preview(mai).getByText(/^Có thể là STK thật/)).toBeVisible()
  const image = (await png(JSON.stringify({ to: 'Linh', amount: 85000, memo: 'Cà phê', ref: 'ca-phe:lan' }))).toString('base64')
  await mai.getByRole('textbox', { name: 'Nhắn cho Lan' }).evaluate((element, base64) => {
    const data = new DataTransfer()
    data.items.add(new File([Uint8Array.from(atob(base64), char => char.charCodeAt(0))], 'qr.png', { type: 'image/png' }))
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, image)
  await expect(preview(mai)).toContainText('Linh · 85.000 ₫')
})

test('unsafe or unreadable images are refused and a lost reply is not duplicated', async ({ page }) => {
  await setup(page)
  const mai = await openChat(page, 'Mai', 'Lan')
  const area = mai.locator('.chat-area')
  for (const [text, message] of [['WIFI:S:nha;P:matkhau;;', 'QR Wi-Fi'], ['https://example.com', 'Liên kết'],
    [vietQr({ number: '9704160000001234', service: 'QRIBFTTC' }), 'Không gửi QR số thẻ']]) {
    await drag(area, ['drop'], await png(text))
    await expect(mai.getByRole('alert')).toContainText(message)
    await expect(preview(mai)).toHaveCount(0)
  }
  await mai.getByLabel('Ảnh QR để gửi').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('x') })
  await expect(mai.getByRole('alert')).toContainText('Chọn ảnh PNG')

  let calls = 0
  await page.route('**/me/conversations/*/messages', async route => {
    if (route.request().method() !== 'POST' || ++calls > 1) return route.continue()
    await route.fetch()
    await route.abort()
  })
  await drag(area, ['drop'], await png(vietQr({ number: 'DEMO000009' })))
  await expect(preview(mai)).toBeVisible()
  await mai.getByRole('button', { name: 'Gửi tin nhắn' }).click()
  await expect(mai.getByRole('alert')).toContainText('Không kết nối được máy chủ')
  await expect(preview(mai)).toBeVisible()
  await mai.getByRole('button', { name: 'Gửi tin nhắn' }).click()
  await expect(preview(mai)).toHaveCount(0)
  await expect(mai.locator('.message-qr')).toHaveCount(1)
})

test('a file dropped outside a drop area cannot replace the page', async ({ page }) => {
  await page.goto('/')
  const prevented = await page.evaluate(() => ['dragover', 'drop'].map(type => {
    const data = new DataTransfer()
    data.items.add(new File(['x'], 'x.png', { type: 'image/png' }))
    return !document.body.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }))
  }))
  expect(prevented).toEqual([true, true])
})

for (const width of [390, 320]) {
  test('QR messages fit ' + width + 'px', async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 })
    await setup(page)
    const mai = await openChat(page, 'Mai', 'Lan')
    const fits = () => mai.locator('.phone-screen').evaluate(element => element.scrollWidth - element.clientWidth)
    await drag(mai.locator('.chat-area'), ['drop'], await png(vietQr({ number: '1234567890123456789', amount: '85000' })))
    await expect(preview(mai)).toBeVisible()
    expect(await fits()).toBeLessThanOrEqual(0)
    await mai.screenshot({ path: info.outputPath('preview.png'), animations: 'disabled' })
    await mai.getByRole('button', { name: 'Gửi tin nhắn' }).click()
    await expect(mai.locator('.message-qr img').first()).toBeInViewport()
    expect(await fits()).toBeLessThanOrEqual(0)
    await mai.screenshot({ path: info.outputPath('sent.png'), animations: 'disabled' })
  })
}

// ---- Bong bóng Pay Agent trong cuộc trò chuyện
async function sendQr(device: Locator, payload: string) {
  const count = await device.locator('.message-qr').count()
  await device.getByLabel('Ảnh QR để gửi').setInputFiles(upload(await png(payload)))
  await expect(preview(device)).toBeVisible()
  await device.getByRole('button', { name: 'Gửi tin nhắn' }).click()
  await expect(device.locator('.message-qr')).toHaveCount(count + 1)
}
async function say(device: Locator, text: string) {
  await device.getByRole('textbox', { name: 'Nhắn Pay Agent' }).fill(text)
  await device.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
}
const bubble = (device: Locator) => device.getByRole('button', { name: 'Mở Pay Agent' })
const lanQr = (amount = '') => vietQr({ bank: '970422', number: 'DEMO000002', amount })

test('the chat bubble reads the visible QR, can cancel, and pays after confirmation', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await setup(page)
  const lan = await openChat(page, 'Lan', 'Mai')
  const mai = await openChat(page, 'Mai', 'Lan')
  await sendQr(lan, lanQr('20000'))
  await expect(mai.locator('.message-qr img').first()).toBeVisible()
  await expect(bubble(mai)).toBeInViewport()
  await expect(bubble(lan)).toBeInViewport()
  await page.mouse.move(0, 0)
  await page.screenshot({ path: info.outputPath('bubble.png'), animations: 'disabled' })
  await bubble(mai).click()
  await expect(mai.getByText(/^Mình thấy mã QR: MB Bank · DEMO000002 · 20\.000 ₫/)).toBeVisible()
  await expect(mai.getByRole('textbox', { name: 'Nhắn cho Lan' })).toBeHidden()
  await say(mai, 'Chuyển 30k')
  await expect(mai.getByRole('alert')).toContainText('QR ghi 20.000 ₫')
  await mai.getByRole('button', { name: 'Dùng câu mẫu' }).click()
  await mai.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
  const card = mai.locator('.receipt')
  await expect(card).toContainText('Người nhận Lan')
  await expect(card).toContainText('MB Bank')
  await expect(card).toContainText('DEMO000002')
  await expect(card).toContainText('✓ Khớp với database demo')
  await page.screenshot({ path: info.outputPath('card.png'), animations: 'disabled' })
  await card.getByRole('button', { name: 'Hủy' }).click()
  await expect(card).toHaveCount(0)
  await expect(mai.getByText('Đã hủy thẻ này. Chưa có tiền nào được chuyển.')).toBeVisible()
  await say(mai, 'Chuyển tiền')
  await card.getByRole('button', { name: 'Xác nhận chuyển' }).click()
  await expect(card).toContainText('✓ Đã chuyển tiền')
  await mai.getByRole('button', { name: 'Đóng Pay Agent' }).click()
  await expect(mai.getByRole('textbox', { name: 'Nhắn cho Lan' })).toBeVisible() // vẫn ở đúng cuộc trò chuyện
  await bubble(mai).click()
  await expect(card).toHaveCount(0) // mở lại thì không còn thẻ cũ
  await mai.getByRole('button', { name: 'Về màn hình chính' }).click()
  await expect(mai.locator('.launcher-profile')).toContainText('1.230.000 ₫')

  // Người gửi cũng thấy bong bóng, nhưng không tự chuyển cho mình được.
  await bubble(lan).click()
  await say(lan, 'Chuyển tiền')
  await expect(lan.getByRole('alert')).toContainText('Đây là tài khoản của bạn')
})

test('the agent asks for a missing amount and accepts a refusal', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await setup(page)
  const mai = await openChat(page, 'Mai', 'Lan')
  await sendQr(mai, lanQr())
  await bubble(mai).click()
  const question = mai.getByText('QR này chưa có số tiền. Bạn muốn chuyển bao nhiêu?')
  await say(mai, 'Chuyển tiền')
  await expect(question).toBeVisible()
  await expect(mai.locator('.receipt')).toHaveCount(0)
  await say(mai, 'thôi không chuyển 50k nữa')
  await expect(mai.getByRole('alert')).toContainText('Nhập yêu cầu chuyển tiền')
  await expect(mai.locator('.receipt')).toHaveCount(0)
  await say(mai, 'Chuyển tiền')
  await expect(question).toHaveCount(2)
  await say(mai, '50000')
  await expect(mai.locator('.receipt')).toContainText('50.000 ₫')
})

test('with two visible QRs the agent waits for a choice', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await setup(page)
  const mai = await openChat(page, 'Mai', 'Lan')
  await sendQr(mai, lanQr('20000'))
  await sendQr(mai, vietQr({ bank: '970407', number: 'DEMO000003', amount: '30000' }))
  await mai.locator('.message-qr img').first().scrollIntoViewIfNeeded()
  await bubble(mai).click()
  const choices = mai.getByRole('group', { name: 'Chọn mã QR trên màn hình' })
  await expect(choices.getByRole('button')).toHaveText([/DEMO000002/, /DEMO000003/])
  await say(mai, 'Chuyển tiền')
  await expect(mai.getByText('Mình thấy 2 mã QR trên màn hình. Bạn muốn dùng mã nào?')).toBeVisible()
  await expect(mai.locator('.receipt')).toHaveCount(0)
  await mai.screenshot({ path: info.outputPath('choice.png'), animations: 'disabled' })
  await choices.getByRole('button', { name: /DEMO000003/ }).click()
  await expect(mai.locator('.receipt')).toContainText('Người nhận Hùng')
  await expect(mai.locator('.receipt')).toContainText('30.000 ₫')
})

test('a QR scrolled out of view is ignored and the bubble still opens a chat', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await setup(page)
  const mai = await openChat(page, 'Mai', 'Lan')
  await bubble(mai).click() // chưa có QR
  await expect(mai.getByText('Chào bạn, mình có thể giúp gì?')).toBeVisible()
  await expect(mai.getByRole('textbox', { name: 'Nhắn cho Lan' })).toBeHidden()
  await mai.getByRole('button', { name: 'Đóng Pay Agent' }).click()
  await sendQr(mai, lanQr('20000'))
  await expect(mai.locator('.message-qr img').first()).toBeInViewport()
  await mai.screenshot({ path: info.outputPath('bubble.png'), animations: 'disabled' })
  for (let number = 1; number <= 10; number++) {
    await mai.getByRole('textbox', { name: 'Nhắn cho Lan' }).fill('Tin ' + number)
    await mai.getByRole('button', { name: 'Gửi tin nhắn' }).click()
    await expect(mai.getByText('Tin ' + number, { exact: true })).toBeVisible()
  }
  await expect(mai.locator('.message-qr img').first()).not.toBeInViewport()
  await expect(bubble(mai)).toBeInViewport()
  // Bong bóng không che tin cuối.
  const last = (await mai.locator('.chat-bubble').last().boundingBox())!
  expect(last.y + last.height).toBeLessThanOrEqual((await bubble(mai).boundingBox())!.y + 1)
  await bubble(mai).click()
  await expect(mai.getByText('Chào bạn, mình có thể giúp gì?')).toBeVisible()
})
