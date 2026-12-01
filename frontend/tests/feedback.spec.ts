import { expect, test, type Page } from '@playwright/test'
import { openDraft, toggleUser, visitBill } from './helpers'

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
  await lan.getByRole('button', { name: 'Thử QR trên màn hình này' }).click() // gửi luôn, vẫn phải xác nhận
  await expect(lan.locator('.agent-turns .bubble.mine').last()).toContainText('Chuyển 120.000 ₫ cho Mai theo QR.')
  await expect(lan.getByRole('textbox', { name: 'Nhắn Pay Agent' })).toHaveValue('')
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
    ['Lan', 'Thống kê chi tiết hóa đơn nợ', ['tổng 180.000 ₫', 'cho Linh', 'cho Minh', '(5 ngày trước)']],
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
