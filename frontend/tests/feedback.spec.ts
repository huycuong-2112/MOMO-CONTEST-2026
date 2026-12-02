import { expect, test, type Page } from '@playwright/test'
import { addUser, chooseQr, openDraft, saveShare, scannedQrs, toggleUser, visitBill } from './helpers'

const phone = (page: Page, name: string) => page.getByRole('region', { name: 'Máy ' + name, exact: true })
async function createBill(page: Page) {
  const mai = await openDraft(page)
  await mai.getByRole('button', { name: 'Xem cách chia' }).click()
  await mai.getByRole('button', { name: 'Xác nhận tạo bill' }).click()
  await mai.getByRole('button', { name: 'Hỏi AI lấy link' }).click()
  const link = mai.getByRole('textbox', { name: 'Link hóa đơn' })
  await expect(link).toHaveValue(/bill=/)
  return link.inputValue()
}

test('the owner cannot pay their own bill, and the bubble stays after someone pays', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  const link = await createBill(page)
  const mai = await visitBill(page, 'Mai', link)
  await mai.getByRole('button', { name: /^Lan 120/ }).click()
  await expect(mai.getByText('Bạn là người nhận tiền của bill này nên không tự trả được.')).toBeVisible()
  for (const name of ['Ghi nợ', 'Trả qua Pay Agent']) await expect(mai.getByRole('button', { name, exact: true })).toHaveCount(0)
  // Gõ lệnh trả tiền thì Agent cũng từ chối.
  await mai.getByRole('button', { name: 'Mở Pay Agent' }).click()
  await expect(mai.getByRole('button', { name: 'Thử QR trên màn hình này' })).toHaveCount(0)
  await mai.getByRole('textbox', { name: 'Nhắn Pay Agent' }).fill('Chuyển tiền theo QR')
  await mai.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
  await expect(mai.locator('.agent-reply').last()).toContainText('không thể tự trả cho mình')
  await expect(mai.locator('.receipt')).toHaveCount(0)
  await expect(mai.getByRole('alert')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('owner-refused.png'), animations: 'disabled' })
  await mai.getByRole('button', { name: 'Đóng Pay Agent' }).click()

  const lan = await visitBill(page, 'Lan', link)
  await lan.getByRole('button', { name: /^Lan 120/ }).click()
  await lan.getByRole('button', { name: 'Trả qua Pay Agent' }).click()
  await lan.getByRole('button', { name: 'Thử QR trên màn hình này' }).click() // gửi luôn, vẫn phải chọn mã rồi xác nhận
  await expect(lan.locator('.agent-turns .bubble.mine').last()).toContainText('Chuyển 120.000 ₫ cho Mai theo QR.')
  await expect(lan.getByRole('textbox', { name: 'Nhắn Pay Agent' })).toHaveValue('')
  await chooseQr(lan)
  await expect(lan.locator('.receipt')).toContainText('Trả phần của Lan (bạn)')
  await lan.getByRole('button', { name: 'Xác nhận chuyển' }).click()
  await expect(lan.locator('.receipt')).toContainText('✓ Đã chuyển tiền')

  // Khay vẫn đang mở: hỏi tiếp được, và không trả lần hai.
  await lan.getByRole('textbox', { name: 'Nhắn Pay Agent' }).fill('Chuyển tiền')
  await lan.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
  await expect(lan.locator('.agent-reply').last()).toContainText('Phần này đã thanh toán')
  await lan.getByRole('textbox', { name: 'Nhắn Pay Agent' }).fill('Số dư của mình')
  await lan.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
  await expect(lan.locator('.agent-reply').last()).toContainText('1.130.000 ₫')
  await lan.getByRole('button', { name: 'Đóng Pay Agent' }).click()
  for (const device of [mai, lan]) {
    await expect(device.getByText('✓ Đã thanh toán')).toBeVisible()
    await expect(device.getByRole('button', { name: 'Mở Pay Agent' })).toBeInViewport()
  }
  await page.mouse.move(0, 0)
  await page.screenshot({ path: info.outputPath('bubble-after-payment.png'), animations: 'disabled' })
})

