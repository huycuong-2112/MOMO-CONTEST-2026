import { expect, test, type Locator, type Page } from '@playwright/test'
import { chooseQr, drag, png, scannedQrs, toggleUser, vietQr } from './helpers'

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

test('the chat box only has a send button, and dropped or pasted images can be attached', async ({ page }, info) => {
  await setup(page)
  const mai = await openChat(page, 'Mai', 'Lan')
  const compose = mai.locator('.thread-compose:visible')
  await expect(compose.getByRole('button')).toHaveCount(1)
  await expect(compose.getByRole('button', { name: 'Gửi tin nhắn' })).toBeVisible()
  await expect(compose.locator('input')).toHaveCount(1)
  await mai.screenshot({ path: info.outputPath('compose.png'), animations: 'disabled' })
  const area = mai.locator('.chat-area:visible')
  await drag(area, ['drop'], await png(vietQr({ bank: '970436', number: 'DEMO000001' })))
  await expect(preview(mai)).toContainText('Vietcombank · DEMO000001')
  await expect(preview(mai).getByText(/STK thật/)).toHaveCount(0)
  await mai.getByRole('button', { name: 'Bỏ mã QR' }).click()
  await expect(mai.getByRole('button', { name: 'Gửi tin nhắn' })).toBeDisabled()
  await drag(area, ['drop'], await png(vietQr({ number: '0123456789' })))
  await expect(preview(mai).getByText(/^Có thể là STK thật/)).toBeVisible()
  const image = (await png(JSON.stringify({ to: 'Linh', amount: 85000, memo: 'Cà phê', ref: 'ca-phe:lan' }))).toString('base64')
  await mai.getByRole('textbox', { name: 'Nhắn cho Lan' }).evaluate((element, base64) => {
    const data = new DataTransfer()
    data.items.add(new File([Uint8Array.from(atob(base64), char => char.charCodeAt(0))], 'qr.png', { type: 'image/png' }))
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, image)
  await expect(preview(mai)).toContainText('Linh · 85.000 ₫')
  // Đoạn chat mẫu với Linh cũng chỉ có nút gửi.
  await mai.getByRole('button', { name: 'Quay lại' }).click()
  await mai.getByRole('button', { name: 'Linh', exact: true }).click()
  await expect(compose.getByRole('button')).toHaveCount(1)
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
  await drag(area, ['drop'], Buffer.from('x'), 'text/plain')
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
  await drag(device.locator('.chat-area:visible'), ['drop'], await png(payload))
  await expect(preview(device)).toBeVisible()
  await device.getByRole('button', { name: 'Gửi tin nhắn' }).click()
  await expect(device.locator('.message-qr')).toHaveCount(count + 1)
}
async function say(device: Locator, text: string) {
  await device.getByRole('textbox', { name: 'Nhắn Pay Agent' }).fill(text)
  await device.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
}
const bubble = (device: Locator) => device.getByRole('button', { name: 'Mở Pay Agent' })
const seen = (device: Locator) => device.getByRole('group', { name: 'Mã QR vừa quét' })
const scanText = 'Quét mã QR trên màn hình'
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
  await expect(seen(mai)).toHaveCount(0) // chưa yêu cầu thì chưa quét
  await expect(mai.getByRole('textbox', { name: 'Nhắn cho Lan' })).toBeHidden()
  await say(mai, 'Chuyển 30k')
  await chooseQr(mai)
  await expect(mai.locator('.agent-reply').last()).toContainText('QR ghi 20.000 ₫')
  await say(mai, 'Chuyển tiền theo mã QR này')
  await expect(mai.locator('.agent-reply').last()).toContainText('Mình thấy 1 mã QR trên màn hình')
  await chooseQr(mai)
  const card = mai.locator('.receipt')
  await expect(card).toContainText('Người nhận Lan')
  await expect(card).toContainText('MB Bank')
  await expect(card).toContainText('DEMO000002')
  await expect(card).toContainText('✓ Khớp với database demo')
  await page.screenshot({ path: info.outputPath('card.png'), animations: 'disabled' })
  await card.getByRole('button', { name: 'Hủy' }).click()
  await expect(card).toHaveCount(0)
  await expect(mai.getByText('Đã hủy thẻ này. Chưa có tiền nào được chuyển.')).toBeVisible()
  await scannedQrs(mai).click() // mã vẫn còn trong khay, bấm lại được
  await card.getByRole('button', { name: 'Xác nhận chuyển' }).click()
  await expect(card).toContainText('✓ Đã chuyển tiền')
  await mai.getByRole('button', { name: 'Đóng Pay Agent' }).click()
  await expect(mai.getByRole('textbox', { name: 'Nhắn cho Lan' })).toBeVisible() // vẫn ở đúng cuộc trò chuyện
  await bubble(mai).click()
  await expect(card).toHaveCount(1) // biên lai vẫn còn trong đoạn chat
  await expect(mai.getByRole('button', { name: 'Xác nhận chuyển' })).toHaveCount(0)
  await mai.getByRole('button', { name: 'Về màn hình chính' }).click()
  await expect(mai.locator('.launcher-profile')).toContainText('1.230.000 ₫')

  // Người gửi cũng thấy bong bóng, nhưng không tự chuyển cho mình được.
  await bubble(lan).click()
  await say(lan, 'Chuyển tiền')
  await chooseQr(lan)
  await expect(lan.locator('.agent-reply').last()).toContainText('Đây là tài khoản của bạn')
})