test('wallet questions list who owes and which bills', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await createBill(page)
  await phone(page, 'Mai').getByRole('button', { name: 'Về màn hình chính' }).click()
  for (const [name, text, expected] of [
    ['Mai', 'ai đang nợ tui', ['Lan: 120.000 ₫', 'Minh: 120.000 ₫', /Ăn tối, tạo \d\d\/\d\d\/\d{4} \d\d:\d\d \(hôm nay\)/]],
    ['Lan', 'Thống kê chi tiết hóa đơn nợ', ['tổng 60.000 ₫', 'Taxi: 60.000 ₫ cho Minh', '(11 ngày trước)']],
  ] as const) {
    if (!await phone(page, name).count()) await toggleUser(page, name)
    await phone(page, name).getByRole('button', { name: 'Mở Pay Agent' }).click()
    await phone(page, name).getByRole('textbox', { name: 'Nhắn Pay Agent' }).fill(text)
    await phone(page, name).getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
    for (const line of expected) await expect(phone(page, name).locator('.agent-reply').last()).toContainText(line)
  }
  await page.screenshot({ path: info.outputPath('wallet-details.png'), animations: 'disabled' })
})

test('each phone answers only with its own data and says what the app does not have', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await createBill(page)
  await phone(page, 'Mai').getByRole('button', { name: 'Về màn hình chính' }).click()
  await toggleUser(page, 'Lan')
  const ask = async (name: string, text: string) => {
    await phone(page, name).getByRole('textbox', { name: 'Nhắn Pay Agent' }).fill(text)
    await phone(page, name).getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
    await expect(phone(page, name).locator('.agent-turns .bubble.mine').last()).toHaveText(text)
    await expect(phone(page, name).getByText('Đang trả lời…')).toHaveCount(0)
    return phone(page, name).locator('.agent-reply').last()
  }
  for (const name of ['Mai', 'Lan']) await phone(page, name).getByRole('button', { name: 'Mở Pay Agent' }).click()
  await expect(await ask('Mai', 'Số dư của tôi')).toContainText('Số dư ví của Mai là')
  await expect(await ask('Mai', 'Liệt kê thời gian các khoản cần thu')).toContainText('Ăn tối, tạo')
  await expect(phone(page, 'Mai').locator('.agent-reply').last()).not.toContainText('Cần trả')
  await expect(await ask('Lan', 'Số dư của tôi')).toContainText('Số dư ví của Lan là')
  await expect(await ask('Lan', 'thống kê số tiền cần trả và thời hạn')).toContainText('App không lưu hạn trả')
  await page.screenshot({ path: info.outputPath('time-answers.png'), animations: 'disabled' })
  for (const text of ['Số dư của Mai', 'Mai nợ ai']) {
    await expect(await ask('Lan', text)).toHaveText('Mình chỉ xem được dữ liệu của người dùng máy này, không xem được dữ liệu riêng của người khác.')
  }
  await expect(await ask('Lan', 'nội dung lấy từ đâu vạy?')).toContainText('Số liệu lấy từ database của app')
  await page.screenshot({ path: info.outputPath('own-data-only.png'), animations: 'disabled' })
})

test('an old reply written by Groq is still labelled after the update', async ({ page }) => {
  await page.route('**/agent/chat', route => route.request().method() === 'GET'
    ? route.fulfill({ json: { turns: [{ text: 'Cũ', answer: { kind: 'other', provider: 'groq', reply: 'Mở mục Thống kê' } }] } }) : route.continue())
  await page.goto('/')
  await toggleUser(page, 'Mai')
  await phone(page, 'Mai').getByRole('button', { name: 'Mở Pay Agent' }).click()
  await expect(phone(page, 'Mai').getByText('Câu cũ do Groq viết, có thể chưa chính xác.')).toBeVisible()
})