test('the agent asks for a missing amount and accepts a refusal', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await setup(page)
  const mai = await openChat(page, 'Mai', 'Lan')
  await sendQr(mai, lanQr())
  await bubble(mai).click()
  const question = mai.getByText('QR này chưa có số tiền. Bạn muốn chuyển bao nhiêu?')
  await say(mai, 'Chuyển tiền')
  await chooseQr(mai)
  await expect(question).toBeVisible()
  await expect(mai.locator('.receipt')).toHaveCount(0)
  await say(mai, 'thôi không chuyển 50k nữa')
  await expect(mai.locator('.agent-reply').last()).toContainText('không tạo bill hay giao dịch nào')
  await expect(mai.locator('.receipt')).toHaveCount(0)
  await say(mai, 'Chuyển tiền')
  await expect(mai.locator('.agent-reply').last()).toContainText('Mình thấy 1 mã QR trên màn hình')
  await chooseQr(mai)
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
  const choices = seen(mai)
  await say(mai, 'Chuyển tiền')
  await expect(choices.getByRole('button')).toHaveCount(2)
  await expect(mai.getByText('Mình thấy 2 mã QR trên màn hình. Bấm vào mã bạn muốn dùng.')).toBeVisible()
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
  await expect(mai.getByText(/^Chào bạn, mình có thể giúp gì\?/)).toBeVisible()
  await expect(seen(mai)).toHaveCount(0)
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
  await say(mai, scanText)
  await expect(mai.locator('.agent-reply')).toContainText('không thấy mã QR chuyển tiền')
  await expect(seen(mai)).toHaveCount(0)
})

async function openPair(page: Page) {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await setup(page)
  return { mai: await openChat(page, 'Mai', 'Lan'), lan: await openChat(page, 'Lan', 'Mai') }
}
const maiQr = (amount = '20000') => vietQr({ bank: '970436', number: 'DEMO000001', amount })
const hungQr = vietQr({ bank: '970407', number: 'DEMO000003', amount: '30000' })

for (const way of ['câu nhập tay', 'nút có sẵn']) {
  test('tray opened first, QR sent later, then scanned by ' + way, async ({ page }, info) => {
    const { mai, lan } = await openPair(page)
    await bubble(lan).click()
    await sendQr(mai, maiQr())
    await expect(lan.locator('.message-qr-image img')).toHaveCount(1)
    // Mã chỉ được quét khi có yêu cầu.
    await page.waitForTimeout(700)
    await expect(seen(lan)).toHaveCount(0)
    const aiCalls: string[] = []
    page.on('request', request => { if (!request.url().endsWith('/agent/chat') && /\/(agent|payments\/(prepare|external|request))/.test(request.url())) aiCalls.push(request.url()) })
    if (way === 'câu nhập tay') await say(lan, 'quét mã QR trên màn hình')
    else await lan.getByRole('button', { name: scanText }).click()
    await expect(lan.locator('.agent-reply')).toContainText('Mình đã quét màn hình và thấy 1 mã QR')
    await expect(seen(lan).getByRole('button')).toHaveText(['Vietcombank · DEMO000001 · 20.000 ₫'])
    await expect(lan.locator('.receipt')).toHaveCount(0) // chỉ quét, chưa tạo thẻ
    // Câu nhập được hiểu trước bằng một lần gọi. Bấm nút thì đã rõ yêu cầu nên không cần gọi.
    expect(aiCalls.map(url => new URL(url).pathname)).toEqual(way === 'câu nhập tay' ? ['/api/v1/agent/messages'] : [])
    await page.mouse.move(0, 0)
    await page.screenshot({ path: info.outputPath('scanned.png'), animations: 'disabled' })
    if (way === 'câu nhập tay') {
      await say(lan, 'Chuyển tiền') // đã quét rồi vẫn phải bấm chọn mã
      await expect(lan.locator('.agent-reply').last()).toContainText('Mình thấy 1 mã QR trên màn hình')
    }
    await chooseQr(lan)
    await lan.getByRole('button', { name: 'Xác nhận chuyển' }).click()
    await expect(lan.locator('.receipt')).toContainText('✓ Đã chuyển tiền')
  })
}

test('a QR fully behind the tray is scanned', async ({ page }, info) => {
  const { mai, lan } = await openPair(page)
  for (let number = 1; number <= 3; number++) {
    await mai.getByRole('textbox', { name: 'Nhắn cho Lan' }).fill('Tin ' + number)
    await mai.getByRole('button', { name: 'Gửi tin nhắn' }).click()
    await expect(lan.getByText('Tin ' + number, { exact: true })).toBeVisible()
  }
  await sendQr(mai, maiQr())
  const code = lan.locator('.message-qr-image img')
  await expect(code).toBeVisible()
  const before = (await code.boundingBox())!
  await bubble(lan).click()
  const after = (await code.boundingBox())!
  expect(Math.abs(after.y - before.y)).toBeLessThan(2) // mở khay không làm nội dung xê dịch
  const tray = (await lan.locator('.agent-sheet').boundingBox())!
  expect(after.y + after.height).toBeGreaterThan(tray.y + 20)
  await say(lan, scanText)
  await expect(seen(lan).getByRole('button')).toHaveText([/DEMO000001/])
  await page.mouse.move(0, 0)
  await page.screenshot({ path: info.outputPath('covered.png'), animations: 'disabled' })
})

test('each scan uses only what is displayed at that moment', async ({ page }) => {
  const { mai, lan } = await openPair(page)
  await sendQr(mai, maiQr())
  await expect(lan.locator('.message-qr-image img')).toBeVisible()
  await bubble(lan).click()
  await say(lan, scanText)
  await expect(seen(lan).getByRole('button')).toHaveText([/DEMO000001/])
  await sendQr(mai, hungQr)
  await expect(lan.locator('.message-qr-image img')).toHaveCount(2)
  const screen = lan.locator('.phone-screen')
  // Cuộn xuống cuối: mã đầu bị khuất hoặc chỉ còn một phần.
  await screen.evaluate(element => { element.scrollTop = element.scrollHeight })
  await say(lan, scanText)
  await expect(seen(lan).getByRole('button')).toHaveText([/DEMO000003/])
  // Cuộn lên đầu: mã thứ hai không còn hiện đủ.
  await screen.evaluate(element => { element.scrollTop = 0 })
  await say(lan, scanText)
  await expect(seen(lan).getByRole('button')).toHaveText([/DEMO000001/])
  // Cắt ngang mã bằng phần đầu màn hình: mã không đủ thì không đọc.
  await screen.evaluate(element => {
    const image = element.querySelector('.message-qr-image img')!.getBoundingClientRect()
    element.scrollTop += image.top + image.height / 2 - element.querySelector('.app-header')!.getBoundingClientRect().bottom
  })
  await say(lan, scanText)
  await expect(lan.locator('.agent-reply')).toHaveCount(4)
  await expect(seen(lan).getByRole('button', { name: /DEMO000001/ })).toHaveCount(0)
})