test('sharing a bill link opens the real Messages app and reaches the chosen people', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await addUser(page, { name: 'Hùng' })
  await toggleUser(page, 'Mai')
  const mai = phone(page, 'Mai')
  const input = (name: string) => mai.getByRole('textbox', { name: 'Nhắn cho ' + name })
  const send = mai.getByRole('button', { name: 'Gửi tin nhắn', exact: true })
  // Một cuộc trò chuyện thật có sẵn, kèm tin đang soạn dở.
  await mai.getByRole('button', { name: 'Tin nhắn', exact: true }).click()
  await mai.getByRole('button', { name: 'Tin nhắn mới' }).click()
  await mai.getByRole('button', { name: 'Lan', exact: true }).click()
  await input('Lan').fill('Chào Lan')
  await send.click()
  await expect(mai.locator('.chat-bubble')).toHaveCount(1)
  await input('Lan').fill('Trả giúp mình nhé')

  await mai.getByRole('button', { name: 'Về màn hình chính' }).click()
  await mai.getByRole('button', { name: 'Pay Agent', exact: true }).click()
  await mai.getByRole('button', { name: 'Tạo bill', exact: true }).click()
  await mai.getByRole('button', { name: 'Nhập tay', exact: true }).click()
  await mai.getByRole('button', { name: 'Xem cách chia' }).click()
  await mai.getByRole('button', { name: 'Xác nhận tạo bill' }).click()
  await mai.getByRole('button', { name: 'Sao chép link' }).click()
  const link = await mai.getByRole('textbox', { name: 'Link hóa đơn' }).inputValue()
  await mai.getByRole('button', { name: 'Mở Tin nhắn' }).click()

  await expect(mai.getByRole('heading', { name: 'Tin nhắn' })).toBeVisible()
  await expect(mai.getByRole('note')).toContainText('Gửi link bill Ăn tối')
  await expect(mai.locator('.conversation')).toHaveCount(1) // chỉ có cuộc trò chuyện thật với Lan
  await page.screenshot({ path: info.outputPath('share-inbox.png'), animations: 'disabled' })
  await mai.locator('.conversation').click()
  await expect(mai.locator('.chat-bubble')).toHaveText([/Chào Lan/]) // đúng đoạn chat cũ, chưa tự gửi
  await expect(input('Lan')).toHaveValue('Trả giúp mình nhé ' + link)
  await page.screenshot({ path: info.outputPath('share-chat.png'), animations: 'disabled' })
  await send.click()
  await expect(mai.locator('.chat-bubble')).toHaveCount(2)
  await expect(input('Lan')).toHaveValue('')

  // Gửi tiếp cho người chưa từng nhắn. Mở lại Lan thì không điền link lần hai.
  await mai.getByRole('button', { name: 'Quay lại' }).click()
  await mai.getByRole('button', { name: 'Chọn người nhận' }).click()
  await mai.getByRole('button', { name: 'Hùng', exact: true }).click()
  await expect(input('Hùng')).toHaveValue(link)
  await send.click()
  await expect(mai.locator('.chat-bubble:visible')).toContainText([link])
  await mai.getByRole('button', { name: 'Quay lại' }).click()
  await mai.locator('.conversation').filter({ hasText: 'Lan' }).click()
  await expect(input('Lan')).toHaveValue('')

  // Quay lại về đúng bill, rồi ra khỏi bill chứ không quay vòng về Tin nhắn.
  await mai.getByRole('button', { name: 'Quay lại' }).click()
  await mai.getByRole('button', { name: 'Quay lại' }).click()
  await expect(mai.getByRole('heading', { name: 'Chi tiết bill' })).toBeVisible()
  await expect(mai.getByRole('heading', { name: 'Ăn tối' })).toBeVisible()
  await mai.getByRole('button', { name: 'Quay lại' }).click()
  await expect(mai.getByRole('button', { name: /Ăn tối/ })).toHaveCount(1) // quay lại không tạo bill thứ hai

  // Mở Tin nhắn bình thường thì không còn chế độ gửi link.
  await mai.getByRole('button', { name: 'Về màn hình chính' }).click()
  await mai.getByRole('button', { name: 'Tin nhắn', exact: true }).click()
  await expect(mai.getByRole('note')).toHaveCount(0)

  // Lan nhận được tin thật và mở được hóa đơn.
  await toggleUser(page, 'Lan')
  const lan = phone(page, 'Lan')
  await lan.getByRole('button', { name: /^Tin nhắn/ }).click()
  await lan.locator('.conversation').filter({ hasText: 'Mai' }).click()
  await expect(lan.locator('.chat-bubble').last()).toContainText('Trả giúp mình nhé ' + link)
  await page.screenshot({ path: info.outputPath('share-received.png'), animations: 'disabled' })
  await lan.getByRole('button', { name: 'Mở hóa đơn' }).click()
  await expect(lan.getByRole('region', { name: 'Trang web' })).toContainText('Ăn tối')
})

test('the link sharing note fits a 320px phone', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto('/')
  const mai = await openDraft(page)
  await mai.getByRole('button', { name: 'Xem cách chia' }).click()
  await mai.getByRole('button', { name: 'Xác nhận tạo bill' }).click()
  await mai.getByRole('button', { name: 'Sao chép link' }).click()
  await mai.getByRole('button', { name: 'Mở Tin nhắn' }).click()
  await expect(mai.getByRole('button', { name: 'Chọn người nhận' })).toBeInViewport()
  expect(await mai.locator('.phone-screen').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
  await mai.screenshot({ path: info.outputPath('share-320.png'), animations: 'disabled' })
})

for (const [width, height] of [[1440, 1000], [320, 844]]) {
  test('a reminder floats over the screen without moving anything at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    const link = await createBill(page)
    await phone(page, 'Mai').getByRole('button', { name: 'Đóng Pay Agent' }).click()
    const lan = await saveShare(page, 'Lan', link) // đang ở màn Cần trả
    const screen = lan.locator('.phone-screen')
    const notice = lan.locator('.notice')
    const content = [lan.locator('.app-header'), lan.locator('.segments'), lan.locator('.debt-card').first(), lan.locator('.wallet-tabs')]
    /** Vị trí trong máy, để cuộn cả trang không làm sai kết quả. */
    const places = async () => {
      const top = (await screen.boundingBox())!.y
      return Promise.all(content.map(async item => Math.round((await item.boundingBox())!.y - top)))
    }
    await expect(notice).toHaveCount(0)
    const before = await places()
    const size = await screen.evaluate(element => element.scrollHeight)

    // Lời nhắc tới trong lúc đang xem. Trên màn hình nhỏ cũng giữ máy Lan ở đúng màn này.
    if (width < 1000) await toggleUser(page, 'Lan')
    if (!await phone(page, 'Mai').isVisible()) await toggleUser(page, 'Mai')
    await phone(page, 'Mai').getByRole('button', { name: 'Nhắc trả Lan' }).click()
    await phone(page, 'Mai').getByRole('button', { name: 'Gửi nhắc trả' }).click()
    await expect(phone(page, 'Mai').getByRole('status')).toContainText('Đã nhắc trả')
    if (width < 1000) await toggleUser(page, 'Lan')
    await expect(notice).toContainText('Mai nhắc bạn trả tiền', { timeout: 8000 })
    expect(await places()).toEqual(before)
    expect(await screen.evaluate(element => element.scrollHeight)).toBe(size)
    // Thông báo nằm trên cùng, che được thanh tiêu đề và vừa chiều ngang của máy.
    const [box, area] = [(await notice.boundingBox())!, (await screen.boundingBox())!]
    expect(box.y - area.y).toBeLessThan(12)
    expect(box.x).toBeGreaterThanOrEqual(area.x)
    expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width)
    await notice.scrollIntoViewIfNeeded() // elementFromPoint chỉ dùng được trong vùng đang hiện
    expect(await notice.evaluate(element => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return element.contains(document.elementFromPoint(x + width / 2, y + height / 2))
    })).toBe(true)
    await page.screenshot({ path: info.outputPath('notice-' + width + '.png'), animations: 'disabled' })

    await lan.getByRole('button', { name: 'Đóng thông báo' }).click()
    await expect(notice).toHaveCount(0)
    expect(await places()).toEqual(before)
    await lan.getByRole('button', { name: 'Quay lại' }).click() // đóng rồi thì bấm được nút bên dưới
    await expect(lan.getByRole('heading', { name: 'Pay Agent' })).toBeVisible()
  })
}