test('scanning reads pixels, not labels, and skips codes that are not transfers', async ({ page }) => {
  const { lan } = await openPair(page)
  // Ảnh lạ, không có nhãn nào để app dựa vào.
  const add = async (text: string) => lan.locator('.message-screen').evaluate(async (element, src) => {
    const image = document.createElement('img')
    image.src = src; image.width = 130
    await image.decode()
    element.append(image)
  }, 'data:image/png;base64,' + (await png(text)).toString('base64'))
  await add('WIFI:S:nha;P:matkhau;;')
  await bubble(lan).click()
  await say(lan, scanText)
  await expect(lan.locator('.agent-reply')).toContainText('không thấy mã QR chuyển tiền')
  await expect(lan.locator('.agent-reply')).toContainText('QR Wi-Fi')
  await expect(lan.getByText('matkhau')).toHaveCount(0)
  await add(hungQr)
  await say(lan, scanText)
  await expect(seen(lan).getByRole('button')).toHaveText(['Techcombank · DEMO000003 · 30.000 ₫'])
})

test('transfers use the scanned code and an amount reply stays with it', async ({ page }) => {
  const { mai, lan } = await openPair(page)
  await bubble(lan).click()
  await say(lan, 'Chuyển tiền')
  await expect(lan.locator('.agent-reply')).toContainText('không thấy mã QR chuyển tiền')
  await sendQr(mai, maiQr(''))
  await expect(lan.locator('.message-qr-image img')).toHaveCount(1)
  await page.waitForTimeout(500)
  await expect(lan.locator('.receipt')).toHaveCount(0) // mã mới không tự tạo thẻ
  await say(lan, scanText)
  await expect(seen(lan).getByRole('button')).toHaveCount(1)
  await sendQr(mai, hungQr)
  // Lệnh mới quét lại những gì đang hiện, không dùng mã của lần quét trước. Mã mới của Hùng không tự được chọn.
  await expect(lan.locator('.message-qr-image img')).toHaveCount(2)
  await lan.locator('.phone-screen').evaluate(element => { element.scrollTop = element.scrollHeight })
  await say(lan, 'Chuyển tiền')
  await expect(scannedQrs(lan)).toHaveText([/DEMO000003/])
  await expect(lan.locator('.receipt')).toHaveCount(0)
  await lan.locator('.phone-screen').evaluate(element => { element.scrollTop = 0 })
  await say(lan, 'Chuyển tiền')
  await expect(scannedQrs(lan)).toHaveText([/DEMO000001/, /DEMO000003/]) // ở đầu màn hình thấy đủ cả hai mã
  await expect(lan.locator('.receipt')).toHaveCount(0)
  await scannedQrs(lan).first().click()
  await expect(lan.getByText('QR này chưa có số tiền. Bạn muốn chuyển bao nhiêu?')).toBeVisible()
  await say(lan, '50k')
  await expect(lan.locator('.receipt')).toContainText('Người nhận Mai')
  await expect(lan.locator('.receipt')).toContainText('50.000 ₫')
})