test('a reminder stays on top while scrolling and opens the share', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  const link = await createBill(page)
  await phone(page, 'Mai').getByRole('button', { name: 'Đóng Pay Agent' }).click()
  const lan = await saveShare(page, 'Lan', link)
  await lan.getByRole('button', { name: 'Trang chủ' }).click()
  await phone(page, 'Mai').getByRole('button', { name: 'Nhắc trả Lan' }).click()
  await phone(page, 'Mai').getByRole('button', { name: 'Gửi nhắc trả' }).click()
  const notice = lan.locator('.notice')
  await expect(notice).toBeVisible({ timeout: 8000 })
  const screen = lan.locator('.phone-screen')
  const gap = async () => (await notice.boundingBox())!.y - (await screen.boundingBox())!.y
  const start = await gap()
  await screen.evaluate(element => { element.scrollTop = element.scrollHeight })
  expect(await screen.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
  expect(Math.abs(await gap() - start)).toBeLessThan(1)
  await lan.locator('.notice-open').click()
  await expect(lan.getByRole('heading', { name: 'Phần của Lan' })).toBeVisible()
})

test('claiming a listed name changes it to the name of the person who saved the debt', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  for (const name of ['Hùng', 'Hương Mai']) await addUser(page, { name, balance: 500000 })
  // Lan ghi tên Mai và Hùng vào bill.
  const lan = await openDraft(page, 'Lan')
  await lan.getByRole('textbox', { name: 'Người chia' }).fill('Lan, Mai, Hùng')
  await lan.getByRole('button', { name: 'Xem cách chia' }).click()
  await lan.getByRole('button', { name: 'Xác nhận tạo bill' }).click()
  const people = lan.locator('.bill-person')
  await expect(people.nth(1)).toContainText('Mai')
  await expect(people.nth(1)).toContainText('Mới ghi tên')
  await lan.getByRole('button', { name: 'Hỏi AI lấy link' }).click()
  const link = await lan.getByRole('textbox', { name: 'Link hóa đơn' }).inputValue()
  await lan.getByRole('button', { name: 'Đóng Pay Agent' }).click()

  const huong = await visitBill(page, 'Hương Mai', link)
  await expect(huong.getByRole('region', { name: 'Trang web' })).toContainText('Tên sẽ đổi thành Hương Mai')
  await huong.getByRole('button', { name: /^Mai 120/ }).click()
  await expect(huong.getByText('Tên trong bill sẽ đổi từ Mai thành Hương Mai.')).toBeVisible()
  await page.screenshot({ path: info.outputPath('claim-before.png'), animations: 'disabled' })
  await huong.getByRole('button', { name: 'Ghi nợ', exact: true }).click()
  await expect(huong.locator('.debt-card')).toContainText(['Ăn tối'])

  // Máy Lan tự đổi tên, không cần tải lại. Nhắc trả được ngay.
  await expect(people.nth(1).locator('b').first()).toHaveText('Hương Mai', { timeout: 8000 })
  await expect(people.nth(1)).not.toContainText('Mới ghi tên')
  await expect(people.nth(2).locator('b').first()).toHaveText('Hùng')
  await expect(lan.getByRole('button', { name: 'Nhắc trả Hương Mai' })).toBeVisible()
  await huong.locator('.debt-card').first().click()
  await expect(huong.getByRole('heading', { name: 'Phần của Hương Mai' })).toBeVisible()
  await expect(huong.getByText('Bạn là Payer của bill này')).toBeVisible()
  await page.screenshot({ path: info.outputPath('claim-after.png'), animations: 'disabled' })

  // Người đã nhận một phần thì chỉ trả giúp được phần khác.
  await visitBill(page, 'Hương Mai', link)
  await huong.getByRole('button', { name: /^Hùng 120/ }).click()
  await expect(huong.getByText('Bạn đã nhận phần Hương Mai trong bill này.')).toBeVisible()
  await expect(huong.getByRole('button', { name: 'Ghi nợ', exact: true })).toHaveCount(0)
  await expect(huong.getByRole('button', { name: 'Trả qua Pay Agent' })).toBeVisible()

  // Người tên Mai trong database cũng không lấy lại được phần đã có người nhận.
  await toggleUser(page, 'Hương Mai')
  const mai = await visitBill(page, 'Mai', link)
  await expect(mai.getByRole('button', { name: /^Mai 120/ })).toHaveCount(0)
  await mai.getByRole('button', { name: /^Hương Mai 120/ }).click()
  await expect(mai.getByText('Phần này đã thuộc về Hương Mai.')).toBeVisible()
  await expect(mai.getByRole('button', { name: 'Ghi nợ', exact: true })).toHaveCount(0)

  // Hùng có đúng tên trong bill, nên vẫn ghi nợ như trước.
  await toggleUser(page, 'Mai')
  const hung = await visitBill(page, 'Hùng', link)
  await hung.getByRole('button', { name: /^Hùng 120/ }).click()
  await hung.getByRole('button', { name: 'Ghi nợ', exact: true }).click()
  await expect(hung.locator('.debt-card')).toHaveCount(1)
})

for (const [width, height] of [[1440, 1000], [390, 844], [320, 700]]) {
  test('paying from a bill always waits for a QR choice and names the share at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await addUser(page, { name: 'Hùng', balance: 500000 })
    const mai = await openDraft(page)
    await mai.getByRole('textbox', { name: 'Người chia' }).fill('Mai, Lan, Hùng')
    await mai.getByRole('button', { name: 'Xem cách chia' }).click()
    await mai.getByRole('button', { name: 'Xác nhận tạo bill' }).click()
    await mai.getByRole('button', { name: 'Hỏi AI lấy link' }).click()
    const link = await mai.getByRole('textbox', { name: 'Link hóa đơn' }).inputValue()
    await toggleUser(page, 'Mai')
    // Đúng tình huống trong ảnh: Hùng có phần trong bill nhưng đang mở phần của Lan.
    await saveShare(page, 'Hùng', link)
    const hung = await visitBill(page, 'Hùng', link)
    await hung.getByRole('button', { name: /^Lan 120/ }).click()
    await expect(hung.locator('[data-payment-qr]')).toBeVisible()
    await hung.getByRole('button', { name: 'Trả qua Pay Agent' }).click()
    await hung.locator('[data-payment-qr]').evaluate(element => {
      const screen = element.closest('.phone-screen')!
      screen.scrollTop += element.getBoundingClientRect().top - screen.getBoundingClientRect().top - 20
    })
    const prepared: string[] = []
    page.on('request', request => { if (request.url().endsWith('/payments/prepare')) prepared.push(request.url()) })
    const say = async (text: string) => {
      await hung.getByRole('textbox', { name: 'Nhắn Pay Agent' }).fill(text)
      await hung.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
    }
    await say('Trả tiền QR trên đây')
    await expect(hung.locator('.agent-reply').last()).toContainText('Mình thấy 1 mã QR trên màn hình')
    await expect(scannedQrs(hung)).toHaveText(['Mai · 120.000 ₫'])
    await expect(hung.locator('.receipt')).toHaveCount(0)
    expect(prepared).toEqual([]) // chưa chọn mã thì chưa tạo giao dịch
    await hung.scrollIntoViewIfNeeded()
    await page.screenshot({ path: info.outputPath('choose-' + width + '.png'), animations: 'disabled' })
    await chooseQr(hung)
    const card = hung.locator('.receipt')
    await expect(card).toContainText('Xác nhận chuyển khoản')
    await expect(card).toContainText('Trả phần của Lan (trả giúp)')
    await expect(hung.locator('.bubble.mine').last()).toHaveText('Dùng mã Mai · 120.000 ₫')
    await page.screenshot({ path: info.outputPath('card-' + width + '.png'), animations: 'disabled' })
    expect(await hung.locator('.phone-screen').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)

    // Hủy rồi cuộn mã ra ngoài: lệnh mới không được dùng mã đã khuất hay mã của lần quét trước.
    await card.getByRole('button', { name: 'Hủy' }).click()
    await hung.locator('[data-payment-qr]').evaluate(element => {
      const screen = element.closest('.phone-screen')!
      screen.scrollTop += element.getBoundingClientRect().top + element.getBoundingClientRect().height / 2 - screen.getBoundingClientRect().top
    })
    await say('Trả tiền QR trên đây')
    await expect(hung.locator('.agent-reply').last()).toContainText('không thấy mã QR chuyển tiền')
    await expect(scannedQrs(hung)).toHaveCount(0)
    await expect(card).toHaveCount(0)

    // Cuộn lại rồi trả: biên lai cũng ghi phần của ai, kể cả sau khi tải lại trang.
    await hung.locator('[data-payment-qr]').evaluate(element => {
      const screen = element.closest('.phone-screen')!
      screen.scrollTop += element.getBoundingClientRect().top - screen.getBoundingClientRect().top - 20
    })
    await say('Trả tiền QR trên đây')
    await chooseQr(hung)
    const saved = page.waitForResponse(response => response.request().method() === 'PUT' && response.url().endsWith('/agent/chat')
      && (response.request().postData() ?? '').includes('txn-'))
    await card.getByRole('button', { name: 'Xác nhận chuyển' }).click()
    await expect(card).toContainText('✓ Đã chuyển tiền')
    await expect(card).toContainText('Trả phần của Lan (trả giúp)')
    await saved
    await page.reload()
    await toggleUser(page, 'Hùng')
    await hung.getByRole('button', { name: 'Mở Pay Agent' }).click()
    await expect(card).toContainText('Trả phần của Lan (trả giúp)')
  })
}