test('the scan sentence also works on the bill screen without creating a transfer', async ({ page }) => {
  await page.goto('/')
  await toggleUser(page, 'Mai')
  const mai = phone(page, 'Mai')
  await mai.getByRole('button', { name: 'Tiền điện nước' }).click()
  await bubble(mai).click()
  await say(mai, scanText)
  await expect(seen(mai).getByRole('button')).toHaveText(['Điện nước An Bình · 428.000 ₫'])
  await expect(mai.locator('.receipt')).toHaveCount(0)
  await seen(mai).getByRole('button').click()
  await expect(mai.locator('.receipt')).toContainText('Điện nước An Bình')
})

test('the agent refuses scanned QRs of people outside the database', async ({ page }) => {
  const { mai, lan } = await openPair(page)
  await sendQr(mai, vietQr({ number: '9999000011' }))
  await expect(lan.locator('.message-qr-image img')).toBeVisible()
  await bubble(lan).click()
  for (const text of [scanText, 'Chuyển tiền']) {
    await say(lan, text)
    await expect(lan.locator('.agent-reply').last()).toContainText('người nhận chưa được khai báo trong database')
    await expect(seen(lan)).toHaveCount(0)
    await expect(lan.locator('.receipt')).toHaveCount(0)
  }
  await expect(lan.getByText('Bạn muốn chuyển bao nhiêu?')).toHaveCount(0)
})

for (const [width, height] of [[1920, 1000], [1440, 900], [1024, 768], [390, 844], [320, 700]]) {
  test('the bubble stays above the message box in every chat at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height })
    await setup(page)
    const mai = await openChat(page, 'Mai', 'Lan')
    const place = async () => {
      const input = (await mai.locator('.thread-compose:visible').boundingBox())!
      const button = (await bubble(mai).boundingBox())!
      expect(button.y + button.height).toBeLessThanOrEqual(input.y) // không đè lên khung nhập
      return { gap: Math.round(input.y - button.y - button.height), right: Math.round(input.x + input.width - button.x - button.width) }
    }
    const normal = await place()
    await mai.getByRole('button', { name: 'Quay lại' }).click()
    await mai.getByRole('button', { name: 'Linh', exact: true }).click()
    await expect(mai.locator('[data-payment-qr]')).toBeVisible()
    expect(await place()).toEqual(normal)
    await mai.screenshot({ path: info.outputPath('linh.png'), animations: 'disabled' })
    // Mở rồi đóng khay: bong bóng và khung nhập về đúng chỗ cũ.
    await bubble(mai).click()
    await expect(bubble(mai)).toHaveCount(0)
    await mai.screenshot({ path: info.outputPath('open.png'), animations: 'disabled' })
    await mai.getByRole('button', { name: 'Đóng Pay Agent' }).click()
    expect(await place()).toEqual(normal)
    // Đoạn chat dài: cả hai vẫn luôn hiện và không che link cuối.
    for (let count = 0; count < 12; count++) {
      await mai.getByRole('textbox', { name: 'Tin nhắn' }).fill('http://127.0.0.1:4173/?bill=ca-phe')
      await mai.getByRole('button', { name: 'Gửi tin nhắn Linh' }).click()
    }
    await expect(mai.locator('.thread-link')).toHaveCount(12)
    const screen = mai.locator('.phone-screen')
    for (const bottom of [false, true]) {
      await screen.evaluate((element, down) => { element.scrollTop = down ? element.scrollHeight : 0 }, bottom)
      expect(await place()).toEqual(normal)
      const area = (await screen.boundingBox())!
      const input = (await mai.locator('.thread-compose:visible').boundingBox())!
      expect(input.y + input.height).toBeLessThanOrEqual(area.y + area.height)
    }
    const last = (await mai.locator('.thread-link').last().boundingBox())!
    expect(last.y + last.height).toBeLessThanOrEqual((await bubble(mai).boundingBox())!.y + 1)
    await mai.screenshot({ path: info.outputPath('long.png'), animations: 'disabled' })
  })
}