test('a failed QR choice can be tapped again without losing the request', async ({ page }) => {
  await page.goto('/')
  await toggleUser(page, 'Mai')
  const mai = phone(page, 'Mai')
  await mai.getByRole('button', { name: 'Tiền điện nước' }).click()
  await mai.getByRole('button', { name: 'Mở Pay Agent' }).click()
  const input = mai.getByRole('textbox', { name: 'Nhắn Pay Agent' })
  await input.fill('Chuyển 90k')
  await mai.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
  await expect(scannedQrs(mai)).toHaveCount(1)
  await page.route('**/payments/prepare', route => route.abort(), { times: 1 })
  await scannedQrs(mai).click()
  await expect(mai.getByRole('alert')).toContainText('Không kết nối được máy chủ')
  await expect(input).toHaveValue('') // không điền nhãn của mã vào ô chat
  await scannedQrs(mai).click()
  // Vẫn nhớ 90k nên báo sai số tiền, không tạo thẻ 428.000 ₫.
  await expect(mai.locator('.agent-reply').last()).toContainText('mình hiểu bạn muốn chuyển 90.000 ₫')
  await expect(mai.locator('.receipt')).toHaveCount(0)
})

test('the sample sentence also waits for a QR choice', async ({ page }) => {
  await page.goto('/')
  await toggleUser(page, 'Mai')
  const mai = phone(page, 'Mai')
  await mai.getByRole('button', { name: 'Tiền điện nước' }).click()
  await expect(mai.locator('[data-payment-qr]')).toBeVisible()
  await mai.getByRole('button', { name: 'Mở Pay Agent' }).click()
  await mai.getByRole('button', { name: 'Thử QR trên màn hình này' }).click()
  await expect(scannedQrs(mai)).toHaveCount(1)
  await expect(mai.locator('.receipt')).toHaveCount(0)
  await chooseQr(mai)
  await expect(mai.locator('.receipt')).toContainText('Xác nhận chuyển khoản')
  await expect(mai.locator('.receipt')).not.toContainText('Trả phần của') // không phải bill
})

test('Messages has no sample chat and the guide offers only Tiền điện nước', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  for (const name of ['Mai', 'Lan']) {
    await toggleUser(page, name)
    await phone(page, name).getByRole('button', { name: 'Tin nhắn', exact: true }).click()
    await expect(phone(page, name).getByText('Chưa có tin nhắn')).toBeVisible()
  }
  await page.mouse.move(0, 0)
  await page.screenshot({ path: info.outputPath('empty-inbox.png'), animations: 'disabled' })
  await page.getByRole('button', { name: 'Cách dùng' }).click()
  const journey = page.getByRole('button', { name: /^Chuyển tiền QR ngay trên màn hình/ })
  await journey.click()
  await expect(page.getByRole('button', { name: 'Thử với Tin nhắn' })).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('guide-qr.png'), animations: 'disabled' })
  await page.getByRole('button', { name: 'Thử với Tiền điện nước' }).click()
  await expect(phone(page, 'Lan').getByRole('heading', { name: 'Tiền điện nước' })).toBeVisible()
  await expect(phone(page, 'Lan').getByRole('region', { name: 'Khay Pay Agent' })).toBeVisible()
})

test('no Linh sample is left, and the debt guide uses the Taxi bill', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await toggleUser(page, 'Lan')
  const lan = phone(page, 'Lan')
  const seen: string[] = []
  const look = async () => { seen.push(await page.locator('body').innerText()) }
  for (const app of ['Tin nhắn', 'Thông báo', 'Tiền điện nước', 'Trình duyệt', 'Pay Agent']) {
    await lan.getByRole('button', { name: app, exact: true }).click()
    await look()
    if (app !== 'Pay Agent') await lan.getByRole('button', { name: 'Về màn hình chính' }).click()
  }
  await lan.getByRole('button', { name: /^Cần trả/ }).click()
  await expect(lan.locator('.debt-card')).toHaveText([/Taxi.*60\.000 ₫.*Minh nhận/])
  await look()
  await page.mouse.move(0, 0)
  await page.screenshot({ path: info.outputPath('debts-taxi.png'), animations: 'disabled' })
  for (const id of ['ca-phe', 'phim']) {
    await visitBill(page, 'Lan', '/?bill=' + id)
    await expect(lan.getByRole('region', { name: 'Trang web' })).toContainText('Không tìm thấy hóa đơn')
  }

  await page.getByRole('button', { name: 'Cách dùng' }).click()
  await page.getByRole('button', { name: /^AI quản lý các khoản thu chi/ }).click()
  await look()
  await page.getByRole('button', { name: 'Thử với bill Taxi' }).click()
  await expect(lan.getByRole('region', { name: 'Trang web' })).toContainText('Minh nhận tiền')
  await lan.getByRole('button', { name: /^Lan 60/ }).click()
  await look()
  await lan.getByRole('button', { name: 'Ghi nợ', exact: true }).click()
  await expect(lan.locator('.debt-card')).toHaveCount(1) // đã ghi nợ sẵn nên không thêm khoản thứ hai
  await page.screenshot({ path: info.outputPath('guide-taxi.png'), animations: 'disabled' })
  expect(seen.join('\n')).not.toMatch(/Linh|Cà phê|Vé xem phim/)
})

test('a named month shows only that month, and an unclear time is asked again', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await toggleUser(page, 'Lan')
  const lan = phone(page, 'Lan')
  await lan.getByRole('button', { name: 'Mở Pay Agent' }).click()
  const ask = async (text: string) => {
    await lan.getByRole('textbox', { name: 'Nhắn Pay Agent' }).fill(text)
    await lan.getByRole('button', { name: 'Gửi tin nhắn', exact: true }).click()
    await expect(lan.locator('.agent-turns .bubble.mine').last()).toHaveText(text)
    await expect(lan.getByText('Đang trả lời…')).toHaveCount(0)
    return lan.locator('.agent-reply').last()
  }
  // Taxi được ghi nợ 11 ngày trước. Tính tháng theo giờ Việt Nam để test đúng vào mọi ngày.
  const month = (days: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit' })
    .format(new Date(Date.now() - days * 86400000)).split('-')
  const [year, saved] = month(11)
  const [otherYear, other] = month(80)
  const empty = await ask('Thống kê tất cả ở tháng ' + Number(other) + '/' + otherYear)
  await expect(empty).toHaveText('Mình không thấy khoản cần thu hay cần trả nào trong tháng ' + other + '/' + otherYear + '.')
  await expect(empty).not.toContainText('Taxi')
  await expect(empty).not.toContainText('60.000')
  await page.screenshot({ path: info.outputPath('month-empty.png'), animations: 'disabled' })
  await expect(await ask('Thống kê tất cả nợ tháng ' + Number(saved) + '/' + year)).toContainText('tổng 60.000 ₫, ghi nợ trong tháng ' + saved + '/' + year)
  const unclear = await ask('Thống kê đầu tháng')
  await expect(unclear).toContainText('Mình chưa rõ bạn muốn xem khoảng thời gian nào')
  await expect(unclear).not.toContainText('Taxi')
  await page.screenshot({ path: info.outputPath('month-unclear.png'), animations: 'disabled' })
})
